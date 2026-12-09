import { clearLearningCache, reconcileLearningSnapshotOwner } from "./learning-today.ts";

type BrowserPreferences = Pick<Storage, "getItem" | "setItem" | "removeItem"> & Partial<Pick<Storage, 'length' | 'key'>>;
const userIdKey = "flutter.user_id";
const userRoleKey = "flutter.user_role";
// Same value as userIdKey once the server has said that this id is not a guest.
const memberKey = "signvoice.member";
const deviceKeyName = "flutter.signvoice_guest_trial_device";
const pendingKey = "flutter.signvoice_guest_grant_pending";
const observedKey = "flutter.signvoice_guest_grant_next";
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

function readPreference(store: BrowserPreferences, key: string): unknown {
  const value = store.getItem(key);
  return value === null ? null : JSON.parse(value);
}

function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function guestDevice(store: BrowserPreferences) {
  const saved = readPreference(store, deviceKeyName);
  const deviceKey = typeof saved === "string" && saved.length === 64 && /^[a-f0-9]+$/.test(saved) ? saved : randomKey();
  if (deviceKey !== saved) store.setItem(deviceKeyName, JSON.stringify(deviceKey));
  return deviceKey;
}

function pendingOperation(store: BrowserPreferences) {
  const saved = readPreference(store, pendingKey);
  return typeof saved === "string" ? record(JSON.parse(saved)) : undefined;
}

function savedGrant({ requestKey, expectedLastGrantAt }: Record<string, unknown>) {
  if (typeof requestKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(requestKey) ||
      !(expectedLastGrantAt === null || typeof expectedLastGrantAt === "string" && Number.isFinite(Date.parse(expectedLastGrantAt)))) {
    throw new Error("Invalid pending guest operation");
  }
  return { requestKey, expectedLastGrantAt };
}

function newGrant(store: BrowserPreferences) {
  const observed = readPreference(store, observedKey);
  const next = typeof observed === "string" ? Date.parse(observed) : NaN;
  return {
    requestKey: randomKey(),
    expectedLastGrantAt: Number.isFinite(next) ? new Date(next - 86_400_000).toISOString() : null,
  };
}

export function guestOperation(store: BrowserPreferences, separate = false) {
  const deviceKey = guestDevice(store);
  const pending = pendingOperation(store);
  if (pending && !separate) {
    // A replacement belongs to the guest session that confirmed it; only separate consent may abandon it.
    if (pending.confirmDiscard === true || pending.ownerId != null) throw new Error("Guest replacement needs its own session");
    return { deviceKey, ...savedGrant(pending) };
  }
  const operation = newGrant(store);
  store.setItem(pendingKey, JSON.stringify(JSON.stringify(operation)));
  return { deviceKey, ...operation };
}

/** Same record as Flutter's GuestGrantOperation, so a retry in either app reuses one request key. */
export function guestReplacement(store: BrowserPreferences, ownerId: string, dataVersion: number) {
  const deviceKey = guestDevice(store);
  const pending = pendingOperation(store);
  if (pending) {
    const { confirmDiscard, expectedDataVersion } = pending;
    if (pending.ownerId !== ownerId || confirmDiscard !== true || typeof expectedDataVersion !== "number") {
      throw new Error("Another guest operation is pending");
    }
    return { deviceKey, ...savedGrant(pending), confirmDiscard, expectedDataVersion };
  }
  const operation = { ...newGrant(store), confirmDiscard: true, expectedDataVersion: dataVersion };
  store.setItem(pendingKey, JSON.stringify(JSON.stringify({ ...operation, ownerId })));
  return { deviceKey, ...operation };
}

export function observeGuestGrant(store: BrowserPreferences, next: string | null) {
  if (next === null) store.removeItem(observedKey);
  else if (Number.isFinite(Date.parse(next))) store.setItem(observedKey, JSON.stringify(next));
}

export function finishGuestOperation(store: BrowserPreferences, requestKey: string, next?: unknown) {
  if (pendingOperation(store)?.requestKey !== requestKey) return;
  if (next === null || typeof next === "string") observeGuestGrant(store, next);
  store.removeItem(pendingKey);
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
