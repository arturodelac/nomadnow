"use client";

import { useI18n } from "@/i18n/I18nProvider";

export function LanguageToggle({ variant = "light" }: { variant?: "light" | "dark" }) {
  const { locale, setLocale } = useI18n();

  const containerClass =
    variant === "dark"
      ? "bg-white/20 text-white"
      : "bg-neutral-200/80 text-neutral-700";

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
            ? "bg-white text-[#435A66] shadow-xs"
            : variant === "dark"
              ? "text-white/85 hover:text-white"
              : "text-neutral-600 hover:text-neutral-900"
        }`}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
          locale === "en"
            ? "bg-white text-[#435A66] shadow-xs"
            : variant === "dark"
              ? "text-white/85 hover:text-white"
              : "text-neutral-600 hover:text-neutral-900"
        }`}
      >
        EN
      </button>
    </div>
  );
}
