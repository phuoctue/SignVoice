import type { Locale } from "./types.ts";

const languageTag = { vi: "vi-VN", en: "en-US" };

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(languageTag[locale], options).format(value);
}

export function formatDate(locale: Locale, value: Date | number, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(languageTag[locale], options).format(value);
}
