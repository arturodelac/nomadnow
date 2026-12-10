"use client";

import { getInitials, getPlaceholderGradient } from "@/lib/helpers";

interface AvatarProps {
  avatarUrl: string | null;
  displayName: string;
  username?: string;
  size?: "sm" | "md" | "lg" | "card";
  className?: string;
}

export function Avatar({
  avatarUrl,
  displayName,
  username,
  size = "md",
  className = "",
}: AvatarProps) {
  const seed = username || displayName || "nomad";
  const initials = getInitials(displayName, username);
  const gradient = getPlaceholderGradient(seed);

  if (size === "card") {
    if (avatarUrl) {
      return (
        <img
          src={avatarUrl}
          alt={displayName}
          className={`w-full h-full object-cover object-top select-none ${className}`}
          draggable={false}
        />
      );
    }

    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${gradient} flex flex-col items-center justify-center relative select-none ${className}`}
      >
        <div className="w-32 h-32 rounded-full bg-white/15 border-2 border-white/30 flex items-center justify-center backdrop-blur-xs shadow-inner">
          <span className="font-condensed text-6xl font-extrabold tracking-wider text-white">
            {initials}
          </span>
        </div>
        {username && (
          <span className="mt-4 px-3 py-1 rounded-full bg-black/20 text-white/90 text-xs font-medium tracking-wide">
            @{username}
          </span>
        )}
      </div>
    );
  }

  const dims =
    size === "sm"
      ? "w-10 h-10 text-sm"
      : size === "lg"
        ? "w-16 h-16 text-xl"
        : "w-12 h-12 text-base";

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${dims} rounded-full object-cover object-top shrink-0 bg-neutral-200 dark:bg-[#32363B] ${className}`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full shrink-0 bg-gradient-to-br ${gradient} text-white font-condensed font-bold flex items-center justify-center tracking-wide ${className}`}
    >
      {initials}
    </div>
  );
}
