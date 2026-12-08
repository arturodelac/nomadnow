"use client";

import { Calendar, Compass, MessageCircle, ShieldCheck, User } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";

export type AppTab = "discover" | "events" | "chats" | "profile" | "admin";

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

  return (
    <nav
      className={`bg-white px-2 pt-2.5 safe-bottom shrink-0 border-t border-neutral-100 ${
        isBlueAbove
          ? "rounded-t-[28px] shadow-[0_-6px_24px_rgba(0,0,0,0.08)]"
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
              className={`relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-2xl transition-all cursor-pointer ${
                active
                  ? "text-[#4A82A0]"
                  : "text-neutral-400 hover:text-neutral-600"
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-6 h-6 transition-transform ${
                    active ? "scale-110 stroke-[2.4]" : "stroke-[2]"
                  }`}
                />
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#A82337] text-white text-[10px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                ) : null}
              </div>
              <span
                className={`text-[11px] font-semibold tracking-tight ${
                  active ? "text-[#4A82A0]" : "text-neutral-400"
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
