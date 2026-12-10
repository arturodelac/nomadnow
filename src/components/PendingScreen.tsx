"use client";

import { useEffect, useState } from "react";
import { Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { Avatar } from "./Avatar";
import { LanguageToggle } from "./LanguageToggle";
import { PushNotificationCard } from "./PushNotificationCard";

interface PendingScreenProps {
  profile: Profile;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function PendingScreen({
  profile,
  onRefresh,
  onSignOut,
}: PendingScreenProps) {
  const { t } = useI18n();
  const [aptNumber, setAptNumber] = useState("");
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio);
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  useEffect(() => {
    const loadPrivate = async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("resident_private")
        .select("apartment_number")
        .eq("user_id", profile.id)
        .single();
      if (data?.apartment_number) {
        setAptNumber(data.apartment_number);
      }
    };
    loadPrivate();
  }, [profile.id]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    const supabase = createClient();
    try {
      await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim() || profile.display_name,
          bio: bio.trim().slice(0, 240),
        })
        .eq("id", profile.id);

      if (aptNumber.trim()) {
        await supabase
          .from("resident_private")
          .update({ apartment_number: aptNumber.trim() })
          .eq("user_id", profile.id);
      }

      await onRefresh();
      setSavedMsg(true);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const isRejected = profile.status === "rejected";

  return (
    <div className="flex-1 flex flex-col bg-[#C6CDD1] dark:bg-[#435A66] min-h-0">
      <header className="px-5 pb-4 flex items-center justify-between safe-top shrink-0">
        <h1 className="font-display text-3xl tracking-tight leading-none">
          <span className="text-[#435A66] dark:text-white">NOMAD</span>
          <span className="text-[#997F46]">NOW</span>
        </h1>
        <LanguageToggle variant="dark" />
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] p-6 overflow-y-auto flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5 mb-6 p-3.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034] border border-[#CFD5D9] dark:border-white/10">
            <Avatar
              avatarUrl={profile.avatar_url}
              displayName={profile.display_name}
              username={profile.username}
              size="lg"
            />
            <div className="min-w-0">
              <p className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-900 dark:text-white truncate">
                {profile.display_name}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">@{profile.username}</p>
              {aptNumber && (
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] text-[11px] font-bold">
                  {t.pending.unitLabel}: {aptNumber}
                </span>
              )}
            </div>
          </div>

          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${
              isRejected
                ? "bg-[#A82337]/12 dark:bg-[#A82337]/25 text-[#A82337] dark:text-[#f07587]"
                : "bg-[#435A66]/15 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7]"
            }`}
          >
            {isRejected ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <Clock className="w-6 h-6" />
            )}
          </div>

          <h2 className="font-condensed text-3xl font-extrabold uppercase tracking-tight text-neutral-900 dark:text-white">
            {isRejected ? t.pending.titleRejected : t.pending.titlePending}
          </h2>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            {isRejected ? t.pending.bodyRejected : t.pending.bodyPending}
          </p>

          {savedMsg && (
            <div className="mt-4 p-3 rounded-2xl bg-[#4BA572]/15 text-[#2d7a4f] dark:text-[#6fd19a] text-xs font-semibold">
              {t.pending.saved}
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSave} className="mt-5 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.auth.displayName}
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white text-[16px] sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.auth.apartmentNumber}
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={aptNumber}
                  onChange={(e) => setAptNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white text-[16px] sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.auth.bio}
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-900 dark:text-white text-[16px] sm:text-sm resize-none"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-[#435A66] text-white text-sm font-semibold cursor-pointer"
                >
                  {saving ? t.common.saving : t.pending.saveDetails}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] text-neutral-600 dark:text-neutral-300 text-sm font-semibold cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-6 space-y-2.5">
              {!isRejected && (
                <PushNotificationCard userId={profile.id} variant="pending" />
              )}
              <button
                type="button"
                onClick={handleCheck}
                disabled={checking}
                className="w-full py-3.5 rounded-2xl bg-[#435A66] hover:bg-[#354852] text-white font-condensed text-lg font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${checking ? "animate-spin" : ""}`}
                />
                {t.pending.checkAgain}
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="w-full py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] hover:bg-neutral-200/80 dark:hover:bg-[#3B4046] text-neutral-700 dark:text-neutral-200 text-sm font-semibold cursor-pointer"
              >
                {t.pending.editDetails}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="mt-8 w-full py-3 rounded-2xl border border-[#C6CDD1] dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:bg-[#ECEFF1] dark:hover:bg-[#2C3034] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          {t.pending.signOut}
        </button>
      </div>
    </div>
  );
}
