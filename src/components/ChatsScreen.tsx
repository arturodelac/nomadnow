"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, MessageSquarePlus, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import { formatShortTime, normalizeUsername } from "@/lib/helpers";
import type { ConversationRow, ConversationWithPeer, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";
import { PushNotificationCard } from "./PushNotificationCard";

interface ChatsScreenProps {
  currentUserId: string;
  onOpenChat: (conversationId: string, peer: Profile) => void;
  onUnreadCountChange: (count: number) => void;
}

export function ChatsScreen({
  currentUserId,
  onOpenChat,
  onUnreadCountChange,
}: ChatsScreenProps) {
  const { t, locale } = useI18n();
  const [conversations, setConversations] = useState<ConversationWithPeer[]>([]);
  const [neighbors, setNeighbors] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();

    const [{ data: convoData }, { data: neighborData }, { data: unreadData }] =
      await Promise.all([
        supabase
          .from("conversations")
          .select("*")
          .order("last_message_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("*")
          .eq("status", "approved")
          .neq("id", currentUserId)
          .order("display_name", { ascending: true }),
        supabase
          .from("messages")
          .select("conversation_id")
          .neq("sender_id", currentUserId)
          .is("read_at", null),
      ]);

    const allNeighbors = (neighborData as Profile[]) ?? [];
    setNeighbors(allNeighbors);

    const profileMap = new Map<string, Profile>();
    allNeighbors.forEach((p) => profileMap.set(p.id, p));

    const unreadMap = new Map<string, number>();
    (unreadData ?? []).forEach((row: { conversation_id: string }) => {
      unreadMap.set(
        row.conversation_id,
        (unreadMap.get(row.conversation_id) ?? 0) + 1
      );
    });

    const enriched: ConversationWithPeer[] = [];
    ((convoData as ConversationRow[]) ?? []).forEach((c) => {
      const peerId = c.user_a === currentUserId ? c.user_b : c.user_a;
      const peer = profileMap.get(peerId);
      if (!peer) return;
      enriched.push({
        ...c,
        peer,
        unreadCount: unreadMap.get(c.id) ?? 0,
      });
    });

    setConversations(enriched);
    const totalUnread = enriched.reduce((sum, c) => sum + c.unreadCount, 0);
    onUnreadCountChange(totalUnread);
    setLoading(false);
  }, [currentUserId, onUnreadCountChange]);

  useEffect(() => {
    loadData();

    const supabase = createClient();
    const channel = supabase
      .channel(`inbox:${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, loadData]);

  const trimmed = query.trim();
  const normalizedQuery = normalizeUsername(trimmed);
  const lowerQuery = trimmed.toLowerCase();

  const existingPeerIds = useMemo(
    () => new Set(conversations.map((c) => c.peer.id)),
    [conversations]
  );

  const filteredChats = useMemo(() => {
    if (!trimmed) return conversations;
    return conversations.filter(
      (c) =>
        c.peer.username.includes(normalizedQuery) ||
        c.peer.display_name.toLowerCase().includes(lowerQuery) ||
        (c.last_message_preview ?? "").toLowerCase().includes(lowerQuery)
    );
  }, [conversations, trimmed, normalizedQuery, lowerQuery]);

  // Search approved neighbors by @username or display name so anyone can DM directly
  const matchingNeighbors = useMemo(() => {
    if (!trimmed) return [];
    return neighbors.filter(
      (n) =>
        !existingPeerIds.has(n.id) &&
        (n.username.includes(normalizedQuery) ||
          n.display_name.toLowerCase().includes(lowerQuery))
    );
  }, [neighbors, existingPeerIds, trimmed, normalizedQuery, lowerQuery]);

  const handleStartDm = async (neighbor: Profile) => {
    setOpeningId(neighbor.id);
    try {
      const supabase = createClient();
      const { data: convoId, error } = await supabase.rpc("get_or_create_dm", {
        p_target_id: neighbor.id,
      });
      if (!error && convoId) {
        onOpenChat(convoId as string, neighbor);
      }
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#4A82A0]">
      {/* CHATS Header matching mockup 1 */}
      <header className="px-5 pt-6 pb-4 safe-top shrink-0">
        <h1 className="font-display text-[44px] tracking-tight text-white uppercase leading-none select-none">
          {t.chats.title}
        </h1>
      </header>

      {/* Rounded White Sheet matching mockup 1 */}
      <div className="flex-1 bg-white rounded-t-[28px] px-5 pt-5 pb-4 overflow-y-auto flex flex-col min-h-0">
        {/* Gray Pill Search Bar matching mockup 1 */}
        <div className="relative mb-5 shrink-0">
          <Search className="w-4 h-4 text-neutral-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.chats.searchPlaceholder}
            className="w-full pl-11 pr-10 py-3.5 rounded-full bg-[#D4D4D4] text-neutral-900 placeholder:text-neutral-600/80 text-sm focus:outline-none focus:ring-2 focus:ring-[#4A82A0]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-neutral-600 hover:bg-black/10 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <PushNotificationCard userId={currentUserId} variant="banner" />

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#4A82A0]" />
          </div>
        ) : !trimmed && conversations.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <p className="font-condensed text-2xl font-extrabold uppercase text-neutral-800">
              {t.chats.emptyTitle}
            </p>
            <p className="mt-1.5 text-sm text-neutral-500 max-w-[260px]">
              {t.chats.emptySubtitle}
            </p>
          </div>
        ) : trimmed &&
          filteredChats.length === 0 &&
          matchingNeighbors.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center px-6 text-sm text-neutral-400">
            {t.chats.noResults}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Existing Chats */}
            {filteredChats.length > 0 && (
              <div className="space-y-1">
                {trimmed && (
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                    {t.chats.sectionChats}
                  </p>
                )}
                {filteredChats.map((c) => {
                  const preview = c.last_message_preview
                    ? c.last_message_sender_id === currentUserId
                      ? `${t.chats.youPrefix}${c.last_message_preview}`
                      : c.last_message_preview
                    : t.chats.sayHello;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onOpenChat(c.id, c.peer)}
                      className="w-full py-2.5 px-1.5 rounded-2xl hover:bg-neutral-50 active:bg-neutral-100 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                    >
                      <Avatar
                        avatarUrl={c.peer.avatar_url}
                        displayName={c.peer.display_name}
                        username={c.peer.username}
                        size="md"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-condensed text-[22px] font-extrabold uppercase tracking-tight text-black leading-tight truncate">
                            {c.peer.display_name}
                          </span>
                          <span className="text-[11px] text-neutral-400 shrink-0">
                            {formatShortTime(c.last_message_at, locale)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              c.unreadCount > 0
                                ? "text-neutral-900 font-semibold"
                                : "text-neutral-500"
                            }`}
                          >
                            {preview}
                          </p>
                          {c.unreadCount > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#4A82A0] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {c.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Direct-DM neighbor results from @username search */}
            {matchingNeighbors.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                  {t.chats.sectionNeighbors}
                </p>
                {matchingNeighbors.map((neighbor) => (
                  <button
                    key={neighbor.id}
                    type="button"
                    disabled={openingId === neighbor.id}
                    onClick={() => handleStartDm(neighbor)}
                    className="w-full py-2.5 px-2 rounded-2xl hover:bg-neutral-50 active:bg-neutral-100 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                  >
                    <Avatar
                      avatarUrl={neighbor.avatar_url}
                      displayName={neighbor.display_name}
                      username={neighbor.username}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-condensed text-[21px] font-extrabold uppercase tracking-tight text-black leading-tight truncate">
                        {neighbor.display_name}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        @{neighbor.username}
                        {neighbor.bio ? ` · ${neighbor.bio}` : ""}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-full bg-[#4A82A0]/12 text-[#4A82A0] text-[11px] font-bold flex items-center gap-1 shrink-0">
                      {openingId === neighbor.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                      )}
                      {t.chats.startDm}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
