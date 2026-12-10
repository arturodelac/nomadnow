"use client";

import {
  Calendar,
  Compass,
  MessageCircle,
  MessageSquareText,
  ShieldCheck,
  User,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";

export type AppTab =
  | "discover"
  | "discussions"
  | "events"
  | "chats"
  | "profile"
  | "admin";

interface BottomNavProps {
  activeTab: AppTab;
  onSelect: (tab: AppTab) => void;
  isAdmin: boolean;
  unreadCount: number;
  pendingCount: number;
}

export function BottomNav({
  activeTab,
  onSelect,
  isAdmin,
  unreadCount,
  pendingCount,
}: BottomNavProps) {
  const { t } = useI18n();

  const items: {
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: "discover", label: t.nav.discover, icon: Compass },
    { id: "discussions", label: t.nav.discussions, icon: MessageSquareText },
    { id: "events", label: t.nav.events, icon: Calendar },
    { id: "chats", label: t.nav.chats, icon: MessageCircle, badge: unreadCount },
    { id: "profile", label: t.nav.profile, icon: User },
  ];

  if (isAdmin) {
    items.push({
      id: "admin",
      label: t.nav.admin,
      icon: ShieldCheck,
      badge: pendingCount,
    });
  }

  const isBlueAbove = activeTab === "discover";
  const compact = items.length >= 6;

  return (
    <nav
      className={`bg-white dark:bg-[#232629] px-1.5 pt-2.5 safe-bottom shrink-0 border-t border-neutral-100 dark:border-white/10 ${
        isBlueAbove
          ? "rounded-t-[28px] shadow-[0_-6px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.35)]"
          : ""
      }`}
    >
      <div className="flex items-center justify-around">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`relative flex flex-col items-center gap-0.5 ${
                compact ? "px-1" : "px-2"
              } py-1.5 rounded-2xl transition-all cursor-pointer min-w-0 ${
                active
                  ? "text-[#435A66] dark:text-[#8FB4C7]"
                  : "text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300"
              }`}
            >
              <div className="relative">
                <Icon
                  className={`${
                    compact ? "w-5 h-5" : "w-6 h-6"
                  } transition-transform ${
                    active ? "scale-110 stroke-[2.4]" : "stroke-[2]"
                  }`}
                />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#A82337] text-white text-[9px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                ) : null}
              </div>
              <span
                className={`${
                  compact ? "text-[10px]" : "text-[11px]"
                } font-semibold tracking-tight truncate ${
                  active
                    ? "text-[#435A66] dark:text-[#8FB4C7]"
                    : "text-neutral-400 dark:text-neutral-500"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
