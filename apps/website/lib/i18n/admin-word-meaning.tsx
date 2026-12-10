"use client";

import type { MeaningEn } from "@signvoice/api-client/dictionary-meaning";
import { dictionaryMeaningView } from "../dictionary-meaning";
import { EnglishMeaningSection } from "../../components/ui/dictionary-meaning";
import { useAdminCopy } from "./admin-client";

/** Admin routes use their own catalog, without loading the learner dictionary namespace. */
export function AdminWordMeaning({ meaning, definition }: { meaning?: MeaningEn; definition?: string }) {
  const { locale, t } = useAdminCopy();
  const view = dictionaryMeaningView(meaning, "en");
  if (locale === "en" && view.visible && view.text) {
    return <span lang="en">{view.text}{view.isMachineTranslated && ` · ${t("machineTranslated")}`}</span>;
  }
  return definition ? <span lang={locale === "en" ? "vi" : undefined}>{definition}</span> : null;
}

export function AdminEnglishMeaning({ meaning }: { meaning?: MeaningEn }) {
  const { locale, t } = useAdminCopy();
  if (locale !== "en") return null;
  return <EnglishMeaningSection meaning={meaning} locale="en" variant="app" labels={{ label: t("englishMeaning"), machineTranslated: t("machineTranslated"), unavailable: t("englishMeaningUnavailable") }} />;
}
