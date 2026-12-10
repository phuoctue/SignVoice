"use client";

import { clsx } from "clsx";
import { Globe } from "lucide-react";
import { useLocalePreferences, useT } from "../lib/i18n/client";
import type { Locale } from "../lib/i18n/types";

const LOCALE_OPTIONS: Readonly<Record<Locale, { short: string; labelKey: "languageSwitchEn" | "languageSwitchVi" }>> = {
  en: { short: "EN", labelKey: "languageSwitchEn" },
  vi: { short: "VI", labelKey: "languageSwitchVi" },
};

/** One compact toggle: shows the current language; pressing it switches to the other one. */
export function AppLanguageSwitch({
  className,
  testId = "app-language-switch",
}: {
  className?: string;
  testId?: string;
}) {
  const t = useT("app");
  const { locale, switchLocale, busy } = useLocalePreferences();
  const current = LOCALE_OPTIONS[locale];
  const next: Locale = locale === "vi" ? "en" : "vi";
  const label = `${t("headerLanguageSwitchLabel")}: ${t(current.labelKey)} → ${t(LOCALE_OPTIONS[next].labelKey)}`;

  return (
    <button
      type="button"
      lang={locale}
      disabled={busy}
      aria-label={label}
      title={label}
      data-testid={testId}
      data-locale={locale}
      className={clsx("app-header-action app-lang-toggle", className)}
      onClick={() => void switchLocale(next)}
    >
      <Globe size={16} strokeWidth={1.9} aria-hidden="true" />
      <span>{current.short}</span>
    </button>
  );
}
