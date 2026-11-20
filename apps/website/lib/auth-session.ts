type BrowserPreferences = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const userIdKey = "flutter.user_id";
const userRoleKey = "flutter.user_role";
const deviceKeyName = "flutter.signvoice_guest_trial_device";
const pendingKey = "flutter.signvoice_guest_grant_pending";
const observedKey = "flutter.signvoice_guest_grant_next";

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

export function clearSessionHint(store: BrowserPreferences) {
  store.removeItem(userRoleKey);
  store.removeItem(userIdKey);
}

export function publishSession(store: BrowserPreferences, value: unknown) {
  try {
    clearSessionHint(store);
    const user = record(value);
    const id = user?.id;
    const role = typeof user?.role === "string" ? user.role.toUpperCase() : "";
    if (typeof id !== "string" || id.length !== 24 || !/^[a-f0-9]+$/.test(id) ||
        !["USER", "STAFF", "ADMIN"].includes(role)) return false;
    store.setItem(userIdKey, JSON.stringify(id));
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

export function guestOperation(store: BrowserPreferences, separate = false) {
  const saved = readPreference(store, deviceKeyName);
  const deviceKey = typeof saved === "string" && saved.length === 64 && /^[a-f0-9]+$/.test(saved) ? saved : randomKey();
  if (deviceKey !== saved) store.setItem(deviceKeyName, JSON.stringify(deviceKey));

  const savedOperation = readPreference(store, pendingKey);
  const pending = typeof savedOperation === "string" ? record(JSON.parse(savedOperation)) : undefined;
  if (pending?.confirmDiscard === true || pending?.ownerId != null) {
    throw new Error("Guest replacement belongs to Flutter");
  }
  if (pending && !separate) {
    const { requestKey, expectedLastGrantAt } = pending;
    if (typeof requestKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(requestKey) ||
        !(expectedLastGrantAt === null || typeof expectedLastGrantAt === "string" && Number.isFinite(Date.parse(expectedLastGrantAt)))) {
      throw new Error("Invalid pending guest operation");
    }
    return { deviceKey, requestKey, expectedLastGrantAt };
  }

  const observed = readPreference(store, observedKey);
  const next = typeof observed === "string" ? Date.parse(observed) : NaN;
  const operation = {
    requestKey: randomKey(),
    expectedLastGrantAt: Number.isFinite(next) ? new Date(next - 86_400_000).toISOString() : null,
  };
  store.setItem(pendingKey, JSON.stringify(JSON.stringify(operation)));
  return { deviceKey, ...operation };
}

export function finishGuestOperation(store: BrowserPreferences, requestKey: string, next?: unknown) {
  const saved = readPreference(store, pendingKey);
  if (typeof saved !== "string" || record(JSON.parse(saved))?.requestKey !== requestKey) return;
  if (next === null) store.removeItem(observedKey);
  else if (typeof next === "string" && Number.isFinite(Date.parse(next))) {
    store.setItem(observedKey, JSON.stringify(next));
  }
  store.removeItem(pendingKey);
}
