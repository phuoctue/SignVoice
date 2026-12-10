import { createTranslator } from "use-intl/core";
import enMessages from "../../messages/en/learningReview.ts";
import viMessages from "../../messages/vi/learningReview.ts";
import type { Locale } from "./types.ts";

export type ReviewKey = keyof typeof viMessages;
type Values = Record<string, string | number>;
/** Translator plus locale for helpers that live outside React components. */
export type ReviewCopy = { locale: Locale; t: (key: ReviewKey, values?: Values) => string };

function build(locale: Locale): ReviewCopy {
  const translate = createTranslator({
    locale,
    messages: { learningReview: locale === "en" ? enMessages : viMessages },
    namespace: "learningReview",
  } as never) as unknown as ReviewCopy["t"];
  return { locale, t: translate };
}

export const viCopy = build("vi");
export const enCopy = build("en");
export const reviewCopyFor = (locale: Locale) => (locale === "en" ? enCopy : viCopy);

/** Server-written API text is Vietnamese only, so English screens must not show it. */
export function serverText(copy: ReviewCopy, text: string | undefined | null) {
  return copy.locale === "vi" && text ? text : undefined;
}
