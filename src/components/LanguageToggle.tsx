"use client";

import { useI18n } from "@/i18n/I18nProvider";

export function LanguageToggle({ variant = "light" }: { variant?: "light" | "dark" }) {
  const { locale, setLocale } = useI18n();

  const containerClass =
    variant === "dark"
      ? "bg-[#435A66]/12 text-[#435A66] dark:bg-white/20 dark:text-white"
      : "bg-[#D5DADF] text-neutral-700 dark:bg-[#32363B] dark:text-neutral-200";

  return (
    <div
      className={`inline-flex items-center rounded-full p-0.5 text-xs font-semibold ${containerClass}`}
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        onClick={() => setLocale("es")}
        className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
          locale === "es"
            ? variant === "dark"
              ? "bg-[#435A66] text-white dark:bg-white dark:text-[#435A66] shadow-xs"
              : "bg-[#F4F6F7] dark:bg-[#435A66] text-[#435A66] dark:text-white shadow-xs"
            : variant === "dark"
              ? "text-[#435A66]/80 hover:text-[#435A66] dark:text-white/85 dark:hover:text-white"
              : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white"
        }`}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
          locale === "en"
            ? variant === "dark"
              ? "bg-[#435A66] text-white dark:bg-white dark:text-[#435A66] shadow-xs"
              : "bg-[#F4F6F7] dark:bg-[#435A66] text-[#435A66] dark:text-white shadow-xs"
            : variant === "dark"
              ? "text-[#435A66]/80 hover:text-[#435A66] dark:text-white/85 dark:hover:text-white"
              : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white"
        }`}
      >
        EN
      </button>
    </div>
  );
}
