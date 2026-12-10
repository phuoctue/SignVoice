import { type MeaningEn, vslDisclaimer } from "@signvoice/api-client/dictionary-meaning";
import type { Locale } from "./i18n/types.ts";

export { vslDisclaimer };

export function isMachineTranslatedMeaning(
  meaning?: Pick<MeaningEn, "status" | "source">,
): boolean {
  return Boolean(meaning && (meaning.status === "DRAFT" || meaning.source === "AI_DRAFT"));
}

export type DictionaryMeaningView =
  | { visible: false }
  | { visible: true; text: string; isMachineTranslated: boolean; secondary: boolean }
  | { visible: true; text: null; isMachineTranslated: false; secondary: false };

export function dictionaryMeaningView(
  meaning: MeaningEn | undefined,
  locale: Locale,
): DictionaryMeaningView {
  const text = meaning?.text.trim() ?? "";
  if (text) {
    return {
      visible: true,
      text,
      isMachineTranslated: isMachineTranslatedMeaning(meaning),
      secondary: locale === "vi",
    };
  }
  if (locale === "en") {
    return { visible: true, text: null, isMachineTranslated: false, secondary: false };
  }
  return { visible: false };
}

export function backTargetKey(path: string | null) {
  if (!path) return "backTargetLearning" as const;
  if (/^\/app\/tu-dien\/kham-pha(?:[?#]|$)/.test(path)) return "backTargetDictionary" as const;
  if (path === "/app/giao-tiep" || path.startsWith("/app/giao-tiep/")) {
    return "backTargetCommunicate" as const;
  }
  if (path === "/app/hoi-thoai" || path.startsWith("/app/hoi-thoai/")) {
    return "backTargetConversation" as const;
  }
  if (path === "/app/tu-dien/yeu-thich") return "backTargetFavorites" as const;
  if (
    path === "/app/tu-dien/bo-suu-tap" ||
    path.startsWith("/app/tu-dien/bo-suu-tap/")
  ) {
    return "backTargetCollections" as const;
  }
  return "backTargetLearning" as const;
}
