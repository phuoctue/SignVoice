import { record } from "./auth-session.ts";

export const THEME_KEY = "signvoice-theme";
export const FONT_SIZE_KEY = "signvoice-font-size";
export const CONTRAST_KEY = "signvoice-contrast";
export const MOTION_KEY = "signvoice-motion";
export const THEME_CHANGE_EVENT = "signvoice:theme-change";
export const DISPLAY_PREFS_EVENT = "signvoice:display-prefs-change";

export type ThemePreference = "light" | "dark" | "auto";
export type FontSizeChoice = "16" | "18";
export type ContrastPreference = "standard" | "high";
export type MotionPreference = "auto" | "reduce";

export interface DisplaySettingsState {
  theme: ThemePreference;
  fontSize: FontSizeChoice;
  contrast: ContrastPreference;
  motion: MotionPreference;
}

let changes = 0;

function dispatchPrefEvent(name: string) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event(name));
  }
}

export function parseThemePreference(raw: string | null): ThemePreference {
  return raw === "light" || raw === "dark" ? raw : "auto";
}

export function parseContrastPreference(raw: string | null): ContrastPreference {
  return raw === "high" ? "high" : "standard";
}

export function parseMotionPreference(raw: string | null): MotionPreference {
  return raw === "reduce" ? "reduce" : "auto";
}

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

export function readDisplaySettings(store?: Pick<Storage, "getItem">): DisplaySettingsState {
  try {
    const source = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const size = parseFontSize(source?.getItem(FONT_SIZE_KEY) ?? null);
    return {
      theme: parseThemePreference(source?.getItem(THEME_KEY) ?? null),
      fontSize: size !== null && size >= 18 ? "18" : "16",
      contrast: parseContrastPreference(source?.getItem(CONTRAST_KEY) ?? null),
      motion: parseMotionPreference(source?.getItem(MOTION_KEY) ?? null),
    };
  } catch {
    return { theme: "auto", fontSize: "16", contrast: "standard", motion: "auto" };
  }
}

export function applyThemePreference(
  theme: ThemePreference,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (theme === "auto") delete root.dataset.theme;
    else root.dataset.theme = theme;
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (theme === "auto") target?.removeItem(THEME_KEY);
    else target?.setItem(THEME_KEY, theme);
  } catch {
    /* The current page still updates. */
  }
  dispatchPrefEvent(THEME_CHANGE_EVENT);
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function applyFontSizePreference(
  fontSize: number,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  changes++;
  const clamped = Math.min(24, Math.max(12, Math.round(fontSize)));
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (clamped === 16) root.style.removeProperty("--app-font-scale");
    else root.style.setProperty("--app-font-scale", String(clamped / 16));
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    target?.setItem(FONT_SIZE_KEY, String(clamped));
  } catch {
    /* The current page still updates. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function applyContrastPreference(
  contrast: ContrastPreference,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  changes++;
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (contrast === "high") root.dataset.contrast = "high";
    else delete root.dataset.contrast;
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (contrast === "high") target?.setItem(CONTRAST_KEY, "high");
    else target?.removeItem(CONTRAST_KEY);
  } catch {
    /* The current page still updates. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function applyMotionPreference(
  motion: MotionPreference,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (motion === "reduce") root.dataset.motion = "reduce";
    else delete root.dataset.motion;
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (motion === "reduce") target?.setItem(MOTION_KEY, "reduce");
    else target?.removeItem(MOTION_KEY);
  } catch {
    /* The current page still updates. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function isMotionReduced(): boolean {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce") {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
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
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function syncDisplayPrefsFromStorage() {
  const root = document.documentElement;
  try {
    const size = parseFontSize(window.localStorage.getItem(FONT_SIZE_KEY));
    if (size !== null) root.style.setProperty("--app-font-scale", String(size / 16));
    else root.style.removeProperty("--app-font-scale");
    if (window.localStorage.getItem(CONTRAST_KEY) === "high") root.dataset.contrast = "high";
    else delete root.dataset.contrast;
    if (window.localStorage.getItem(MOTION_KEY) === "reduce") root.dataset.motion = "reduce";
    else delete root.dataset.motion;
  } catch {
    /* Keep defaults when localStorage is unavailable. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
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
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}
