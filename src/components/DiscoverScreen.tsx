"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, MessageCircle, RotateCcw, Sparkles, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { triggerPushNotification } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { Avatar } from "./Avatar";

interface DiscoverScreenProps {
  currentUser: Profile;
  refreshTrigger: number;
  onOpenChat: (conversationId: string, peer: Profile) => void;
}

export function DiscoverScreen({
  currentUser,
  refreshTrigger,
  onOpenChat,
}: DiscoverScreenProps) {
  const { t } = useI18n();
  const [deck, setDeck] = useState<Profile[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [matchModal, setMatchModal] = useState<{
    peer: Profile;
    conversationId: string;
  } | null>(null);

  // Drag / swipe gesture state
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null);
  const dragStartRef = useRef<number | null>(null);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: profiles }, { data: mySwipes }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("status", "approved")
          .neq("id", currentUser.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("swipes")
          .select("target_id, action")
          .eq("swiper_id", currentUser.id),
      ]);

      const swipedIds = new Set<string>();
      let passes = 0;
      (mySwipes ?? []).forEach((s: { target_id: string; action: string }) => {
        swipedIds.add(s.target_id);
        if (s.action === "pass") passes += 1;
      });

      const candidates = ((profiles as Profile[]) ?? []).filter(
        (p) => !swipedIds.has(p.id)
      );

      setDeck(candidates);
      setSkippedCount(passes);
    } finally {
      setLoading(false);
    }
  }, [currentUser.id]);

  useEffect(() => {
    loadDeck();
  }, [loadDeck, refreshTrigger]);

  const currentCard = deck[0] ?? null;
  const nextCard = deck[1] ?? null;

  const handleAction = async (action: "like" | "pass") => {
    if (!currentCard || submitting) return;
    const target = currentCard;
    setSubmitting(true);
    setExitDir(action === "like" ? "right" : "left");

    // Wait briefly for fly-out animation
    await new Promise((r) => setTimeout(r, 220));
    setDeck((prev) => prev.slice(1));
    if (action === "pass") {
      setSkippedCount((c) => c + 1);
    }
    setDragX(0);
    setExitDir(null);

    const rollback = () => {
      setDeck((prev) => [target, ...prev]);
      if (action === "pass") {
        setSkippedCount((c) => Math.max(0, c - 1));
      }
    };

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("record_swipe", {
        p_target_id: target.id,
        p_action: action,
      });

      if (error) {
        rollback();
        return;
      }

      if (data?.matched && data?.conversation_id) {
        const conversationId = data.conversation_id as string;
        setMatchModal({
          peer: target,
          conversationId,
        });
        triggerPushNotification({
          type: "connection",
          targetUserId: target.id,
          conversationId,
        });
      }
    } catch {
      rollback();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSkipped = async () => {
    setResetting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("reset_skipped_profiles");
      if (!error) {
        await loadDeck();
      }
    } finally {
      setResetting(false);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (submitting) return;
    dragStartRef.current = e.clientX;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    setDragX(e.clientX - dragStartRef.current);
  };

  const onPointerUp = () => {
    if (dragStartRef.current === null) return;
    dragStartRef.current = null;
    setIsDragging(false);
    if (dragX > 95) {
      handleAction("like");
    } else if (dragX < -95) {
      handleAction("pass");
    } else {
      setDragX(0);
    }
  };

  const onPointerCancel = () => {
    if (dragStartRef.current === null) return;
    dragStartRef.current = null;
    setIsDragging(false);
    setDragX(0);
  };

  const cardTransform =
    exitDir === "right"
      ? "translateX(130%) rotate(14deg)"
      : exitDir === "left"
        ? "translateX(-130%) rotate(-14deg)"
        : `translateX(${dragX}px) rotate(${dragX * 0.04}deg)`;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66] px-4 pb-24">
      {/* NOMADNOW wordmark matching mockup */}
      <header className="px-1 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center justify-center">
          <h1 className="font-display text-[40px] tracking-tight leading-none select-none">
            <span className="text-[#435A66] dark:text-white">NOMAD</span>
            <span className="text-[#997F46]">NOW</span>
          </h1>
        </div>
      </header>

      {/* Card Stack Container */}
      <div className="flex-1 relative min-h-0 flex items-center justify-center">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-[#435A66] dark:text-white/90">
            <Loader2 className="w-8 h-8 animate-spin" />
            <span className="text-xs font-semibold">{t.common.loading}</span>
          </div>
        ) : !currentCard ? (
          <div className="w-full h-full max-h-[560px] rounded-[28px] bg-[#E2E6E8] dark:bg-[#232629] p-7 flex flex-col items-center justify-center text-center shadow-sm dark:shadow-lg border border-transparent dark:border-white/10">
            <div className="w-16 h-16 rounded-full bg-[#ECEFF1] dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8" />
            </div>
            <h2 className="font-sans text-xl font-bold uppercase tracking-wide text-neutral-900 dark:text-white">
              {t.discover.emptyTitle}
            </h2>
            <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400 max-w-[260px] leading-relaxed">
              {t.discover.emptySubtitle}
            </p>
            {skippedCount > 0 && (
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetSkipped}
                className="mt-6 px-5 py-3 rounded-2xl bg-[#435A66] hover:bg-[#354852] text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw
                  className={`w-4 h-4 ${resetting ? "animate-spin" : ""}`}
                />
                {resetting ? t.discover.resetting : t.discover.resetSkipped}
              </button>
            )}
          </div>
        ) : (
          <div className="relative w-full h-full max-h-[580px]">
            {/* Subtle next-card peek behind active card */}
            {nextCard && (
              <div className="absolute inset-0 rounded-[28px] bg-[#E2E6E8]/85 dark:bg-[#2C3034]/85 scale-[0.96] translate-y-2.5 overflow-hidden pointer-events-none shadow-md" />
            )}

            {/* Active Card matching full-bleed mockup layout */}
            <div
              key={currentCard.id}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              style={{
                transform: cardTransform,
                transition: isDragging
                  ? "none"
                  : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
              className="absolute inset-0 rounded-[28px] bg-[#D5DADF] dark:bg-[#32363B] shadow-xl overflow-hidden touch-pan-y select-none"
            >
              {/* Full-bleed Photo / Placeholder */}
              <Avatar
                avatarUrl={currentCard.avatar_url}
                displayName={currentCard.display_name}
                username={currentCard.username}
                size="card"
              />

              {/* Swipe Stamp Feedback */}
              {dragX > 35 && (
                <div
                  style={{ opacity: Math.min(1, dragX / 110) }}
                  className="absolute top-5 left-5 px-4 py-1.5 rounded-xl border-4 border-[#4BA572] bg-[#4BA572]/20 text-white font-condensed text-2xl font-extrabold uppercase tracking-wider -rotate-12"
                >
                  {t.discover.connect}
                </div>
              )}
              {dragX < -35 && (
                <div
                  style={{ opacity: Math.min(1, Math.abs(dragX) / 110) }}
                  className="absolute top-5 right-5 px-4 py-1.5 rounded-xl border-4 border-[#A82337] bg-[#A82337]/20 text-white font-condensed text-2xl font-extrabold uppercase tracking-wider rotate-12"
                >
                  {t.discover.pass}
                </div>
              )}

              {/* Bottom overlay: Name & Bio on left, circular Pass / Connect buttons on bottom-right */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-20 pb-4 flex items-end justify-between gap-3 pointer-events-none">
                <div className="flex-1 min-w-0 pb-0.5">
                  <h2 className="font-sans text-[22px] font-bold uppercase tracking-wide text-white leading-tight truncate drop-shadow-xs">
                    {currentCard.display_name}
                  </h2>
                  <p className="text-xs font-medium text-white/75 truncate drop-shadow-xs">
                    @{currentCard.username}
                  </p>
                  {currentCard.bio?.trim() && (
                    <p className="mt-1.5 text-[13px] text-white/90 leading-snug font-medium line-clamp-4 drop-shadow-xs">
                      {currentCard.bio}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={submitting}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleAction("pass")}
                    aria-label={t.discover.pass}
                    className="pointer-events-auto w-[52px] h-[52px] rounded-full bg-[#F4F6F7]/95 dark:bg-[#E2E6E8]/95 hover:bg-white text-[#435A66] shadow-[0_6px_20px_rgba(0,0,0,0.24)] border border-black/[0.06] flex items-center justify-center active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <X className="w-6 h-6 stroke-[3]" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => handleAction("like")}
                    aria-label={t.discover.connect}
                    className="pointer-events-auto w-[52px] h-[52px] rounded-full bg-[#F4F6F7]/95 dark:bg-[#E2E6E8]/95 hover:bg-white text-[#435A66] shadow-[0_6px_20px_rgba(0,0,0,0.24)] border border-black/[0.06] flex items-center justify-center active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <Check className="w-6 h-6 stroke-[3]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mutual Connection Modal */}
      {matchModal && (
        <div className="absolute inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-6">
          <div className="w-full max-w-sm rounded-[30px] bg-[#E2E6E8] dark:bg-[#2C3034] p-6 text-center shadow-2xl space-y-5 border border-[#CFD5D9] dark:border-white/10">
            <div className="flex items-center justify-center -space-x-3">
              <Avatar
                avatarUrl={currentUser.avatar_url}
                displayName={currentUser.display_name}
                username={currentUser.username}
                size="lg"
                className="ring-4 ring-[#E2E6E8] dark:ring-[#2C3034]"
              />
              <Avatar
                avatarUrl={matchModal.peer.avatar_url}
                displayName={matchModal.peer.display_name}
                username={matchModal.peer.username}
                size="lg"
                className="ring-4 ring-[#E2E6E8] dark:ring-[#2C3034]"
              />
            </div>

            <div>
              <h3 className="font-display text-3xl text-[#435A66] dark:text-[#8FB4C7] tracking-tight">
                {t.discover.connectionTitle}
              </h3>
              <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                <span className="font-bold text-neutral-900 dark:text-white">
                  {matchModal.peer.display_name}
                </span>{" "}
                — {t.discover.connectionSubtitle}
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const { conversationId, peer } = matchModal;
                  setMatchModal(null);
                  onOpenChat(conversationId, peer);
                }}
                className="w-full py-3.5 rounded-2xl bg-[#4BA572] hover:bg-[#3D8C5F] text-white font-condensed text-xl font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-5 h-5" />
                {t.discover.sayHi}
              </button>
              <button
                type="button"
                onClick={() => setMatchModal(null)}
                className="w-full py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] hover:bg-[#C6CDD1] dark:hover:bg-[#32363B] text-neutral-700 dark:text-neutral-200 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                {t.discover.keepBrowsing}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
