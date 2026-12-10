import type auth from "../../messages/vi/auth.ts";
import type landing from "../../messages/vi/landing.ts";
import type shell from "../../messages/vi/shell.ts";
import type dictionary from "../../messages/vi/dictionary.ts";

export type Locale = "vi" | "en";
export const LOCALE_KEY = "signvoice-locale";
export const LOCALE_CHANGE_EVENT = "signvoice:locale-change";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: { shell: typeof shell; landing: typeof landing; auth: typeof auth; dictionary: typeof dictionary };
  }
}

export function parseLocale(value: unknown): Locale {
  return value === "en" ? "en" : "vi";
}

export function pathLocale(path: string): Locale {
  return path === "/en" || path.startsWith("/en/") ? "en" : "vi";
}

export function unprefixedPath(path: string) {
  return pathLocale(path) === "en" ? path.slice(3) || "/" : path;
}

/** Public routes keep their existing spelling; /app is translated in P2. */
export function localePath(href: string, locale: Locale): string {
  const url = new URL(href, "https://signvoice.invalid");
  if (!href.startsWith("/") || href.startsWith("//") || url.origin !== "https://signvoice.invalid" ||
      /[\\\s]|%(?:2f|5c)/i.test(href.split(/[?#]/)[0]) || url.pathname !== href.split(/[?#]/)[0]) {
    throw new Error("Invalid locale path");
  }
  const path = unprefixedPath(url.pathname);
  if (path === "/app" || path.startsWith("/app/")) {
    if (path !== url.pathname) throw new Error("English app routes are not available yet");
    return href;
  }
  return (locale === "en" ? `/en${path === "/" ? "" : path}` : path) + url.search + url.hash;
}
