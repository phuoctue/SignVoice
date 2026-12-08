"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, startTransition, useContext, useEffect, useState } from "react";
import { purgeAppHistory } from "../lib/app-history";
import { earlyReads } from "../lib/app-reads";
import { createAppSession } from "../lib/app-session";
import { type AuthNotice, authUrl, safeReturn } from "../lib/auth-rules";
import { clearSessionHint, isMemberHint, publishSession, readSessionHints, rememberMember } from "../lib/auth-session";
import { readCommunicateDraft, writeCommunicateDraft } from "../lib/communicate-draft";
import { clearDisplayPrefs } from "../lib/display-prefs";
import { clearLearningCache } from "../lib/learning-today";
import { guestDeniedEvent } from "../lib/guest";
import { SessionPreview } from "./app-session-preview";
import { AppShell, desktopQuery } from "./app-shell";
import { FirstRunGate } from "./first-run-gate";

// Guest code loads only for guest sessions; children wait for it, so the gate cannot be skipped.
const GuestArea = dynamic(() => import("./guest-area").then((module) => module.GuestArea), { ssr: false });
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
  logout: (destination?: "/" | "/dang-nhap" | "/dang-nhap?reason=account-deleted") => Promise<void>;
  /** Drops a session the server already ended and leaves no protected history entry. */
  end: (destination: string) => void;
  /** Reloads the app as the guest who replaced this one. */
  switchUser: (user: unknown) => void;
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
  | { status: "ready"; account: AppAccount; logout: () => Promise<void> };

export function AppSessionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [view, setView] = useState<View>({ status: "loading" });

  useEffect(() => {
    let hints: ReturnType<typeof readSessionHints> | undefined;
    let active = true;
    let leaving = false;
    let notice: AuthNotice = "expired";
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
    }, undefined, () => window.dispatchEvent(new Event(guestDeniedEvent)));

    function end(destination: string) {
      if (!active || leaving) return;
      leaving = true;
      hide();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      clearHints();
      purgeAppHistory(destination);
    }

    function switchUser(user: unknown) {
      if (!active || leaving) return;
      leaving = true;
      hide();
      writeCommunicateDraft(null, "");
      clearDisplayPrefs();
      clearLearningCache();
      // Another tab may have signed in meanwhile; never overwrite its identity.
      if (!sessionChanged()) publishSession(window.localStorage, user);
      purgeAppHistory("/app");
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
      await session.logout();
      purgeAppHistory(destination);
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
      purgeAppHistory("/");
      return true;
    }

    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restorePage);
    window.addEventListener("storage", checkHints);

    async function restore() {
      if (!active) return;
      let early: ReturnType<typeof earlyReads>;
      try {
        hints = readSessionHints(window.localStorage);
        // Guests never send account reads, so an id of unknown type starts nothing early.
        early = isMemberHint(window.localStorage)
          ? earlyReads(window.location.pathname, window.matchMedia(desktopQuery).matches) : [];
      } catch {
        setView({ status: "unavailable" });
        return;
      }
      const result = await session.restore(hints.role !== null, early);
      if (!active || leaving || checkHints()) return;
      if (result.status === "ready") {
        const { id, email, isGuest, sessionCutoffAt } = result;
        if (hints.id !== JSON.stringify(id)) clearLearningCache();
        if (isGuest) notice = "guest-expired";
        else if (id) {
          try {
            rememberMember(window.localStorage, id);
          } catch { /* The hint only speeds up the next visit. */ }
        }
        readCommunicateDraft(id);
        // A transition renders the shell in short slices; cover() is urgent and still replaces it at once.
        startTransition(() => setView({ status: "ready", logout, account: {
          id, displayName: isGuest ? "Khách" : result.displayName, email, isGuest, sessionCutoffAt, permissions: result.permissions,
          request: session.request, requestBlob: session.requestBlob, requestText: session.requestText, logout, end, switchUser, expireWith,
        } }));
        void session.restoreDisplayPrefs(isGuest, () => active && !leaving && !sessionChanged());
      } else if (result.status === "unavailable") {
        setView({ status: "unavailable" });
      } else if (result.status !== "expired") {
        writeCommunicateDraft(null, "");
        clearDisplayPrefs();
        clearLearningCache();
        window.location.replace(authUrl("login", currentReturnPath()));
      }
    }
    queueMicrotask(() => { void restore(); });

    return () => {
      active = false;
      session.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restorePage);
      window.removeEventListener("storage", checkHints);
    };
  }, []);

  if (view.status === "ready") {
    return <AccountContext.Provider value={view.account}>
      {view.account.isGuest ? <GuestArea>{children}</GuestArea> : <AppShell onLogout={view.logout}>{children}<FirstRunGate /><RewardCelebrationHost /></AppShell>}
    </AccountContext.Provider>;
  }
  if (view.status === "unavailable") {
    return <main data-testid="app-session-error">
      <p role="status">Không thể xác minh phiên đăng nhập. Vui lòng thử lại.</p>
      <button type="button" onClick={() => window.location.reload()}>Thử lại</button>
    </main>;
  }
  return <SessionPreview path={pathname} />;
}
