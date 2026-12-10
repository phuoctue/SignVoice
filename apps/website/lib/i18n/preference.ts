import { LOCALE_KEY, type Locale } from "./types.ts";

export const PENDING_LOCALE_KEY = "signvoice:pending-locale";

export function storageEventLocale(value: unknown, store: Pick<Storage, "getItem">): Locale | null {
  if (value !== "vi" && value !== "en") return null;
  try { return store.getItem(LOCALE_KEY) === value ? value : null; }
  catch { return null; }
}

export function pendingLocale(store: Pick<Storage, "getItem" | "removeItem">, id: string): Locale | null {
  try {
    const pending = JSON.parse(store.getItem(PENDING_LOCALE_KEY) ?? "null");
    if (pending?.id === id && (pending.locale === "vi" || pending.locale === "en")) return pending.locale;
    store.removeItem(PENDING_LOCALE_KEY);
  } catch { /* Storage can be disabled. */ }
  return null;
}

export function persistLocale(locale: Locale, doc: Pick<Document, "cookie">, store?: Pick<Storage, "setItem">, secure = false) {
  try {
    doc.cookie = `${LOCALE_KEY}=${locale}; Path=/; SameSite=Lax; Max-Age=31536000${secure ? "; Secure" : ""}`;
    if (!doc.cookie.split(";").some(part => part.trim() === `${LOCALE_KEY}=${locale}`)) return false;
  } catch { return false; }
  try { store?.setItem(LOCALE_KEY, locale); } catch { /* Cookie remains the remembered preference. */ }
  return true;
}

/** Each binding belongs to one verified session. Dispose it before binding another account. */
export function createAccountLocaleSync(
  read: () => Promise<unknown>, save: (locale: Locale) => Promise<unknown>,
  adopt: (locale: Locale) => void, isCurrent: () => boolean,
) {
  let revision = 0;
  let disposed = false;
  let tail = Promise.resolve();
  const current = () => !disposed && isCurrent();
  return {
    async load() {
      const before = revision;
      try {
        const data = await read();
        const language = data && typeof data === "object" && "language" in data ? data.language : undefined;
        if (current() && revision === before && (language === "vi" || language === "en")) adopt(language);
      } catch { /* Offline account settings leave the device preference intact. */ }
    },
    choose(locale: Locale) {
      revision++;
      const pending = tail.then(async () => {
        if (!current()) return false;
        try { await save(locale); return current(); } catch { return false; }
      });
      tail = pending.then(() => {});
      return pending;
    },
    dispose() { disposed = true; },
  };
}
