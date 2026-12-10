"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { triggerPushNotification } from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";
import type { AccountStatus, AdminResident, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";

interface AdminScreenProps {
  currentUserId: string;
  onPendingCountChange: (count: number) => void;
}

export function AdminScreen({
  currentUserId,
  onPendingCountChange,
}: AdminScreenProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<"pending" | "residents">("pending");
  const [residents, setResidents] = useState<AdminResident[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Password reset modal state
  const [resetTarget, setResetTarget] = useState<AdminResident | null>(null);
  const [tempPassword, setTempPassword] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const loadResidents = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: profiles }, { data: privates }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("resident_private").select("user_id, apartment_number"),
      ]);

      const aptMap = new Map<string, string>();
      (privates ?? []).forEach((row: { user_id: string; apartment_number: string }) => {
        aptMap.set(row.user_id, row.apartment_number);
      });

      const merged: AdminResident[] = ((profiles as Profile[]) ?? []).map((p) => ({
        ...p,
        apartment_number: aptMap.get(p.id) ?? "—",
      }));

      setResidents(merged);
      onPendingCountChange(merged.filter((r) => r.status === "pending").length);
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    loadResidents();
  }, [loadResidents]);

  const updateStatus = async (userId: string, status: AccountStatus) => {
    setBusyId(userId);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({ status })
        .eq("id", userId);
      if (!error) {
        setResidents((prev) => {
          const next = prev.map((r) => (r.id === userId ? { ...r, status } : r));
          onPendingCountChange(next.filter((r) => r.status === "pending").length);
          return next;
        });
        if (status === "approved") {
          triggerPushNotification({ type: "approved", targetUserId: userId });
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || tempPassword.length < 6) return;
    setResetLoading(true);
    setResetMessage(null);
    try {
      const res = await fetch("/api/admin/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: resetTarget.id,
          newPassword: tempPassword,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setResetMessage(json.error ?? t.common.errorGeneric);
      } else {
        setResetMessage(t.admin.resetPasswordSuccess);
        setTempPassword("");
      }
    } catch {
      setResetMessage(t.common.errorGeneric);
    } finally {
      setResetLoading(false);
    }
  };

  const pendingList = useMemo(
    () => residents.filter((r) => r.status === "pending"),
    [residents]
  );

  const filteredResidents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return residents;
    return residents.filter(
      (r) =>
        r.display_name.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        r.apartment_number.toLowerCase().includes(q)
    );
  }, [residents, query]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center justify-between gap-3">
          <h1 className="font-display text-[40px] tracking-tight text-[#435A66] dark:text-white uppercase leading-none select-none">
            {t.admin.title}
          </h1>
          <button
            type="button"
            onClick={loadResidents}
            className="p-2 rounded-full bg-[#435A66]/12 text-[#435A66] hover:bg-[#435A66]/20 dark:bg-white/15 dark:text-white dark:hover:bg-white/25 cursor-pointer"
            aria-label={t.common.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-5 pb-24 overflow-y-auto flex flex-col min-h-0">
        {/* Sub-tabs */}
        <div className="flex rounded-full bg-[#D5DADF] dark:bg-[#2C3034] p-1 mb-4 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab("pending")}
            className={`flex-1 py-2 rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
              subTab === "pending"
                ? "bg-[#435A66] text-white"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.admin.pendingTab} ({pendingList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("residents")}
            className={`flex-1 py-2 rounded-full text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
              subTab === "residents"
                ? "bg-[#435A66] text-white"
                : "text-neutral-600 dark:text-neutral-400"
            }`}
          >
            {t.admin.residentsTab} ({residents.length})
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
          </div>
        ) : subTab === "pending" ? (
          pendingList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-sm text-neutral-400 px-6">
              {t.admin.noPending}
            </div>
          ) : (
            <div className="space-y-3">
              {pendingList.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034] border border-[#CFD5D9] dark:border-white/10 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <Avatar
                      avatarUrl={r.avatar_url}
                      displayName={r.display_name}
                      username={r.username}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-sans text-base font-bold uppercase tracking-wide text-neutral-900 dark:text-white truncate">
                          {r.display_name}
                        </p>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#435A66] text-white text-xs font-bold shrink-0">
                          {t.admin.unitBadge} {r.apartment_number}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">@{r.username}</p>
                      {r.bio && (
                        <p className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-300 leading-snug">
                          {r.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => updateStatus(r.id, "rejected")}
                      className="py-2.5 rounded-xl bg-[#A82337]/12 dark:bg-[#A82337]/25 hover:bg-[#A82337] text-[#A82337] dark:text-[#f07587] hover:text-white text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      {t.admin.reject}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => updateStatus(r.id, "approved")}
                      className="py-2.5 rounded-xl bg-[#4BA572] hover:bg-[#3d8c5f] text-white text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      {t.admin.approve}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.admin.searchResidents}
                className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[#D5DADF] dark:bg-[#32363B] text-[16px] sm:text-xs text-neutral-800 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
              />
            </div>

            {filteredResidents.length === 0 ? (
              <p className="text-center text-sm text-neutral-400 py-8">
                {t.admin.noResidents}
              </p>
            ) : (
              filteredResidents.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034] border border-[#CFD5D9] dark:border-white/10 flex items-center gap-3"
                >
                  <Avatar
                    avatarUrl={r.avatar_url}
                    displayName={r.display_name}
                    username={r.username}
                    size="sm"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-sans text-sm font-bold uppercase tracking-wide text-neutral-900 dark:text-white truncate">
                        {r.display_name}
                      </p>
                      {r.role === "admin" && (
                        <span className="px-1.5 py-0.5 rounded bg-black dark:bg-[#997F46] text-white text-[10px] font-bold uppercase">
                          {t.admin.adminBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      @{r.username} · {t.admin.unitBadge} {r.apartment_number} ·{" "}
                      <span
                        className={
                          r.status === "approved"
                            ? "text-[#4BA572] dark:text-[#6fd19a] font-semibold"
                            : r.status === "rejected"
                              ? "text-[#A82337] dark:text-[#f07587] font-semibold"
                              : "text-amber-600 dark:text-amber-400 font-semibold"
                        }
                      >
                        {r.status === "approved"
                          ? t.admin.approvedStatus
                          : r.status === "rejected"
                            ? t.admin.rejectedStatus
                            : t.admin.pendingStatus}
                      </span>
                    </p>
                  </div>

                  {r.id !== currentUserId && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(r);
                          setTempPassword("");
                          setResetMessage(null);
                        }}
                        title={t.admin.resetPassword}
                        className="p-2 rounded-xl bg-[#E2E6E8] dark:bg-[#232629] border border-[#C6CDD1] dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:text-[#435A66] dark:hover:text-[#8FB4C7] cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      {r.status !== "approved" ? (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => updateStatus(r.id, "approved")}
                          title={t.admin.approve}
                          className="p-2 rounded-xl bg-[#4BA572] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => updateStatus(r.id, "rejected")}
                          title={t.admin.reject}
                          className="p-2 rounded-xl bg-[#A82337]/12 dark:bg-[#A82337]/25 text-[#A82337] dark:text-[#f07587] hover:bg-[#A82337] hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="absolute inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-5">
          <div className="w-full max-w-sm bg-[#E2E6E8] dark:bg-[#2C3034] rounded-3xl p-5 shadow-xl space-y-4 border border-[#CFD5D9] dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-900 dark:text-white">
                {t.admin.resetPassword}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              {t.admin.resetPasswordPrompt}{" "}
              <span className="font-bold text-neutral-900 dark:text-white">
                @{resetTarget.username}
              </span>
              :
            </p>
            <form onSubmit={handlePasswordReset} className="space-y-3">
              <input
                type="text"
                required
                minLength={6}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder={t.admin.newTempPassword}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
              />
              {resetMessage && (
                <p className="text-xs font-semibold text-[#435A66] dark:text-[#8FB4C7]">
                  {resetMessage}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="flex-1 py-2.5 rounded-xl bg-[#435A66] text-white text-xs font-bold uppercase cursor-pointer"
                >
                  {resetLoading ? t.common.saving : t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-600 dark:text-neutral-300 text-xs font-bold uppercase cursor-pointer"
                >
                  {t.common.close}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
