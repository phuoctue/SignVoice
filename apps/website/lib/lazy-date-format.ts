import type { Locale } from "./i18n/types.ts";

/** The first formatter loads locale data for tens of milliseconds, so modules create theirs on first use. */
export function lazyDateFormat(options: Intl.DateTimeFormatOptions) {
  const formats: Partial<Record<Locale, Intl.DateTimeFormat>> = {};
  return (locale: Locale = "vi") => (formats[locale] ??= new Intl.DateTimeFormat(locale === "en" ? "en-US" : "vi-VN", options));
}
