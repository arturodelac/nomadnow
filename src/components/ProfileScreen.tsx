"use client";

import { useRef, useState } from "react";
import {
  Camera,
  Check,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { createClient } from "@/lib/supabase/client";
import { compressImageFile } from "@/lib/helpers";
import type { Profile } from "@/lib/types";
import { Avatar } from "./Avatar";
import { LanguageToggle } from "./LanguageToggle";
import { PushNotificationCard } from "./PushNotificationCard";
import { useTheme, type ThemePreference } from "./ThemeProvider";

interface ProfileScreenProps {
  profile: Profile;
  onProfileUpdated: () => Promise<void>;
  onSkippedReset: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileScreen({
  profile,
  onProfileUpdated,
  onSkippedReset,
  onSignOut,
}: ProfileScreenProps) {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      const supabase = createClient();
      const path = `${profile.id}/avatar-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, compressed, { contentType: "image/jpeg", upsert: true });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: data.publicUrl })
        .eq("id", profile.id);

      if (updateError) throw updateError;
      setAvatarUrl(data.publicUrl);
      await onProfileUpdated();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleRemovePhoto = async () => {
    setUploading(true);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", profile.id);
      setAvatarUrl(null);
      await onProfileUpdated();
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedToast(false);
    setError(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim() || profile.display_name,
          bio: bio.trim().slice(0, 240),
        })
        .eq("id", profile.id);
      if (updateError) throw updateError;
      await onProfileUpdated();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const handleResetSkipped = async () => {
    setResetting(true);
    setResetDone(false);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("reset_skipped_profiles");
      if (rpcError) throw rpcError;
      setResetDone(true);
      onSkippedReset();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center justify-between gap-3">
          <h1 className="font-display text-[40px] tracking-tight text-[#435A66] dark:text-white uppercase leading-none select-none">
            {t.profile.title}
          </h1>
          <LanguageToggle variant="dark" />
        </div>
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-5 pb-24 overflow-y-auto space-y-5">
        {/* Mini Card Preview */}
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-2">
            {t.profile.cardPreview}
          </p>
          <div className="rounded-[24px] overflow-hidden border border-[#CFD5D9] dark:border-white/10 shadow-sm bg-[#ECEFF1] dark:bg-[#2C3034]">
            <div className="px-4 py-2.5 flex items-center justify-between bg-[#ECEFF1] dark:bg-[#2C3034]">
              <span className="font-sans text-xl font-bold uppercase tracking-wide text-[#222222] dark:text-white truncate">
                {displayName || profile.display_name}
              </span>
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                @{profile.username}
              </span>
            </div>
            <div className="relative aspect-[4/4.2] w-full bg-[#D5DADF] dark:bg-[#32363B]">
              <Avatar
                avatarUrl={avatarUrl}
                displayName={displayName || profile.display_name}
                username={profile.username}
                size="card"
              />
              {bio.trim() && (
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/55 to-transparent px-4 pt-8 pb-3">
                  <p className="text-white text-xs leading-snug line-clamp-3">
                    {bio}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Photo controls */}
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="flex-1 py-2.5 px-3 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] hover:bg-[#C6CDD1] dark:hover:bg-[#3B4046] text-neutral-800 dark:text-neutral-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            {t.profile.uploadPhoto}
          </button>
          {avatarUrl && (
            <button
              type="button"
              disabled={uploading}
              onClick={handleRemovePhoto}
              className="py-2.5 px-3 rounded-xl bg-[#D5DADF] dark:bg-[#32363B] hover:bg-[#A82337]/10 dark:hover:bg-[#A82337]/25 text-neutral-600 dark:text-neutral-300 hover:text-[#A82337] dark:hover:text-[#f07587] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t.profile.removePhoto}
            </button>
          )}
        </div>

        {/* Name + Bio Form */}
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400 mb-1">
              {t.profile.displayName}
            </label>
            <input
              type="text"
              required
              maxLength={50}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-[16px] sm:text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                {t.profile.bio}
              </label>
              <span className="text-[11px] text-neutral-400">
                {bio.length}/240
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t.profile.bioPlaceholder}
              className="w-full px-4 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#32363B] text-[16px] sm:text-sm text-neutral-900 dark:text-white placeholder:text-neutral-500 dark:placeholder:text-neutral-400 resize-none focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#A82337] dark:text-[#f07587]">{error}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-[#435A66] hover:bg-[#354852] text-white font-condensed text-lg font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedToast ? (
              <Check className="w-4 h-4" />
            ) : null}
            {savedToast ? t.profile.saved : t.profile.saveChanges}
          </button>
        </form>

        {/* Appearance (System / Light / Dark) */}
        <div className="p-4 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034] border border-[#CFD5D9] dark:border-white/10 space-y-2.5">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {t.profile.appearance}
          </p>
          <div className="grid grid-cols-3 rounded-xl bg-[#D5DADF] dark:bg-[#232629] p-1 gap-1">
            {(
              [
                { id: "system", label: t.profile.themeSystem, icon: Monitor },
                { id: "light", label: t.profile.themeLight, icon: Sun },
                { id: "dark", label: t.profile.themeDark, icon: Moon },
              ] as {
                id: ThemePreference;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }[]
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? "bg-[#F4F6F7] dark:bg-[#435A66] text-neutral-900 dark:text-white shadow-xs"
                      : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Push Notifications */}
        <PushNotificationCard userId={profile.id} variant="profile" />

        {/* Reset Skipped Profiles */}
        <div className="p-4 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034] border border-[#CFD5D9] dark:border-white/10 space-y-2.5">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {t.profile.skippedTitle}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            {t.profile.skippedSubtitle}
          </p>
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetSkipped}
            className="w-full py-2.5 rounded-xl bg-[#E2E6E8] dark:bg-[#232629] border border-[#C6CDD1] dark:border-white/10 hover:border-[#435A66] dark:hover:border-[#8FB4C7] text-neutral-800 dark:text-neutral-100 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`}
            />
            {resetting ? t.discover.resetting : t.profile.resetSkippedBtn}
          </button>
          {resetDone && (
            <p className="text-xs font-semibold text-[#4BA572] dark:text-[#6fd19a]">
              {t.profile.resetSkippedDone}
            </p>
          )}
        </div>

        {/* PWA Install Tip */}
        <div className="p-4 rounded-2xl bg-[#435A66]/10 dark:bg-[#8FB4C7]/10 border border-[#435A66]/15 dark:border-[#8FB4C7]/20 flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-[#435A66] dark:text-[#8FB4C7] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              {t.profile.installTitle}
            </p>
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 leading-relaxed">
              {t.profile.installHint}
            </p>
          </div>
        </div>

        {/* Sign out */}
        <button
          type="button"
          onClick={onSignOut}
          className="w-full py-3 rounded-2xl border border-[#C6CDD1] dark:border-white/10 text-neutral-700 dark:text-neutral-300 hover:bg-[#ECEFF1] dark:hover:bg-[#2C3034] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          {t.profile.signOut}
        </button>
      </div>
    </div>
  );
}
