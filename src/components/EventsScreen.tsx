"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  compressImageFile,
  formatEventDateTime,
  isPastEvent,
} from "@/lib/helpers";
import { triggerPushNotification } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";
import type {
  EventParticipantRow,
  EventRow,
  EventWithDetails,
  Profile,
} from "@/lib/types";
import { Avatar } from "./Avatar";

interface EventsScreenProps {
  currentUser: Profile;
  onOpenEventChat: (event: EventWithDetails) => void;
}

function defaultDateTimeLocal(): string {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function EventsScreen({
  currentUser,
  onOpenEventChat,
}: EventsScreenProps) {
  const { t, locale } = useI18n();
  const [events, setEvents] = useState<EventWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<"upcoming" | "past">("upcoming");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  // Create event modal state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState(defaultDateTimeLocal);
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadEvents = useCallback(async () => {
    const supabase = createClient();
    const [{ data: eventRows }, { data: participantRows }, { data: profileRows }] =
      await Promise.all([
        supabase.from("events").select("*").order("starts_at", { ascending: true }),
        supabase
          .from("event_participants")
          .select("*")
          .order("joined_at", { ascending: true }),
        supabase.from("profiles").select("*").eq("status", "approved"),
      ]);

    const profileMap = new Map<string, Profile>();
    ((profileRows as Profile[]) ?? []).forEach((p) => profileMap.set(p.id, p));

    const partsByEvent = new Map<string, EventParticipantRow[]>();
    ((participantRows as EventParticipantRow[]) ?? []).forEach((row) => {
      const list = partsByEvent.get(row.event_id) ?? [];
      list.push(row);
      partsByEvent.set(row.event_id, list);
    });

    const enriched: EventWithDetails[] = ((eventRows as EventRow[]) ?? []).map(
      (ev) => {
        const rows = partsByEvent.get(ev.id) ?? [];
        const participants: Profile[] = [];
        let myRow: EventParticipantRow | undefined;

        rows.forEach((r) => {
          if (r.user_id === currentUser.id) myRow = r;
          const prof = profileMap.get(r.user_id);
          if (prof) participants.push(prof);
        });

        return {
          ...ev,
          creator: profileMap.get(ev.creator_id) ?? null,
          participants,
          isAttending: Boolean(myRow),
          notificationsMuted: myRow?.notifications_muted ?? false,
          lastReadAt: myRow?.last_read_at ?? null,
        };
      }
    );

    setEvents(enriched);
    setLoading(false);
  }, [currentUser.id]);

  useEffect(() => {
    loadEvents();

    const supabase = createClient();
    const channel = supabase
      .channel(`events-feed:${currentUser.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "events" },
        () => loadEvents()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "event_participants" },
        () => loadEvents()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser.id, loadEvents]);

  const upcomingEvents = useMemo(
    () =>
      events
        .filter((e) => !isPastEvent(e.starts_at))
        .sort(
          (a, b) =>
            new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
        ),
    [events]
  );

  const pastEvents = useMemo(
    () =>
      events
        .filter((e) => isPastEvent(e.starts_at))
        .sort(
          (a, b) =>
            new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()
        ),
    [events]
  );

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId]
  );

  const handleToggleAttend = async (ev: EventWithDetails) => {
    if (busyEventId) return;
    setBusyEventId(ev.id);
    const supabase = createClient();

    try {
      if (ev.isAttending) {
        await supabase
          .from("event_participants")
          .delete()
          .eq("event_id", ev.id)
          .eq("user_id", currentUser.id);
      } else {
        const { error } = await supabase.from("event_participants").insert({
          event_id: ev.id,
          user_id: currentUser.id,
        });
        if (!error) {
          triggerPushNotification({ type: "event_rsvp", eventId: ev.id });
        }
      }
      await loadEvents();
    } finally {
      setBusyEventId(null);
    }
  };

  const handleDeleteEvent = async (ev: EventWithDetails) => {
    if (!window.confirm(t.events.deleteConfirm)) return;
    setBusyEventId(ev.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("events").delete().eq("id", ev.id);
      if (!error) {
        setSelectedEventId(null);
        await loadEvents();
      }
    } finally {
      setBusyEventId(null);
    }
  };

  const handlePickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearCreateForm = () => {
    setTitle("");
    setStartsAt(defaultDateTimeLocal());
    setLocation("");
    setDescription("");
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    setCreateError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !location.trim() || !startsAt) return;

    setCreating(true);
    setCreateError(null);
    const supabase = createClient();

    try {
      let uploadedUrl: string | null = null;
      if (imageFile) {
        const compressed = await compressImageFile(imageFile, 1200);
        const path = `${currentUser.id}/event-${Date.now()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from("event-images")
          .upload(path, compressed, {
            contentType: "image/jpeg",
            upsert: true,
          });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage
          .from("event-images")
          .getPublicUrl(path);
        uploadedUrl = urlData.publicUrl;
      }

      const isoStart = new Date(startsAt).toISOString();
      const { data: created, error: insertError } = await supabase
        .from("events")
        .insert({
          creator_id: currentUser.id,
          title: title.trim().slice(0, 80),
          location: location.trim().slice(0, 80),
          description: description.trim().slice(0, 600),
          starts_at: isoStart,
          image_url: uploadedUrl,
        })
        .select("id")
        .single();

      if (insertError || !created) {
        throw insertError ?? new Error("Failed to create event");
      }

      triggerPushNotification({
        type: "event_created",
        eventId: created.id as string,
      });

      clearCreateForm();
      setShowCreate(false);
      await loadEvents();
      setSelectedEventId(created.id as string);
    } catch {
      setCreateError(t.common.errorGeneric);
    } finally {
      setCreating(false);
    }
  };

  // Event Detail View
  if (selectedEvent) {
    const canDelete =
      selectedEvent.creator_id === currentUser.id ||
      currentUser.role === "admin";
    const isHost = selectedEvent.creator_id === currentUser.id;
    const past = isPastEvent(selectedEvent.starts_at);

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
        <header className="px-4 pb-3 flex items-center gap-3 safe-top shrink-0 text-[#435A66] dark:text-white">
          <button
            type="button"
            onClick={() => setSelectedEventId(null)}
            aria-label={t.common.back}
            className="p-2 -ml-1 rounded-full hover:bg-[#435A66]/10 dark:hover:bg-white/15 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-sans text-lg font-bold uppercase tracking-wide truncate flex-1">
            {selectedEvent.title}
          </h1>
          {canDelete && (
            <button
              type="button"
              disabled={busyEventId === selectedEvent.id}
              onClick={() => handleDeleteEvent(selectedEvent)}
              aria-label={t.events.deleteEvent}
              className="p-2 rounded-full bg-[#435A66]/12 hover:bg-[#A82337] text-[#435A66] hover:text-white dark:bg-white/15 dark:text-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </header>

        <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] overflow-y-auto px-5 pt-5 pb-24 space-y-5">
          {selectedEvent.image_url && (
            <div className="rounded-2xl overflow-hidden bg-neutral-100 dark:bg-[#32363B] aspect-[16/10] w-full">
              <img
                src={selectedEvent.image_url}
                alt={selectedEvent.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div>
            <h2 className="font-sans text-xl font-bold uppercase tracking-wide text-neutral-900 dark:text-white leading-snug">
              {selectedEvent.title}
            </h2>

            <div className="mt-3 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#354852] dark:text-[#8FB4C7] text-xs font-semibold">
                <Calendar className="w-3.5 h-3.5" />
                {formatEventDateTime(selectedEvent.starts_at, locale)}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 text-xs font-semibold">
                <MapPin className="w-3.5 h-3.5 text-[#435A66] dark:text-[#8FB4C7]" />
                {selectedEvent.location}
              </span>
            </div>

            {selectedEvent.creator && (
              <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
                {t.events.hostedBy}{" "}
                <span className="font-semibold text-neutral-800 dark:text-neutral-100">
                  {selectedEvent.creator.display_name}
                </span>{" "}
                (@{selectedEvent.creator.username})
              </p>
            )}
          </div>

          {selectedEvent.description && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
              {selectedEvent.description}
            </p>
          )}

          {/* Action Buttons */}
          <div className="space-y-2.5">
            {selectedEvent.isAttending ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenEventChat(selectedEvent)}
                  className="w-full py-3.5 rounded-2xl bg-[#435A66] hover:bg-[#354852] text-white font-condensed text-xl font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-5 h-5" />
                  {t.events.openGroupChat}
                </button>
                {!isHost && (
                  <button
                    type="button"
                    disabled={busyEventId === selectedEvent.id}
                    onClick={() => handleToggleAttend(selectedEvent)}
                    className="w-full py-2.5 rounded-2xl border border-neutral-200 dark:border-white/10 hover:border-[#A82337] text-neutral-600 dark:text-neutral-300 hover:text-[#A82337] dark:hover:text-[#f07587] text-xs font-semibold cursor-pointer"
                  >
                    {t.events.unattend}
                  </button>
                )}
              </>
            ) : (
              <>
                {!past && (
                  <button
                    type="button"
                    disabled={busyEventId === selectedEvent.id}
                    onClick={() => handleToggleAttend(selectedEvent)}
                    className="w-full py-3.5 rounded-2xl bg-[#4BA572] hover:bg-[#3D8C5F] text-white font-condensed text-xl font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {busyEventId === selectedEvent.id ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Check className="w-5 h-5" />
                    )}
                    {t.events.attend}
                  </button>
                )}
                <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
                  {t.events.joinToChat}
                </p>
              </>
            )}
          </div>

          {/* Participants list */}
          <div className="pt-2 border-t border-[#CFD5D9] dark:border-white/10">
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-[#435A66] dark:text-[#8FB4C7]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t.events.participantsTitle} ({selectedEvent.participants.length})
              </h3>
            </div>

            <div className="space-y-2.5">
              {selectedEvent.participants.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034]"
                >
                  <Avatar
                    avatarUrl={p.avatar_url}
                    displayName={p.display_name}
                    username={p.username}
                    size="sm"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-sans text-sm font-bold uppercase tracking-wide text-neutral-900 dark:text-white truncate leading-none">
                        {p.display_name}
                      </p>
                      {p.id === selectedEvent.creator_id && (
                        <span className="px-2 py-0.5 rounded-full bg-[#435A66]/15 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] text-[10px] font-bold uppercase">
                          {t.events.hostBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      @{p.username}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const visibleEvents = subTab === "upcoming" ? upcomingEvents : pastEvents;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center justify-between gap-3">
          <h1 className="font-display text-[40px] tracking-tight text-[#435A66] dark:text-white uppercase leading-none select-none">
            {t.events.title}
          </h1>
          <button
            type="button"
            onClick={() => {
              clearCreateForm();
              setShowCreate(true);
            }}
            className="px-3.5 py-2 rounded-full bg-[#435A66] dark:bg-[#232629] text-white text-xs font-bold uppercase tracking-wide flex items-center gap-1 shadow-xs hover:bg-[#354852] dark:hover:bg-[#2C3034] cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.8]" />
            {t.events.createBtn}
          </button>
        </div>
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-5 pb-24 overflow-y-auto flex flex-col min-h-0">
        {/* Upcoming / Past Switcher */}
        <div className="flex rounded-full bg-[#D5DADF] dark:bg-[#2C3034] p-1 mb-4 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab("upcoming")}
            className={`flex-1 py-2 rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
              subTab === "upcoming"
                ? "bg-[#435A66] text-white"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.events.upcomingTab} ({upcomingEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("past")}
            className={`flex-1 py-2 rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
              subTab === "past"
                ? "bg-[#435A66] text-white"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.events.pastTab} ({pastEvents.length})
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <div className="w-14 h-14 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center mb-3">
              <Calendar className="w-7 h-7" />
            </div>
            <p className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-800 dark:text-neutral-100">
              {subTab === "upcoming"
                ? t.events.emptyUpcomingTitle
                : t.events.emptyPastTitle}
            </p>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 max-w-[260px]">
              {subTab === "upcoming"
                ? t.events.emptyUpcomingSubtitle
                : t.events.emptyPastSubtitle}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleEvents.map((ev) => {
              const isHost = ev.creator_id === currentUser.id;
              return (
                <div
                  key={ev.id}
                  onClick={() => setSelectedEventId(ev.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setSelectedEventId(ev.id);
                    }
                  }}
                  className="rounded-3xl border border-[#CFD5D9] dark:border-white/10 bg-[#ECEFF1] dark:bg-[#2C3034] shadow-xs overflow-hidden hover:border-[#435A66]/50 dark:hover:border-[#8FB4C7]/40 transition-colors cursor-pointer"
                >
                  {ev.image_url && (
                    <div className="aspect-[16/9] w-full bg-neutral-100 dark:bg-[#32363B] overflow-hidden">
                      <img
                        src={ev.image_url}
                        alt={ev.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#354852] dark:text-[#8FB4C7]">
                        <Calendar className="w-3 h-3" />
                        {formatEventDateTime(ev.starts_at, locale)}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200">
                        <MapPin className="w-3 h-3 text-[#435A66] dark:text-[#8FB4C7]" />
                        {ev.location}
                      </span>
                    </div>

                    <h2 className="font-sans text-[17px] font-bold uppercase tracking-wide text-neutral-900 dark:text-white leading-snug">
                      {ev.title}
                    </h2>

                    {ev.description && (
                      <p className="text-xs text-neutral-600 dark:text-neutral-300 line-clamp-2 leading-relaxed">
                        {ev.description}
                      </p>
                    )}

                    <div className="pt-1 flex items-center justify-between gap-2">
                      {/* Stacked participant avatars */}
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex -space-x-2">
                          {ev.participants.slice(0, 4).map((p) => (
                            <Avatar
                              key={p.id}
                              avatarUrl={p.avatar_url}
                              displayName={p.display_name}
                              username={p.username}
                              size="sm"
                              className="!w-7 !h-7 !text-[10px] ring-2 ring-[#ECEFF1] dark:ring-[#2C3034]"
                            />
                          ))}
                        </div>
                        <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                          {ev.participants.length} {t.events.goingCount}
                        </span>
                      </div>

                      {subTab === "upcoming" && (
                        <button
                          type="button"
                          disabled={busyEventId === ev.id || isHost}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isHost) handleToggleAttend(ev);
                          }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                            ev.isAttending
                              ? "bg-[#4BA572]/15 dark:bg-[#4BA572]/25 text-[#2d7a4f] dark:text-[#6fd19a]"
                              : "bg-[#435A66] text-white hover:bg-[#354852]"
                          } ${isHost ? "opacity-90 cursor-default" : ""}`}
                        >
                          {ev.isAttending && <Check className="w-3.5 h-3.5" />}
                          {ev.isAttending
                            ? t.events.attending
                            : t.events.attend}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Event Modal */}
      {showCreate && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-[#E2E6E8] dark:bg-[#2C3034] rounded-t-[28px] sm:rounded-[28px] max-h-[90%] flex flex-col overflow-hidden shadow-2xl border border-[#CFD5D9] dark:border-white/10">
            <div className="px-5 py-4 border-b border-[#CFD5D9] dark:border-white/10 flex items-center justify-between shrink-0">
              <h2 className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-900 dark:text-white">
                {t.events.createTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-full text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateEvent}
              className="p-5 overflow-y-auto space-y-3.5 safe-bottom"
            >
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.events.fieldTitle}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.events.fieldTitlePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.events.fieldDateTime}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.events.fieldLocation}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t.events.fieldLocationPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400">
                    {t.events.fieldDescription}
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    {description.length}/600
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.events.fieldDescriptionPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              {/* Optional Image */}
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1.5">
                  {t.events.fieldImage}
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickImage}
                  className="hidden"
                />
                {imagePreview ? (
                  <div className="relative rounded-2xl overflow-hidden aspect-[16/9] bg-[#D5DADF] dark:bg-[#232629]">
                    <img
                      src={imagePreview}
                      alt="Event preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(imagePreview);
                        setImagePreview(null);
                        setImageFile(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] border-2 border-dashed border-neutral-300 dark:border-white/15 hover:border-[#435A66] dark:hover:border-[#8FB4C7] text-neutral-500 dark:text-neutral-300 hover:text-[#435A66] dark:hover:text-[#8FB4C7] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    {t.events.pickImage}
                  </button>
                )}
              </div>

              {createError && (
                <p className="text-xs font-semibold text-[#A82337] dark:text-[#f07587]">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full py-3.5 rounded-2xl bg-[#435A66] hover:bg-[#354852] disabled:opacity-60 text-white font-condensed text-xl font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                {creating && <Loader2 className="w-5 h-5 animate-spin" />}
                {t.events.publishBtn}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
