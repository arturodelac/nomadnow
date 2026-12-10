"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Check, Loader2, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  getPushState,
  subscribeToPush,
  unsubscribeFromPush,
  type PushSupportState,
} from "@/lib/push/client";

interface PushNotificationCardProps {
  userId: string;
  variant?: "profile" | "banner" | "pending";
}

const DISMISS_KEY = "nomadnow_push_banner_dismissed";

export function PushNotificationCard({
  userId,
  variant = "profile",
}: PushNotificationCardProps) {
  const { t } = useI18n();
  const [state, setState] = useState<PushSupportState | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      variant === "banner" &&
      typeof window !== "undefined" &&
      window.localStorage.getItem(DISMISS_KEY) === "1"
    ) {
      setDismissed(true);
      return;
    }
    getPushState().then(setState);
  }, [variant]);

  const handleEnable = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await subscribeToPush(userId);
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await unsubscribeFromPush();
      setState(next);
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading" || state === "missing-key") {
    return null;
  }

  // Compact dismissible banner at top of Chats (only shown when unsubscribed)
  if (variant === "banner") {
    if (dismissed || state !== "unsubscribed") return null;
    return (
      <div className="mb-4 p-3 rounded-2xl bg-[#435A66]/10 dark:bg-[#8FB4C7]/12 border border-[#435A66]/20 dark:border-[#8FB4C7]/20 flex items-center gap-2.5 shrink-0">
        <Bell className="w-4 h-4 text-[#435A66] dark:text-[#8FB4C7] shrink-0" />
        <p className="text-xs text-neutral-700 dark:text-neutral-200 flex-1 leading-snug">
          {t.notifications.chatsPrompt}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={handleEnable}
          className="px-3 py-1.5 rounded-full bg-[#435A66] text-white text-[11px] font-bold shrink-0 cursor-pointer"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t.notifications.enableBtn.split(" ")[0]}
        </button>
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            window.localStorage.setItem(DISMISS_KEY, "1");
          }}
          className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
          aria-label={t.common.close}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Pending approval screen button
  if (variant === "pending") {
    if (state === "unsupported" || state === "denied") return null;
    if (state === "subscribed") {
      return (
        <div className="p-3 rounded-2xl bg-[#4BA572]/12 text-[#2d7a4f] text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{t.notifications.pendingEnabled}</span>
        </div>
      );
    }
    if (state === "ios-needs-install") {
      return (
        <p className="text-[11px] text-neutral-500 leading-relaxed">
          {t.notifications.iosInstallHint}
        </p>
      );
    }
    return (
      <button
        type="button"
        disabled={busy}
        onClick={handleEnable}
        className="w-full py-3 rounded-2xl bg-[#4BA572]/15 hover:bg-[#4BA572]/25 text-[#2d7a4f] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
      >
        {busy ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {t.notifications.pendingBtn}
      </button>
    );
  }

  // Profile screen full settings card
  return (
    <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#2C3034] border border-neutral-100 dark:border-white/10 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#435A66] dark:text-[#8FB4C7]" />
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {t.notifications.title}
          </p>
        </div>
        {state === "subscribed" && (
          <span className="px-2 py-0.5 rounded-full bg-[#4BA572]/15 text-[#2d7a4f] dark:text-[#6fd19a] text-[11px] font-bold">
            {t.notifications.enabledBadge}
          </span>
        )}
      </div>

      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
        {state === "ios-needs-install"
          ? t.notifications.iosInstallHint
          : state === "denied"
            ? t.notifications.deniedHint
            : state === "unsupported"
              ? t.notifications.unsupportedHint
              : t.notifications.subtitle}
      </p>

      {error && (
        <p className="text-xs font-semibold text-[#A82337] dark:text-[#f07587] break-words">
          {error}
        </p>
      )}

      {state === "unsubscribed" && (
        <button
          type="button"
          disabled={busy}
          onClick={handleEnable}
          className="w-full py-2.5 rounded-xl bg-[#435A66] hover:bg-[#354852] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Bell className="w-3.5 h-3.5" />
          )}
          {t.notifications.enableBtn}
        </button>
      )}

      {state === "subscribed" && (
        <button
          type="button"
          disabled={busy}
          onClick={handleDisable}
          className="w-full py-2.5 rounded-xl bg-white dark:bg-[#232629] border border-neutral-200 dark:border-white/10 hover:border-[#A82337] text-neutral-700 dark:text-neutral-200 hover:text-[#A82337] dark:hover:text-[#f07587] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <BellOff className="w-3.5 h-3.5" />
          )}
          {t.notifications.disableBtn}
        </button>
      )}
    </div>
  );
}
