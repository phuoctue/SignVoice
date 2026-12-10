"use client";

import { clsx } from "clsx";
import { useLocalePreferences, useT } from "../lib/i18n/client";
import type { Locale } from "../lib/i18n/types";

const LOCALE_OPTIONS: ReadonlyArray<{ value: Locale; short: string; labelKey: "languageSwitchEn" | "languageSwitchVi" }> = [
  { value: "en", short: "EN", labelKey: "languageSwitchEn" },
  { value: "vi", short: "VI", labelKey: "languageSwitchVi" },
];

export function AppLanguageSwitch({
  className,
  testId = "app-language-switch",
}: {
  className?: string;
  testId?: string;
}) {
  const t = useT("app");
  const { locale, switchLocale, busy } = useLocalePreferences();

  return (
    <fieldset
      aria-label={t("headerLanguageSwitchLabel")}
      disabled={busy}
      data-testid={testId}
      className={clsx("app-lang-switch", className)}
    >
      {LOCALE_OPTIONS.map((option) => {
        const active = locale === option.value;
        const accessibleLabel = t(option.labelKey);
        return (
          <button
            key={option.value}
            type="button"
            lang={option.value}
            aria-pressed={active}
            aria-label={accessibleLabel}
            title={accessibleLabel}
            data-locale={option.value}
            className="app-lang-option"
            onClick={() => {
              if (!active) void switchLocale(option.value);
            }}
          >
            {option.short}
          </button>
        );
      })}
    </fieldset>
  );
}
