import { ApiError, createAppSession } from "./app-session.ts";
import { readSessionHints, record } from "./auth-session.ts";
import { THEME_RESET_EVENT } from "./display-prefs.ts";
import { persistAccountThemeSettings, type ThemeAccountSaver } from "./themes.ts";

type Session = ReturnType<typeof createAppSession>;

export function accountThemeSaver(accountId: string, request: Session["request"]): ThemeAccountSaver {
  return {
    accountId,
    isSignedIn: true,
    save: (prefs, patch) =>
      persistAccountThemeSettings(
        (body) => request("/api/v1/users/settings", record, { method: "PATCH", body, retryThemeFor: accountId }),
        prefs,
        patch,
        (err) => err instanceof ApiError && err.status === 400,
      ),
  };
}

export function isPublicThemePage(path: string) {
  return path === "/" || /^\/(tu-dien|bo-suu-tap|huong-dan-giao-vien)(?:\/|$)/.test(path);
}

export function watchPublicTheme(bind: (saver: ThemeAccountSaver) => () => void) {
  let session: Session | undefined;
  let unbind: (() => void) | undefined;
  function stop() {
    session?.close();
    session = undefined;
    unbind?.();
    unbind = undefined;
  }

  async function restore() {
    stop();
    let hints;
    try {
      hints = readSessionHints(window.localStorage);
    } catch { return; }
    if (hints.role === null) return;
    const current = createAppSession(stop);
    session = current;
    const result = await current.restore(true);
    if (session !== current || result.status !== "ready" || result.isGuest || !result.id) return;
    if (hints.id !== null && hints.id !== JSON.stringify(result.id)) return;
    unbind = bind(accountThemeSaver(result.id, current.request));
    await current.restoreDisplayPrefs(false, () => session === current);
  }

  function changed(event: StorageEvent) {
    if (event.key === null || event.key === "flutter.user_id" || event.key === "flutter.user_role") void restore();
  }
  function resume(event: PageTransitionEvent) {
    if (event.persisted) void restore();
  }
  window.addEventListener("storage", changed);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", resume);
  window.addEventListener(THEME_RESET_EVENT, stop);
  void restore();
  return () => {
    stop();
    window.removeEventListener("storage", changed);
    window.removeEventListener("pagehide", stop);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener(THEME_RESET_EVENT, stop);
  };
}
