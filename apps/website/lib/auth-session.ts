import { clearLearningCache, reconcileLearningSnapshotOwner } from "./learning-today.ts";

type BrowserPreferences = Pick<Storage, "getItem" | "setItem" | "removeItem"> & Partial<Pick<Storage, 'length' | 'key'>>;
const userIdKey = "flutter.user_id";
const userRoleKey = "flutter.user_role";
// Same value as userIdKey once the server has said that this id is not a guest.
const memberKey = "signvoice.member";
const guestLoginKey = "signvoice.guest-login";

export function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export function hasSessionHint(store: BrowserPreferences) {
  return store.getItem(userRoleKey) !== null;
}

export function readSessionHints(store: BrowserPreferences) {
  return { role: store.getItem(userRoleKey), id: store.getItem(userIdKey) };
}

/** Keeps tab-local learning data private even while this tab is on a public page. */
export function watchLearningSession() {
  let previous: ReturnType<typeof readSessionHints> | undefined;
  const reconcile = (changed = false) => {
    try {
      const current = readSessionHints(window.localStorage);
      if (changed || !current.id || !current.role ||
          previous && (current.id !== previous.id || current.role !== previous.role)) clearLearningCache();
      if (!previous) {
        const id: unknown = current.id === null ? null : JSON.parse(current.id);
        if (typeof id === "string" && /^[a-f0-9]{24}$/.test(id) && current.role) reconcileLearningSnapshotOwner(id);
        else clearLearningCache();
      }
      previous = current;
    } catch { clearLearningCache(); }
  };
  const storage = (event: StorageEvent) => {
    if ((event.storageArea === null || event.storageArea === window.localStorage) &&
        (event.key === null || event.key === userIdKey || event.key === userRoleKey)) reconcile(true);
  };
  const focus = () => reconcile();
  const visible = () => { if (window.document.visibilityState === "visible") reconcile(); };
  reconcile();
  window.addEventListener("storage", storage);
  window.addEventListener("focus", focus);
  window.document.addEventListener("visibilitychange", visible);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("focus", focus);
    window.document.removeEventListener("visibilitychange", visible);
  };
}

export function clearSessionHint(store: BrowserPreferences) {
  clearLearningCache();
  try {
    const owner: unknown = JSON.parse(store.getItem(userIdKey) ?? 'null');
    if (typeof owner === 'string' && store.key) {
      const prefix = `signvoice.study.position.v1:${owner}:`;
      for (let i = (store.length ?? 0) - 1; i >= 0; i--) {
        const key = store.key(i);
        if (!key?.startsWith(prefix)) continue;
        const position = record(JSON.parse(store.getItem(key) ?? 'null'));
        if (position?.pending) store.setItem(key, JSON.stringify({...position, pending: false}));
      }
    }
  } catch { /* Discard queued writes even if local storage is unavailable. */ }
  store.removeItem(userRoleKey);
  store.removeItem(userIdKey);
  store.removeItem(memberKey);
}

/** Only decides which reads may start early; the API still authorizes each one. */
export function isMemberHint(store: BrowserPreferences) {
  const id = store.getItem(userIdKey);
  return id !== null && id === store.getItem(memberKey);
}

export function rememberMember(store: BrowserPreferences, id: string) {
  const value = JSON.stringify(id);
  if (store.getItem(userIdKey) === value) store.setItem(memberKey, value);
}

export function publishSession(store: BrowserPreferences, value: unknown) {
  try {
    const previousId = store.getItem(userIdKey);
    clearSessionHint(store);
    const user = record(value);
    const id = user?.id;
    const role = typeof user?.role === "string" ? user.role.toUpperCase() : "";
    if (typeof id !== "string" || id.length !== 24 || !/^[a-f0-9]+$/.test(id) ||
        !["USER", "STAFF", "ADMIN"].includes(role)) return false;
    const serializedId = JSON.stringify(id);
    if (previousId !== serializedId) {
      store.removeItem("signvoice-font-size");
      store.removeItem("signvoice-contrast");
    }
    store.setItem(userIdKey, serializedId);
    if (user?.isGuest === false) rememberMember(store, id);
    // Flutter uses the role hint as the signal to refresh, so publish it last.
    store.setItem(userRoleKey, JSON.stringify(role));
    return true;
  } catch {
    try { clearSessionHint(store); } catch { /* Browser storage is unavailable. */ }
    return false;
  }
}

/** Lets this tab open the login form over the current guest session; ignored once another account signs in. */
export function allowGuestLogin(store: BrowserPreferences, tab: BrowserPreferences) {
  const id = store.getItem(userIdKey);
  if (id !== null) tab.setItem(guestLoginKey, id);
}

export function guestLoginAllowed(store: BrowserPreferences, tab: BrowserPreferences) {
  const id = store.getItem(userIdKey);
  return id !== null && id === tab.getItem(guestLoginKey);
}

export function clearGuestLogin(tab: BrowserPreferences) {
  tab.removeItem(guestLoginKey);
}
