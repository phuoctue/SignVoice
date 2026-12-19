"use client";
import { useLocale } from "next-intl";
import { localePath, unprefixedPath } from "../lib/i18n/types";
import { useT } from "../lib/i18n/client";


import dynamic from "next/dynamic";
import { usePathname } from "../lib/i18n/app-navigation";
import { createContext, type ReactNode, startTransition, useContext, useEffect, useState } from "react";
import { purgeAppHistory } from "../lib/app-history";
import { earlyReads } from "../lib/app-reads";
import { createAppSession } from "../lib/app-session";
import { type AuthNotice, authUrl, safeReturn } from "../lib/auth-rules";
import { clearSessionHint, isMemberHint, readSessionHints, rememberDisplayName, rememberMember } from "../lib/auth-session";
import { readCommunicateDraft, writeCommunicateDraft } from "../lib/communicate-draft";
import { clearDisplayPrefs } from "../lib/display-prefs";
import { clearLearningCache } from "../lib/learning-today";
import { SessionPreview } from "./app-session-preview";
import { AppShell, desktopQuery } from "./app-shell";
import { FirstRunGate } from "./first-run-gate";
import {AccountDeletionBanner} from './account-deletion-banner';
import { AccountLocaleSync } from "./account-locale-sync";
import { AccountThemeSync } from "./account-theme-sync";
import {AccountRealtime} from './account-realtime';
import { ShieldAlert } from 'lucide-react';
import { Button } from './ui-app/button';

const RewardCelebrationHost = dynamic(
  () => import("../app/(app)/app/ho-so/celebration-dialog").then((module) => module.RewardCelebrationHost),
  { ssr: false },
);

type AppAccount = {
  id: string | null;
  displayName: string;
  email: string;
  isGuest: boolean;
  permissions: readonly string[];
  sessionCutoffAt: string | null;
  request: ReturnType<typeof createAppSession>["request"];
  requestBlob: ReturnType<typeof createAppSession>["requestBlob"];
  requestText: ReturnType<typeof createAppSession>["requestText"];
  openRealtime?: ReturnType<typeof createAppSession>["openRealtime"];
  refreshPermissions?: () => Promise<void>;
  logout: (destination?: "/" | "/dang-nhap" | "/dang-nhap?reason=account-deleted") => Promise<void>;
  /** Drops a session the server already ended and leaves no protected history entry. */
  end: (destination: string) => void;
  /** Chooses the login notice used if the next request finds the session gone. */
  expireWith: (reason: AuthNotice) => void;
};
export const AccountContext = createContext<AppAccount | null>(null);

function currentReturnPath() {
  const { pathname, search } = window.location;
  return safeReturn(pathname + search) ?? pathname;
}

export function useAppAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("App account requires a verified session");
  return account;
}

type View =
  | { status: "loading" | "unavailable" }
  | { status: "logout-unconfirmed"; retry: () => Promise<void> }
  | { status: "ready"; restorePrefs: () => void; account: AppAccount; logout: () => Promise<void> };

