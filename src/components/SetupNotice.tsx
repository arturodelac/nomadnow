"use client";

import { Database } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { LanguageToggle } from "./LanguageToggle";

export function SetupNotice() {
  const { t } = useI18n();

  return (
    <div className="flex-1 flex flex-col bg-[#C6CDD1] dark:bg-[#435A66] text-[#435A66] dark:text-white">
      <header className="px-5 pb-4 flex items-center justify-between safe-top">
        <h1 className="font-display text-3xl tracking-tight">
          <span className="text-[#435A66] dark:text-white">NOMAD</span>
          <span className="text-[#997F46]">NOW</span>
        </h1>
        <LanguageToggle variant="dark" />
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] text-neutral-800 dark:text-neutral-200 rounded-t-[28px] p-6 overflow-y-auto">
        <div className="w-12 h-12 rounded-2xl bg-[#435A66]/15 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center mb-4">
          <Database className="w-6 h-6" />
        </div>
        <h2 className="font-condensed text-3xl font-extrabold uppercase tracking-tight text-neutral-900 dark:text-white">
          {t.setup.title}
        </h2>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">{t.setup.subtitle}</p>

        <ol className="mt-6 space-y-3 text-sm text-neutral-700 dark:text-neutral-200">
          <li className="p-3.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034]">{t.setup.step1}</li>
          <li className="p-3.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034]">{t.setup.step2}</li>
          <li className="p-3.5 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034]">{t.setup.step3}</li>
        </ol>
      </div>
    </div>
  );
}
