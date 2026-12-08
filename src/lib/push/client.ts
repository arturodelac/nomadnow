"use client";

export type PushSupportState =
  | "unsupported"
  | "ios-needs-install"
  | "missing-key"
  | "denied"
  | "subscribed"
  | "unsubscribed";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

export async function getPushState(): Promise<PushSupportState> {
  if (typeof window === "undefined") return "unsupported";

  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  if (!vapidPublic) return "missing-key";

  if (isIosDevice() && !isStandalonePwa()) {
    return "ios-needs-install";
  }

  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }

  if (Notification.permission === "denied") {
    return "denied";
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) return "unsubscribed";
    const sub = await registration.pushManager.getSubscription();
    return sub ? "subscribed" : "unsubscribed";
  } catch {
    return "unsubscribed";
  }
}

export async function subscribeToPush(_userId: string): Promise<PushSupportState> {
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  if (!vapidPublic) return "missing-key";

  if (isIosDevice() && !isStandalonePwa()) {
    return "ios-needs-install";
  }

  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return permission === "denied" ? "denied" : "unsubscribed";
  }

  const registration = await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
  });
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublic),
    });
  }

  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!json.endpoint || !p256dh || !auth) {
    throw new Error("Invalid push subscription");
  }

  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      p256dh,
      auth,
      userAgent: navigator.userAgent.slice(0, 200),
    }),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `Subscribe failed (${res.status})`);
  }

  return "subscribed";
}

export async function unsubscribeFromPush(): Promise<PushSupportState> {
  if (!("serviceWorker" in navigator)) return "unsubscribed";

  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();

  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  }

  return "unsubscribed";
}

export async function sendTestPush(): Promise<{
  sent: number;
  totalSubs: number;
  error?: string;
}> {
  const res = await fetch("/api/push/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "test" }),
  });
  return (await res.json()) as {
    sent: number;
    totalSubs: number;
    error?: string;
  };
}

/**
 * Fire-and-forget notification trigger called after DB writes succeed.
 */
export function triggerPushNotification(
  payload:
    | { type: "message"; conversationId: string; preview: string }
    | { type: "connection"; targetUserId: string; conversationId: string }
    | { type: "new_signup" }
    | { type: "approved"; targetUserId: string }
    | { type: "event_created"; eventId: string }
    | { type: "event_rsvp"; eventId: string }
    | { type: "event_message"; eventId: string; preview: string }
): void {
  fetch("/api/push/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {
    // Non-critical background notification; never block UX
  });
}
