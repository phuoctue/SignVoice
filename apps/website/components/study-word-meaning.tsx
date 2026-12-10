"use client";

import type { MeaningEn } from "@signvoice/api-client/dictionary-meaning";
import { useLocale } from "next-intl";
import { dictionaryMeaningView } from "../lib/dictionary-meaning";
import { useT } from "../lib/i18n/client";
import { EnglishMeaningSection, VslDisclaimer } from "./ui/dictionary-meaning";

/** One-line meaning for word lists: the English meaning in the English UI, otherwise the Vietnamese definition. */
export function StudyWordMeaning({ meaning, definition, className }: { meaning?: MeaningEn; definition?: string; className?: string }) {
  const locale = useLocale();
  const t = useT("dictionary");
  const view = dictionaryMeaningView(meaning, "en");
  if (locale === "en" && view.visible && view.text) {
    return <span className={className} lang="en">{view.text}{view.isMachineTranslated && ` · ${t("machineTranslated")}`}</span>;
  }
  return definition ? <span className={className} lang={locale === "en" ? "vi" : undefined}>{definition}</span> : null;
}

/** English meaning section for word detail views; the Vietnamese UI keeps its existing layout. */
export function StudyEnglishMeaning({ meaning }: { meaning?: MeaningEn }) {
  const locale = useLocale();
  const t = useT("dictionary");
  if (locale !== "en") return null;
  return <EnglishMeaningSection meaning={meaning} locale="en" variant="app" labels={{ label: t("englishMeaningLabel"), machineTranslated: t("machineTranslated"), unavailable: t("englishMeaningUnavailable") }} />;
}

/** VSL accuracy note for English readers of word lists and details. */
export function StudyVslNote() {
  const locale = useLocale();
  return locale === "en" ? <VslDisclaimer locale="en" variant="app" /> : null;
}
