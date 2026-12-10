"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Calendar,
  Loader2,
  Send,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { formatEventDateTime, formatShortTime } from "@/lib/helpers";
import { triggerPushNotification } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";
import type { EventMessageRow, EventWithDetails, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";

interface EventChatThreadProps {
  event: EventWithDetails;
  currentUserId: string;
  onBack: () => void;
}

export function EventChatThread({
  event,
  currentUserId,
  onBack,
}: EventChatThreadProps) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<EventMessageRow[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, Profile>>(() => {
    const map = new Map<string, Profile>();
    event.participants.forEach((p) => map.set(p.id, p));
    if (event.creator) map.set(event.creator.id, event.creator);
    return map;
  });
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState(event.notificationsMuted);
  const [togglingMute, setTogglingMute] = useState(false);
  const [muteToast, setMuteToast] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    });
  };

  const markRead = useCallback(async () => {
    const supabase = createClient();
    await supabase
      .from("event_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("event_id", event.id)
      .eq("user_id", currentUserId);
  }, [event.id, currentUserId]);

  const loadChat = useCallback(async () => {
    const supabase = createClient();
    const [{ data: msgRows }, { data: myPart }, { data: profileRows }] =
      await Promise.all([
        supabase
          .from("event_messages")
          .select("*")
          .eq("event_id", event.id)
          .order("created_at", { ascending: true })
          .limit(200),
        supabase
          .from("event_participants")
          .select("notifications_muted")
          .eq("event_id", event.id)
          .eq("user_id", currentUserId)
          .single(),
        supabase.from("profiles").select("*").eq("status", "approved"),
      ]);

    if (profileRows) {
      const map = new Map<string, Profile>();
      (profileRows as Profile[]).forEach((p) => map.set(p.id, p));
      setProfilesById(map);
    }

    if (myPart && typeof myPart.notifications_muted === "boolean") {
      setMuted(myPart.notifications_muted);
    }

    setMessages((msgRows as EventMessageRow[]) ?? []);
    setLoading(false);
    scrollToBottom();
    await markRead();
  }, [event.id, currentUserId, markRead]);

  useEffect(() => {
    loadChat();

    const supabase = createClient();
    const channel = supabase
      .channel(`event-messages:${event.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "event_messages",
          filter: `event_id=eq.${event.id}`,
        },
        (payload: { new: EventMessageRow }) => {
          const incoming = payload.new;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          scrollToBottom();
          if (incoming.sender_id !== currentUserId) {
            markRead();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [event.id, currentUserId, loadChat, markRead]);

  const handleToggleMute = async () => {
    if (togglingMute) return;
    const nextMuted = !muted;
    setMuted(nextMuted);
    setTogglingMute(true);

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("event_participants")
        .update({ notifications_muted: nextMuted })
        .eq("event_id", event.id)
        .eq("user_id", currentUserId);

      if (error) {
        setMuted(!nextMuted);
        return;
      }

      setMuteToast(nextMuted ? t.events.mutedToast : t.events.unmutedToast);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setMuteToast(null), 2200);
    } finally {
      setTogglingMute(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;

    setSending(true);
    setSendError(null);
    setDraft("");

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("event_messages")
        .insert({
          event_id: event.id,
          sender_id: currentUserId,
          body,
        })
        .select("*")
        .single();

      if (error) {
        setDraft(body);
        setSendError(t.common.errorGeneric);
      } else if (data) {
        const inserted = data as EventMessageRow;
        setMessages((prev) =>
          prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
        );
        scrollToBottom();
        await markRead();
        triggerPushNotification({
          type: "event_message",
          eventId: event.id,
          preview: body,
        });
      }
    } finally {
      setSending(false);
    }
  };

  const participantCount = useMemo(
    () => Math.max(event.participants.length, 1),
    [event.participants.length]
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      {/* Group Chat Header with top-right mute bell */}
      <header className="px-4 pb-3 flex items-center gap-3 safe-top shrink-0 text-[#435A66] dark:text-white">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.common.back}
          className="p-2 -ml-1 rounded-full hover:bg-[#435A66]/10 dark:hover:bg-white/15 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        {event.image_url ? (
          <img
            src={event.image_url}
            alt={event.title}
            className="w-10 h-10 rounded-full object-cover shrink-0 ring-2 ring-[#435A66]/25 dark:ring-white/40"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#435A66]/15 dark:bg-white/20 flex items-center justify-center shrink-0 ring-2 ring-[#435A66]/20 dark:ring-white/30">
            <Calendar className="w-5 h-5 text-[#435A66] dark:text-white" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <h2 className="font-sans text-lg font-bold uppercase tracking-wide leading-none truncate">
            {event.title}
          </h2>
          <p className="text-[11px] text-[#435A66]/75 dark:text-white/80 truncate">
            {participantCount} {t.events.groupChatSubtitle} · {event.location}
          </p>
        </div>

        {/* Little bell icon to mute/unmute notifications for this group chat */}
        <button
          type="button"
          disabled={togglingMute}
          onClick={handleToggleMute}
          title={muted ? t.events.unmuteTooltip : t.events.muteTooltip}
          aria-label={muted ? t.events.unmuteTooltip : t.events.muteTooltip}
          className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
            muted
              ? "bg-[#435A66]/20 text-[#435A66]/70 hover:bg-[#435A66]/30 dark:bg-black/25 dark:text-white/75 dark:hover:bg-black/35"
              : "bg-[#435A66]/12 text-[#435A66] hover:bg-[#435A66]/20 dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
          }`}
        >
          {muted ? (
            <BellOff className="w-5 h-5" />
          ) : (
            <Bell className="w-5 h-5" />
          )}
        </button>
      </header>

      {/* Rounded Chat Sheet */}
      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] flex flex-col min-h-0 overflow-hidden relative">
        {/* Date strip */}
        <div className="px-5 py-2 bg-[#D5DADF]/65 dark:bg-[#2C3034] border-b border-[#CFD5D9] dark:border-white/10 text-[11px] text-neutral-600 dark:text-neutral-400 flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">
            {formatEventDateTime(event.starts_at, locale)} · {event.location}
          </span>
          {muted && (
            <span className="inline-flex items-center gap-1 text-neutral-400 shrink-0">
              <BellOff className="w-3 h-3" />
            </span>
          )}
        </div>

        {/* Brief toast when toggling mute bell */}
        {muteToast && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-neutral-900/90 dark:bg-black/90 text-white text-xs font-semibold shadow-md whitespace-nowrap">
            {muteToast}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 text-neutral-400">
              <div className="w-14 h-14 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center mb-3">
                <Calendar className="w-7 h-7" />
              </div>
              <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400 max-w-[240px]">
                {t.events.sayHelloGroup}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const mine = msg.sender_id === currentUserId;
              const sender = profilesById.get(msg.sender_id);

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${
                    mine ? "justify-end" : "justify-start"
                  }`}
                >
                  {!mine && (
                    <Avatar
                      avatarUrl={sender?.avatar_url ?? null}
                      displayName={sender?.display_name ?? "?"}
                      username={sender?.username}
                      size="sm"
                      className="!w-7 !h-7 !text-[10px] mb-0.5"
                    />
                  )}
                  <div
                    className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-sm leading-snug break-words ${
                      mine
                        ? "bg-[#435A66] text-white rounded-br-md"
                        : "bg-[#D1D7DB] dark:bg-[#32363B] text-neutral-900 dark:text-neutral-100 rounded-bl-md"
                    }`}
                  >
                    {!mine && sender && (
                      <p className="text-[11px] font-bold text-[#435A66] dark:text-[#8FB4C7] mb-0.5">
                        {sender.display_name}
                      </p>
                    )}
                    <p>{msg.body}</p>
                    <p
                      className={`mt-1 text-[10px] text-right ${
                        mine ? "text-white/70" : "text-neutral-400"
                      }`}
                    >
                      {formatShortTime(msg.created_at, locale)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {sendError && (
          <div className="px-4 py-2 bg-[#A82337]/10 dark:bg-[#A82337]/25 text-[#A82337] dark:text-[#f07587] text-xs font-semibold text-center">
            {sendError}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="px-3.5 pt-2.5 safe-bottom border-t border-[#CFD5D9] dark:border-white/10 bg-[#E2E6E8] dark:bg-[#232629] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t.chats.typeMessage}
            maxLength={2000}
            className="flex-1 px-4 py-3 rounded-full bg-[#D1D7DB] dark:bg-[#32363B] text-[16px] sm:text-sm text-neutral-900 dark:text-white placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label={t.chats.send}
            className="w-11 h-11 rounded-full bg-[#435A66] hover:bg-[#354852] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
