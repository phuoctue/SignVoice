"use client";

import { NextIntlClientProvider, useLocale } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createAppSession } from "../app-session";
import { isMemberHint, readSessionHints, record } from "../auth-session";
import { createAccountLocaleSync, pendingLocale, PENDING_LOCALE_KEY, persistLocale, storageEventLocale } from "./preference";
import { LOCALE_CHANGE_EVENT, LOCALE_KEY, type Locale, localePath, unprefixedPath } from "./types";
import type shell from "../../messages/vi/shell";

export { useTranslations as useT } from "next-intl";

type AccountBinding = { id: string; read: () => Promise<unknown>; save: (locale: Locale) => Promise<unknown>; isCurrent: () => boolean };
type Preferences = {
  switchLocale: (locale: Locale) => Promise<void>;
  bindAccount: (binding: AccountBinding) => () => void;
  busy: boolean;
  error: "localeSaveFailed" | "localeSyncFailed" | null;
};
const LocalePreferences = createContext<Preferences | null>(null);

export function useLocalePreferences() {
  const value = useContext(LocalePreferences);
  if (!value) throw new Error("LocaleProvider is required");
  return { ...value, locale: useLocale() };
}

export function LocaleProvider({ locale, messages, children }: {
  locale: Locale; messages: { shell: typeof shell; app: typeof import("../../messages/vi/app").default; errors: typeof import("../../messages/vi/errors").default }; children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [error, setError] = useState<Preferences["error"]>(null);
  const sync = useRef<ReturnType<typeof createAccountLocaleSync> | null>(null);
  const accountId = useRef<string | null>(null);
  const switching = useRef(false);
  const explicit = useRef(0);
  const currentLocale = useRef(locale);
  currentLocale.current = locale;

  const remember = useCallback((value: Locale, mirror = true) => {
    let store: Storage | undefined;
    try { if (mirror) store = window.localStorage; } catch { /* Cookie works with storage blocked. */ }
    const saved = persistLocale(value, document, store, window.location.protocol === "https:");
    if (!saved) { setError("localeSaveFailed"); return false; }
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale: value } }));
    return true;
  }, []);

  const navigate = useCallback((value: Locale) => {
    const { pathname, search, hash } = window.location;
    const destination = localePath(pathname + search + hash, value);
    // A document navigation keeps RSC text, metadata and html lang in the same locale from first paint.
    if (destination !== pathname + search + hash) window.location.assign(destination);
    else router.refresh();
  }, [router]);

  const bindAccount = useCallback((binding: AccountBinding) => {
    sync.current?.dispose();
    const before = explicit.current;
    const account = createAccountLocaleSync(binding.read, binding.save, value => {
      if (explicit.current !== before || !remember(value)) return;
      if (value !== currentLocale.current) navigate(value);
    }, binding.isCurrent);
    sync.current = account;
    accountId.current = binding.id;
    let pending: Locale | null = null;
    try { pending = pendingLocale(window.sessionStorage, binding.id); } catch { /* Optional offline choice. */ }
    if (pending) {
      if (remember(pending) && pending !== currentLocale.current) navigate(pending);
      void account.choose(pending).then(saved => {
        if (!binding.isCurrent()) return;
        if (!saved) setError("localeSyncFailed");
        else try {
          if (pendingLocale(window.sessionStorage, binding.id) === pending) window.sessionStorage.removeItem(PENDING_LOCALE_KEY);
        } catch { /* Optional offline choice. */ }
      });
    } else void account.load();
    return () => {
      account.dispose();
      if (sync.current === account) { sync.current = null; accountId.current = null; }
    };
  }, [remember, navigate]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A cross-tab session change must dispose and restore this account binding.
  useEffect(() => {
    // AppSessionGuard supplies its existing session on /app; public pages restore only a member hint.
    setRestoring(false);
    if (unprefixedPath(path) === "/app" || unprefixedPath(path).startsWith("/app/")) return;
    let active = true;
    let unbind: (() => void) | undefined;
    let initial: ReturnType<typeof readSessionHints>;
    try {
      if (!isMemberHint(window.localStorage)) {
        try { window.sessionStorage.removeItem(PENDING_LOCALE_KEY); } catch { /* Optional account queue. */ }
        return;
      }
      initial = readSessionHints(window.localStorage);
    } catch { return; }
    setRestoring(true);
    const session = createAppSession(() => {});
    const isCurrent = () => {
      if (!active) return false;
      try {
        const now = readSessionHints(window.localStorage);
        return now.id === initial.id && now.role === initial.role;
      } catch { return false; }
    };
    void session.restore(true).then(result => {
      if (!isCurrent() || result.status !== "ready" || result.isGuest) return;
      unbind = bindAccount({
        id: result.id ?? "",
        read: () => session.request("/api/v1/users/settings", record),
        save: language => session.request("/api/v1/users/settings", record, { method: "PATCH", body: { language } }),
        isCurrent,
      });
    }).finally(() => { if (active) setRestoring(false); });
    return () => { active = false; unbind?.(); session.close(); };
  }, [path, bindAccount, sessionVersion]);

  useEffect(() => {
    // Migrate a storage-only choice once. A URL prefix always wins over the remembered device value.
    try {
      const stored = window.localStorage.getItem(LOCALE_KEY);
      if (!document.cookie.split(";").some(part => part.trim().startsWith(`${LOCALE_KEY}=`)) && (stored === "en" || stored === "vi")) {
        if (remember(stored) && window.location.pathname === "/" && stored !== locale) navigate(stored);
      }
      if (window.sessionStorage.getItem("signvoice:locale-sync-failed") === "1") {
        window.sessionStorage.removeItem("signvoice:locale-sync-failed");
        setError("localeSyncFailed");
      }
    } catch { /* SSR locale still works when storage is blocked. */ }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || ["flutter.user_id", "flutter.user_role", "signvoice.member"].includes(event.key)) {
        setSessionVersion(version => version + 1);
      }
      if (event.key === LOCALE_KEY) {
        let changed: Locale | null = null;
        try { changed = storageEventLocale(event.newValue, window.localStorage); } catch { /* Storage is blocked. */ }
        // Never echo an old cross-tab event back into the shared store.
        if (changed && remember(changed, false) && changed !== locale) navigate(changed);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [locale, navigate, remember]);

  async function switchLocale(value: Locale) {
    if (switching.current || busy || restoring) return;
    explicit.current++;
    if (!remember(value)) return;
    switching.current = true;
    setBusy(true);
    setError(null);
    const id = accountId.current;
    let queued = false;
    if (id) try {
      window.sessionStorage.setItem(PENDING_LOCALE_KEY, JSON.stringify({ id, locale: value }));
      queued = true;
    } catch { /* Current page can still save directly to the account. */ }
    let signedIn = false;
    try { signedIn = isMemberHint(window.localStorage); } catch { /* Cookie-only guest choice. */ }
    const saved = await (sync.current?.choose(value) ?? Promise.resolve(!signedIn));
    if (id && accountId.current !== id) { switching.current = false; setBusy(false); return; }
    if (saved && id) try { window.sessionStorage.removeItem(PENDING_LOCALE_KEY); } catch { /* Optional offline choice. */ }
    if (!saved) {
      setError("localeSyncFailed");
      try { window.sessionStorage.setItem("signvoice:locale-sync-failed", "1"); } catch { /* Current page still shows the error. */ }
    }
    if (saved || queued || !signedIn) navigate(value);
    switching.current = false;
    setBusy(false);
  }

  return <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Ho_Chi_Minh">
    <LocalePreferences.Provider value={{ switchLocale, bindAccount, busy: busy || restoring, error }}>
      {children}
      {error && <p role="status" className="locale-notice">{messages.shell[error]}</p>}
    </LocalePreferences.Provider>
  </NextIntlClientProvider>;
}
