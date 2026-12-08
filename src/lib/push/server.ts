import * as webpush from "web-push";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface PushSendResult {
  sent: number;
  totalSubs: number;
  error?: string;
}

interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function configureVapid(): { ok: boolean; reason?: string } {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@nomadnow.app";

  if (!publicKey || !privateKey) {
    return {
      ok: false,
      reason:
        "Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY on server",
    };
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Invalid VAPID config",
    };
  }
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<PushSendResult> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, totalSubs: 0 };

  const vapid = configureVapid();
  if (!vapid.ok) {
    console.error("Push VAPID config error:", vapid.reason);
    return { sent: 0, totalSubs: 0, error: vapid.reason };
  }

  const admin = createAdminSupabaseClient();
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .in("user_id", uniqueIds);

  if (error) {
    console.error("Failed to fetch push_subscriptions:", error.message);
    return { sent: 0, totalSubs: 0, error: error.message };
  }

  if (!subs || subs.length === 0) {
    return { sent: 0, totalSubs: 0, error: "No push subscriptions saved for recipient" };
  }

  const bodyString = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/",
    tag: payload.tag ?? "nomadnow",
  });

  let sent = 0;
  let lastErr: string | undefined;
  const expiredIds: string[] = [];

  await Promise.all(
    (subs as StoredSubscription[]).map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyString
        );
        sent += 1;
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;
        const errBody =
          typeof err === "object" && err !== null && "body" in err
            ? String((err as { body?: unknown }).body ?? "")
            : err instanceof Error
              ? err.message
              : "Push failed";
        lastErr = statusCode ? `HTTP ${statusCode}: ${errBody}` : errBody;
        console.error("webpush.sendNotification error:", lastErr);
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", expiredIds);
  }

  return {
    sent,
    totalSubs: subs.length,
    error: sent === 0 ? lastErr : undefined,
  };
}
