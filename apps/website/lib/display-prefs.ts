import { record } from "./auth-session.ts";

export const FONT_SIZE_KEY = "signvoice-font-size";
export const CONTRAST_KEY = "signvoice-contrast";
let changes = 0;

export function decodeDisplayPrefs(row: Record<string, unknown>) {
  const { fontSize, highContrast } = row;
  return {
    fontSize: typeof fontSize === "number" && fontSize >= 12 && fontSize <= 24 ? fontSize : 16,
    highContrast: highContrast === true,
  };
}

export async function loadDisplayPrefs(load: () => Promise<unknown>, isCurrent: () => boolean) {
  const before = changes;
  try {
    const row = record(await load());
    if (row && changes === before && isCurrent()) {
      const { fontSize, highContrast } = decodeDisplayPrefs(row);
      applyDisplayPrefs(fontSize, highContrast);
    }
  } catch {
    /* Keep the current display when account settings are unavailable. */
  }
}

export function parseFontSize(raw: string | null): number | null {
  if (!raw || !/^\d+(?:\.\d+)?$/.test(raw.trim())) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 12 && value <= 24 ? value : null;
}

export function applyDisplayPrefs(fontSize: number, highContrast: boolean) {
  changes++;
  const root = document.documentElement;
  const clamped = Math.min(24, Math.max(12, Math.round(fontSize)));
  root.style.setProperty("--app-font-scale", String(clamped / 16));
  if (highContrast) root.dataset.contrast = "high";
  else delete root.dataset.contrast;
  try {
    window.localStorage.setItem(FONT_SIZE_KEY, String(clamped));
    if (highContrast) window.localStorage.setItem(CONTRAST_KEY, "high");
    else window.localStorage.removeItem(CONTRAST_KEY);
  } catch {
    /* The current page still updates. */
  }
}

export function syncDisplayPrefsFromStorage() {
  const root = document.documentElement;
  try {
    const size = parseFontSize(window.localStorage.getItem(FONT_SIZE_KEY));
    if (size !== null) root.style.setProperty("--app-font-scale", String(size / 16));
    else root.style.removeProperty("--app-font-scale");
    if (window.localStorage.getItem(CONTRAST_KEY) === "high") root.dataset.contrast = "high";
    else delete root.dataset.contrast;
  } catch {
    /* Keep defaults when localStorage is unavailable. */
  }
}

export function clearDisplayPrefs(store?: Pick<Storage, "removeItem">) {
  changes++;
  if (typeof document !== "undefined") {
    document.documentElement.style.removeProperty("--app-font-scale");
    delete document.documentElement.dataset.contrast;
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    target?.removeItem(FONT_SIZE_KEY);
    target?.removeItem(CONTRAST_KEY);
  } catch {
    /* Best-effort cleanup when storage is unavailable. */
  }
}
