"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { purgeAppHistory } from "../lib/app-history";
import { appRoutes, appTitle, screenHref } from "../lib/app-routes";
import { createAppSession } from "../lib/app-session";
import { authUrl, legacyDestination, safeReturn } from "../lib/auth-rules";
import { clearSessionHint, readSessionHints } from "../lib/auth-session";
import { readCommunicateDraft, writeCommunicateDraft } from "../lib/communicate-draft";
import { AppShell } from "./app-shell";

type AppAccount = {
  id: string | null;
  displayName: string;
  email: string;
  isGuest: boolean;
  request: ReturnType<typeof createAppSession>["request"];
  logout: (destination?: "/" | "/dang-nhap") => Promise<void>;
};
const AccountContext = createContext<AppAccount | null>(null);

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
    const path = window.location.pathname;
    const route = appRoutes.find((entry) => entry.next === path);
    if (route && !route.migrated) {
      window.location.replace(screenHref(route));
      return;
    }
    let hints: ReturnType<typeof readSessionHints> | undefined;
    let active = true;
    let leaving = false;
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
      clearHints();
      purgeAppHistory(authUrl("login", currentReturnPath(), true));
    });

    async function logout(destination: "/" | "/dang-nhap" = "/") {
      if (leaving) return;
      leaving = true;
      cover();
      writeCommunicateDraft(null, "");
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
      purgeAppHistory("/");
      return true;
    }

    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restorePage);
    window.addEventListener("storage", checkHints);

    async function restore() {
      if (!active) return;
      try {
        hints = readSessionHints(window.localStorage);
      } catch {
        setView({ status: "unavailable" });
        return;
      }
      const result = await session.restore(hints.role !== null);
      if (!active || leaving || checkHints()) return;
      if (result.status === "ready") {
        const { id, displayName, email, isGuest } = result;
        readCommunicateDraft(id);
        setView({ status: "ready", account: { id, displayName, email, isGuest, request: session.request, logout }, logout });
      } else if (result.status === "unavailable") {
        setView({ status: "unavailable" });
      } else if (result.status !== "expired") {
        writeCommunicateDraft(null, "");
        const returnTo = currentReturnPath();
        window.location.replace(result.status === "guest" ? legacyDestination(returnTo) : authUrl("login", returnTo));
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
      <AppShell onLogout={view.logout}>{children}</AppShell>
    </AccountContext.Provider>;
  }
  if (view.status === "unavailable") {
    return <main data-testid="app-session-error">
      <p role="status">Không thể xác minh phiên đăng nhập. Vui lòng thử lại.</p>
      <button type="button" onClick={() => window.location.reload()}>Thử lại</button>
    </main>;
  }
  return <div className="app-ui-scope app-session-preview">
    <header><h1>{appTitle(pathname, true)}</h1></header>
    <main aria-busy="true" data-testid="app-loading"><p role="status">Đang xác minh phiên đăng nhập…</p></main>
  </div>;
}
