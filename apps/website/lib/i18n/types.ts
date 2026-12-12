import type app from "../../messages/vi/app.ts";
import type teacher from "../../messages/vi/teacher.ts";
import type classroom from "../../messages/vi/classroom.ts";
import type communication from "../../messages/vi/communication.ts";
import type conversation from "../../messages/vi/conversation.ts";
import type home from "../../messages/vi/home.ts";
import type rewards from "../../messages/vi/rewards.ts";
import type admin from "../../messages/vi/admin.ts";
import type errors from "../../messages/vi/errors.ts";
import type auth from "../../messages/vi/auth.ts";
import type landing from "../../messages/vi/landing.ts";
import type shell from "../../messages/vi/shell.ts";
import type dictionary from "../../messages/vi/dictionary.ts";
import type learningReview from "../../messages/vi/learningReview.ts";
import type learningStudy from "../../messages/vi/learningStudy.ts";
import type appDictionary from "../../messages/vi/appDictionary.ts";

export type Locale = "vi" | "en";
export const LOCALE_KEY = "signvoice-locale";
export const LOCALE_CHANGE_EVENT = "signvoice:locale-change";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: { classroom: typeof classroom; teacher: typeof teacher; communication: typeof communication; conversation: typeof conversation; home: typeof home; rewards: typeof rewards; app: typeof app; admin: typeof admin; errors: typeof errors; shell: typeof shell; landing: typeof landing; auth: typeof auth; dictionary: typeof dictionary; learningReview: typeof learningReview; learningStudy: typeof learningStudy; appDictionary: typeof appDictionary };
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

/** VI stays unprefixed; every English page uses /en. */
export function localePath(href: string, locale: Locale): string {
  const url = new URL(href, "https://signvoice.invalid");
  if (!href.startsWith("/") || href.startsWith("//") || url.origin !== "https://signvoice.invalid" ||
      /[\\\s]|%(?:2f|5c)/i.test(href.split(/[?#]/)[0]) || url.pathname !== href.split(/[?#]/)[0]) {
    throw new Error("Invalid locale path");
  }
  const path = unprefixedPath(url.pathname);
  return (locale === "en" ? `/en${path === "/" ? "" : path}` : path) + url.search + url.hash;
}
