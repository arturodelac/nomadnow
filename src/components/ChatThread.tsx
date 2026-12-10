"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Loader2,
  MoreVertical,
  Send,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { triggerPushNotification } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";
import { formatShortTime } from "@/lib/helpers";
import type { MessageRow, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";

interface ChatThreadProps {
  conversationId: string;
  peer: Profile;
  currentUserId: string;
  onBack: () => void;
  onBlocked: () => void;
}

export function ChatThread({
  conversationId,
  peer,
  currentUserId,
  onBack,
  onBlocked,
}: ChatThreadProps) {
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    });
  };

  const loadMessages = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(200);

    setMessages((data as MessageRow[]) ?? []);
    setLoading(false);
    scrollToBottom();

    await supabase.rpc("mark_conversation_read", {
      p_conversation_id: conversationId,
    });
  }, [conversationId]);

  useEffect(() => {
    loadMessages();

    const supabase = createClient();
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload: { new: MessageRow }) => {
          const incoming = payload.new;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          scrollToBottom();

          if (incoming.sender_id !== currentUserId) {
            supabase.rpc("mark_conversation_read", {
              p_conversation_id: conversationId,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, currentUserId, loadMessages]);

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
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: currentUserId,
          body,
        })
        .select("*")
        .single();

      if (error) {
        setDraft(body);
        setSendError(t.chats.blockedBanner);
      } else if (data) {
        const inserted = data as MessageRow;
        setMessages((prev) =>
          prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
        );
        scrollToBottom();
        triggerPushNotification({
          type: "message",
          conversationId,
          preview: body,
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleBlock = async () => {
    if (!window.confirm(t.chats.blockConfirm)) return;
    setBlocking(true);
    try {
      const supabase = createClient();
      await supabase.from("blocks").insert({
        blocker_id: currentUserId,
        blocked_id: peer.id,
      });
      onBlocked();
    } finally {
      setBlocking(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      {/* Header */}
      <header className="px-4 pb-3 flex items-center gap-3 safe-top shrink-0 text-[#435A66] dark:text-white relative">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.common.back}
          className="p-2 -ml-1 rounded-full hover:bg-[#435A66]/10 dark:hover:bg-white/15 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <Avatar
          avatarUrl={peer.avatar_url}
          displayName={peer.display_name}
          username={peer.username}
          size="sm"
          className="ring-2 ring-[#435A66]/25 dark:ring-white/40"
        />

        <div className="flex-1 min-w-0">
          <h2 className="font-sans text-lg font-bold uppercase tracking-wide leading-none truncate">
            {peer.display_name}
          </h2>
          <p className="text-[11px] text-[#435A66]/75 dark:text-white/80 truncate">
            @{peer.username}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="p-2 rounded-full hover:bg-[#435A66]/10 dark:hover:bg-white/15 cursor-pointer"
          aria-label="Menu"
        >
          <MoreVertical className="w-5 h-5" />
        </button>

        {menuOpen && (
          <div className="absolute right-4 top-16 z-40 bg-[#ECEFF1] dark:bg-[#2C3034] text-neutral-800 dark:text-neutral-100 rounded-2xl shadow-xl border border-[#CFD5D9] dark:border-white/10 p-1.5 min-w-[170px]">
            <button
              type="button"
              disabled={blocking}
              onClick={() => {
                setMenuOpen(false);
                handleBlock();
              }}
              className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-[#A82337] dark:text-[#f07587] hover:bg-[#A82337]/10 dark:hover:bg-[#A82337]/20 flex items-center gap-2 cursor-pointer"
            >
              <Ban className="w-4 h-4" />
              {t.chats.blockUser}
            </button>
          </div>
        )}
      </header>

      {/* Rounded Chat Sheet */}
      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] flex flex-col min-h-0 overflow-hidden">
        {/* Peer bio snippet if present */}
        {peer.bio?.trim() && (
          <div className="px-5 py-2.5 bg-[#D5DADF]/65 dark:bg-[#2C3034] border-b border-[#CFD5D9] dark:border-white/10 text-[11px] text-neutral-600 dark:text-neutral-400 truncate">
            {peer.bio}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 text-neutral-400">
              <Avatar
                avatarUrl={peer.avatar_url}
                displayName={peer.display_name}
                username={peer.username}
                size="lg"
                className="mb-3"
              />
              <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                {t.chats.sayHello}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const mine = msg.sender_id === currentUserId;
              return (
                <div
                  key={msg.id}
                  className={`flex ${mine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-sm leading-snug break-words ${
                      mine
                        ? "bg-[#435A66] text-white rounded-br-md"
                        : "bg-[#D1D7DB] dark:bg-[#32363B] text-neutral-900 dark:text-neutral-100 rounded-bl-md"
                    }`}
                  >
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
