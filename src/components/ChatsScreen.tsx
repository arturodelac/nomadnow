"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BellOff,
  Calendar,
  Loader2,
  MessageSquarePlus,
  Search,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import { formatShortTime, normalizeUsername } from "@/lib/helpers";
import type {
  ConversationRow,
  ConversationWithPeer,
  EventParticipantRow,
  EventRow,
  EventWithDetails,
  Profile,
} from "@/lib/types";
import { Avatar } from "./Avatar";
import { PushNotificationCard } from "./PushNotificationCard";

interface ChatsScreenProps {
  currentUserId: string;
  onOpenChat: (conversationId: string, peer: Profile) => void;
  onOpenEventChat: (event: EventWithDetails) => void;
  onUnreadCountChange: (count: number) => void;
}

export function ChatsScreen({
  currentUserId,
  onOpenChat,
  onOpenEventChat,
  onUnreadCountChange,
}: ChatsScreenProps) {
  const { t, locale } = useI18n();
  const [conversations, setConversations] = useState<ConversationWithPeer[]>([]);
  const [eventChats, setEventChats] = useState<
    (EventWithDetails & { unreadCount: number })[]
  >([]);
  const [neighbors, setNeighbors] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();

    const [
      { data: convoData },
      { data: neighborData },
      { data: unreadData },
      { data: eventRows },
      { data: participantRows },
      { data: eventMsgRows },
    ] = await Promise.all([
      supabase
        .from("conversations")
        .select("*")
        .order("last_message_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("*")
        .eq("status", "approved")
        .order("display_name", { ascending: true }),
      supabase
        .from("messages")
        .select("conversation_id")
        .neq("sender_id", currentUserId)
        .is("read_at", null),
      supabase
        .from("events")
        .select("*")
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      supabase.from("event_participants").select("*"),
      supabase
        .from("event_messages")
        .select("event_id, sender_id, created_at")
        .neq("sender_id", currentUserId),
    ]);

    const allApproved = (neighborData as Profile[]) ?? [];
    setNeighbors(allApproved.filter((p) => p.id !== currentUserId));

    const profileMap = new Map<string, Profile>();
    allApproved.forEach((p) => profileMap.set(p.id, p));

    const unreadMap = new Map<string, number>();
    (unreadData ?? []).forEach((row: { conversation_id: string }) => {
      unreadMap.set(
        row.conversation_id,
        (unreadMap.get(row.conversation_id) ?? 0) + 1
      );
    });

    const enrichedConvos: ConversationWithPeer[] = [];
    ((convoData as ConversationRow[]) ?? []).forEach((c) => {
      const peerId = c.user_a === currentUserId ? c.user_b : c.user_a;
      const peer = profileMap.get(peerId);
      if (!peer) return;
      enrichedConvos.push({
        ...c,
        peer,
        unreadCount: unreadMap.get(c.id) ?? 0,
      });
    });

    // Build joined event group chats
    const partsByEvent = new Map<string, EventParticipantRow[]>();
    ((participantRows as EventParticipantRow[]) ?? []).forEach((row) => {
      const list = partsByEvent.get(row.event_id) ?? [];
      list.push(row);
      partsByEvent.set(row.event_id, list);
    });

    const eventMsgsByEvent = new Map<string, string[]>();
    (
      (eventMsgRows as { event_id: string; created_at: string }[]) ?? []
    ).forEach((m) => {
      const list = eventMsgsByEvent.get(m.event_id) ?? [];
      list.push(m.created_at);
      eventMsgsByEvent.set(m.event_id, list);
    });

    const myEvents: (EventWithDetails & { unreadCount: number })[] = [];
    let unreadEventMsgs = 0;

    ((eventRows as EventRow[]) ?? []).forEach((ev) => {
      const rows = partsByEvent.get(ev.id) ?? [];
      const myRow = rows.find((r) => r.user_id === currentUserId);
      if (!myRow) return;

      const participants: Profile[] = [];
      rows.forEach((r) => {
        const prof = profileMap.get(r.user_id);
        if (prof) participants.push(prof);
      });

      const lastReadMs = new Date(myRow.last_read_at).getTime();
      const evUnread = (eventMsgsByEvent.get(ev.id) ?? []).filter(
        (ts) => new Date(ts).getTime() > lastReadMs
      ).length;
      unreadEventMsgs += evUnread;

      myEvents.push({
        ...ev,
        creator: profileMap.get(ev.creator_id) ?? null,
        participants,
        isAttending: true,
        notificationsMuted: myRow.notifications_muted,
        lastReadAt: myRow.last_read_at,
        unreadCount: evUnread,
      });
    });

    myEvents.sort((a, b) => {
      const ta = new Date(a.last_message_at ?? a.created_at).getTime();
      const tb = new Date(b.last_message_at ?? b.created_at).getTime();
      return tb - ta;
    });

    setConversations(enrichedConvos);
    setEventChats(myEvents);

    const totalDmUnread = enrichedConvos.reduce(
      (sum, c) => sum + c.unreadCount,
      0
    );
    onUnreadCountChange(totalDmUnread + unreadEventMsgs);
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
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "events" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "event_participants" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "event_messages" },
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

  const filteredEvents = useMemo(() => {
    if (!trimmed) return eventChats;
    return eventChats.filter(
      (ev) =>
        ev.title.toLowerCase().includes(lowerQuery) ||
        ev.location.toLowerCase().includes(lowerQuery) ||
        (ev.last_message_preview ?? "").toLowerCase().includes(lowerQuery)
    );
  }, [eventChats, trimmed, lowerQuery]);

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

  const hasAnyInboxItems = conversations.length > 0 || eventChats.length > 0;
  const hasAnyFilteredResults =
    filteredChats.length > 0 ||
    filteredEvents.length > 0 ||
    matchingNeighbors.length > 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      {/* CHATS Header */}
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center">
          <h1 className="font-display text-[40px] tracking-tight text-[#435A66] dark:text-white uppercase leading-none select-none">
            {t.chats.title}
          </h1>
        </div>
      </header>

      {/* Rounded Sheet */}
      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-5 pb-24 overflow-y-auto flex flex-col min-h-0">
        {/* Search Pill */}
        <div className="relative mb-5 shrink-0">
          <Search className="w-4 h-4 text-neutral-500 dark:text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.chats.searchPlaceholder}
            className="w-full pl-11 pr-10 py-3.5 rounded-full bg-[#D1D7DB] dark:bg-[#32363B] text-neutral-900 dark:text-white placeholder:text-neutral-600/80 dark:placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <PushNotificationCard userId={currentUserId} variant="banner" />

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
          </div>
        ) : !trimmed && !hasAnyInboxItems ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <p className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-800 dark:text-neutral-100">
              {t.chats.emptyTitle}
            </p>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 max-w-[260px]">
              {t.chats.emptySubtitle}
            </p>
          </div>
        ) : trimmed && !hasAnyFilteredResults ? (
          <div className="flex-1 flex items-center justify-center text-center px-6 text-sm text-neutral-400">
            {t.chats.noResults}
          </div>
        ) : (
          <div className="space-y-5 font-sans">
            {/* Joined Event Group Chats */}
            {filteredEvents.length > 0 && (
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                  {t.chats.sectionEvents}
                </p>
                {filteredEvents.map((ev) => {
                  const preview = ev.last_message_preview
                    ? ev.last_message_sender_name
                      ? `${ev.last_message_sender_name}: ${ev.last_message_preview}`
                      : ev.last_message_preview
                    : `${ev.participants.length} ${t.events.goingCount} · ${ev.location}`;

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onOpenEventChat(ev)}
                      className="w-full py-3 px-1.5 rounded-2xl hover:bg-black/[0.04] dark:hover:bg-white/5 active:bg-black/[0.07] dark:active:bg-white/10 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                    >
                      {ev.image_url ? (
                        <img
                          src={ev.image_url}
                          alt={ev.title}
                          className="w-[52px] h-[52px] rounded-full object-cover shrink-0 bg-neutral-100 dark:bg-[#32363B]"
                        />
                      ) : (
                        <div className="w-[52px] h-[52px] rounded-full bg-[#435A66]/15 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center shrink-0">
                          <Calendar className="w-5 h-5" />
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-1">
                        {/* Top row: Name + unread badge aligned */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[16px] font-bold tracking-tight text-[#222222] dark:text-white leading-tight truncate">
                              {ev.title}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] text-[10px] font-bold uppercase shrink-0">
                              {t.chats.eventBadge}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {ev.notificationsMuted && (
                              <BellOff className="w-3.5 h-3.5 text-neutral-400" />
                            )}
                            {ev.unreadCount > 0 && (
                              <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#F26B3A] text-white text-[11px] font-bold flex items-center justify-center">
                                {ev.unreadCount > 99 ? "99+" : ev.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Bottom row: Last message + time aligned */}
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[14px] font-normal text-neutral-500 dark:text-neutral-400 truncate leading-snug">
                            {preview}
                          </p>
                          <span className="text-[13px] font-normal text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
                            {formatShortTime(
                              ev.last_message_at ?? ev.created_at,
                              locale
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Existing 1-on-1 Chats */}
            {filteredChats.length > 0 && (
              <div className="space-y-0.5">
                {(trimmed || filteredEvents.length > 0) && (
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
                      className="w-full py-3 px-1.5 rounded-2xl hover:bg-black/[0.04] dark:hover:bg-white/5 active:bg-black/[0.07] dark:active:bg-white/10 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                    >
                      <Avatar
                        avatarUrl={c.peer.avatar_url}
                        displayName={c.peer.display_name}
                        username={c.peer.username}
                        size="md"
                        className="!w-[52px] !h-[52px]"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        {/* Top row: Bold Inter name + circular unread badge aligned */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[16px] font-bold tracking-tight text-[#222222] dark:text-white leading-tight truncate">
                            {c.peer.display_name}
                          </span>
                          {c.unreadCount > 0 && (
                            <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#F26B3A] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              {c.unreadCount > 99 ? "99+" : c.unreadCount}
                            </span>
                          )}
                        </div>

                        {/* Bottom row: Last message + time aligned */}
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[14px] font-normal text-neutral-500 dark:text-neutral-400 truncate leading-snug">
                            {preview}
                          </p>
                          <span className="text-[13px] font-normal text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
                            {formatShortTime(c.last_message_at, locale)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Direct-DM neighbor results from @username search */}
            {matchingNeighbors.length > 0 && (
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                  {t.chats.sectionNeighbors}
                </p>
                {matchingNeighbors.map((neighbor) => (
                  <button
                    key={neighbor.id}
                    type="button"
                    disabled={openingId === neighbor.id}
                    onClick={() => handleStartDm(neighbor)}
                    className="w-full py-3 px-1.5 rounded-2xl hover:bg-black/[0.04] dark:hover:bg-white/5 active:bg-black/[0.07] dark:active:bg-white/10 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                  >
                    <Avatar
                      avatarUrl={neighbor.avatar_url}
                      displayName={neighbor.display_name}
                      username={neighbor.username}
                      size="md"
                      className="!w-[52px] !h-[52px]"
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className="text-[16px] font-bold tracking-tight text-[#222222] dark:text-white leading-tight truncate">
                        {neighbor.display_name}
                      </p>
                      <p className="text-[13px] text-neutral-400 truncate">
                        @{neighbor.username}
                        {neighbor.bio ? ` · ${neighbor.bio}` : ""}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] text-[11px] font-bold flex items-center gap-1 shrink-0">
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