export function AppSessionGuard({ children }: { children: ReactNode }) {
  const t = useT("app");
  const locale = useLocale();
  const pathname = usePathname();
  const [view, setView] = useState<View>({ status: "loading" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let hints: ReturnType<typeof readSessionHints> | undefined;
    let active = true;
    let leaving = false;
    let notice: AuthNotice = "expired";
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const cover = () => {
      document.documentElement.style.display = "none";
      setView({ status: "loading" });
    };

    function sessionChanged() {
      const current = readSessionHints(window.localStorage);
      return current.role !== hints?.role || current.id !== hints?.id;
    }

    function clearHints() {
      try {
        if (!sessionChanged()) clearSessionHint(window.localStorage);
      } catch { /* The view remains concealed if storage is unavailable. */ }
    }

    const session = createAppSession(() => {
      if (!active || leaving) return;
      leaving = true;
      cover();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      clearHints();
      purgeAppHistory(authUrl("login", currentReturnPath(), notice));
    });

    function end(destination: string) {
      if (!active || leaving) return;
      leaving = true;
      hide();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      clearHints();
      purgeAppHistory(localePath(destination, locale));
    }

    function expireWith(reason: AuthNotice) {
      notice = reason;
    }

    async function logout(destination: "/" | "/dang-nhap" | "/dang-nhap?reason=account-deleted" = "/") {
      if (leaving) return;
      leaving = true;
      cover();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      clearHints();
      async function confirmLogout() {
        setView({ status: "loading" });
        const confirmed = await session.logout();
        if (!active) return;
        if (confirmed) purgeAppHistory(localePath(destination, locale));
        else {
          document.documentElement.style.display = "";
          setView({ status: "logout-unconfirmed", retry: confirmLogout });
        }
      }
      await confirmLogout();
    }

    function hide() {
      cover();
      session.close();
    }

    function restorePage(event: PageTransitionEvent) {
      if (event.persisted) {
        hide();
        window.location.reload();
      }
    }

    function checkHints() {
      if (!hints?.role || leaving) return false;
      try {
        if (!sessionChanged()) return false;
      } catch { /* Fail closed if preferences are no longer accessible. */ }
      leaving = true;
      hide();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      purgeAppHistory(localePath("/", locale));
      return true;
    }

    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restorePage);
    window.addEventListener("storage", checkHints);

    async function restore(attempt = 0) {
      if (!active) return;
      let early: ReturnType<typeof earlyReads>;
      try {
        hints = readSessionHints(window.localStorage);
        // Guests never send account reads, so an id of unknown type starts nothing early.
        early = isMemberHint(window.localStorage)
          ? earlyReads(unprefixedPath(window.location.pathname), window.matchMedia(desktopQuery).matches) : [];
      } catch {
        setView({ status: "unavailable" });
        return;
      }
      const result = await session.restore(hints.role !== null, early);
      if (!active || leaving || checkHints()) return;
      if (result.status === "ready") {
        const { id, email, isGuest, sessionCutoffAt } = result;
        if (hints.id !== JSON.stringify(id)) clearLearningCache();
        if (id) {
          try {
            rememberMember(window.localStorage, id);
            if (!isGuest && result.displayName) {
              rememberDisplayName(window.localStorage, id, result.displayName);
            }
          } catch { /* The hint only speeds up the next visit. */ }
        }
        readCommunicateDraft(id);
        // A transition renders the shell in short slices; cover() is urgent and still replaces it at once.
        startTransition(() => setView({ status: "ready", logout,
          restorePrefs: () => void session.restoreDisplayPrefs(isGuest, () => active && !leaving && !sessionChanged()),
          account: {
          id, displayName: result.displayName, email, isGuest, sessionCutoffAt, permissions: result.permissions,
          request: session.request, requestBlob: session.requestBlob, requestText: session.requestText, openRealtime: session.openRealtime,
          refreshPermissions: async () => {
            const permissions = await session.request('/api/v1/auth/me', value => {
              const row = value as {permissions?: unknown};
              return Array.isArray(row?.permissions) && row.permissions.every(item => typeof item === 'string') ? row.permissions as string[] : undefined;
            });
            if (active && !leaving) setView(view => view.status === 'ready' &&
              (view.account.permissions.length !== permissions.length || permissions.some(permission => !view.account.permissions.includes(permission)))
              ? {...view, account: {...view.account, permissions}} : view);
          }, logout, end, expireWith,
        } }));
      } else if (result.status === "unavailable") {
        setView({ status: "unavailable" });
        if (attempt === 0) retryTimer = setTimeout(() => {
          if (!active || leaving) return;
          setView({ status: "loading" });
          void restore(1);
        }, 1000);
      } else if (result.status !== "expired") {
        writeCommunicateDraft(null, "");
        clearDisplayPrefs();
        clearLearningCache();
        window.location.replace(authUrl("login", currentReturnPath()));
      }
    }
    queueMicrotask(() => { void restore(retry > 0 ? 1 : 0); });

    return () => {
      active = false;
      clearTimeout(retryTimer);
      session.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restorePage);
      window.removeEventListener("storage", checkHints);
    };
  }, [locale, retry]);

  if (view.status === "ready") {
    return <AccountContext.Provider value={view.account}>
      <AccountRealtime>
      <AccountLocaleSync />
      <AccountThemeSync restorePrefs={view.restorePrefs} />
      <AppShell onLogout={view.logout}><AccountDeletionBanner /><FirstRunGate />{children}<RewardCelebrationHost /></AppShell>
      </AccountRealtime>
    </AccountContext.Provider>;
  }
  if (view.status === "unavailable" || view.status === "logout-unconfirmed") {
    return <main className="app-ui-scope app-session-error" data-testid="app-session-error">
      <section aria-labelledby="session-error-title">
        <ShieldAlert size={36} aria-hidden="true" />
        <h1 id="session-error-title">{t(view.status === "logout-unconfirmed" ? "serverLogoutUnconfirmed" : "sessionVerificationUnavailable")}</h1>
        <p role="status">{t(view.status === "logout-unconfirmed" ? "localSessionClearedRetryLogout" : "unableToVerifyYourSessionPleaseTry")}</p>
        <Button type="button" onClick={() => { if (view.status === "logout-unconfirmed") void view.retry(); else { setView({ status: "loading" }); setRetry(value => value + 1); } }}>{t("tryAgain")}</Button>
      </section>
    </main>;
  }
  return <SessionPreview path={pathname} />;
}
