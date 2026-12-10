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

  return (
    <div className="floating-nav-wrap pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3">
      <nav
        aria-label="Primary"
        className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 p-1.5 rounded-full bg-[#F4F6F7]/95 dark:bg-[#2C3034]/95 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.14)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.5)] border border-black/[0.06] dark:border-white/12 max-w-full"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;

          if (active) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className="relative flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-[#997F46] text-white shadow-xs transition-all duration-200 cursor-pointer shrink-0"
              >
                <Icon className="w-[18px] h-[18px] stroke-[2.4] shrink-0" />
                <span className="text-xs font-bold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="ml-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#A82337] text-white text-[9px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                ) : null}
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.label}
              title={item.label}
              className="relative p-2.5 rounded-full text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all duration-200 cursor-pointer shrink-0"
            >
              <Icon className="w-5 h-5 stroke-[2]" />
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#A82337] text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-[#F4F6F7] dark:ring-[#2C3034]">
                  {item.badge > 9 ? "9+" : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
