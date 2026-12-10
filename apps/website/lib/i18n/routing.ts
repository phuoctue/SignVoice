import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["vi", "en"],
  defaultLocale: "vi",
  localePrefix: "as-needed",
  // Only an explicit choice at / may redirect; never negotiate from Accept-Language.
  localeDetection: false,
  localeCookie: false,
  alternateLinks: false,
});
