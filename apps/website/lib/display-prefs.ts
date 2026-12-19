import type { UserThemePreferences } from "./themes.ts";
import { clearThemeCache, record } from "./auth-session.ts";

export const THEME_KEY = "signvoice-theme";
export const FONT_SIZE_KEY = "signvoice-font-size";
export const THEME_CHANGE_EVENT = "signvoice:theme-change";
export const DISPLAY_PREFS_EVENT = "signvoice:display-prefs-change";
export const ACCOUNT_THEME_SETTINGS_EVENT = "signvoice:account-theme-settings";

export type ThemePreference = "light" | "dark" | "auto";
export type FontSizeChoice = "16" | "18";

export interface DisplaySettingsState {
  theme: ThemePreference;
  fontSize: FontSizeChoice;
}

const LEGACY_CONTRAST_KEY = "signvoice-contrast";

let changes = 0;
let themeEditSeq = 0;
const editedAt = { themeMode: 0, themeKey: 0, backgroundMotion: 0 };

export function markThemePreferenceEdited(patch: Partial<UserThemePreferences>): number {
  themeEditSeq += 1;
  if (patch.themeMode !== undefined) editedAt.themeMode = themeEditSeq;
  if (patch.themeKey !== undefined) editedAt.themeKey = themeEditSeq;
  if (patch.backgroundMotion !== undefined) editedAt.backgroundMotion = themeEditSeq;
  return themeEditSeq;
}

export function getThemeEditSeq(): number {
  return themeEditSeq;
}

function dispatchPrefEvent(name: string) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event(name));
  }
}

export function parseThemePreference(raw: string | null): ThemePreference {
  return raw === "light" || raw === "dark" ? raw : "auto";
}

export function decodeDisplayPrefs(row: Record<string, unknown>) {
  const { fontSize } = row;
  return {
    fontSize: typeof fontSize === "number" && fontSize >= 12 && fontSize <= 24 ? fontSize : 16,
  };
}

export async function loadDisplayPrefs(
  load: () => Promise<unknown>,
  isCurrent: () => boolean,
  accountId?: string | null,
) {
  const before = changes;
  const themeBefore = themeEditSeq;
  try {
    const row = record(await load());
    if (!row || !isCurrent()) return;
    if (changes === before) {
      const { fontSize } = decodeDisplayPrefs(row);
      applyDisplayPrefs(fontSize);
    }
    if (
      typeof window !== "undefined" &&
      typeof window.dispatchEvent === "function"
    ) {
      // Keep late server values for fields the member did not edit during this read.
      const settings = { ...row };
      if (editedAt.themeMode > themeBefore) {
        delete settings.theme;
        delete settings.themeMode;
      }
      if (editedAt.themeKey > themeBefore) delete settings.themeKey;
      if (editedAt.backgroundMotion > themeBefore) delete settings.backgroundMotion;
      window.dispatchEvent(
        new CustomEvent(ACCOUNT_THEME_SETTINGS_EVENT, {
          detail: {
            settings,
            accountId: accountId ?? null,
            editSeq: themeEditSeq,
          },
        }),
      );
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
    };
  } catch {
    return { theme: "auto", fontSize: "16" };
  }
}

export function applyThemePreference(
  theme: ThemePreference,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    if (theme === "auto") delete root.dataset.mode;
    else root.dataset.mode = theme;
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

export function isMotionReduced(): boolean {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

export function applyDisplayPrefs(fontSize: number) {
  changes++;
  const root = document.documentElement;
  const clamped = Math.min(24, Math.max(12, Math.round(fontSize)));
  root.style.setProperty("--app-font-scale", String(clamped / 16));
  delete root.dataset.contrast;
  try {
    window.localStorage.setItem(FONT_SIZE_KEY, String(clamped));
    window.localStorage.removeItem(LEGACY_CONTRAST_KEY);
  } catch {
    /* The current page still updates. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export function syncDisplayPrefsFromStorage() {
  const root = document.documentElement;
  delete root.dataset.motion;
  delete root.dataset.contrast;
  try { window.localStorage.removeItem("signvoice-motion"); } catch { /* Legacy preference is best effort. */ }
  try { window.localStorage.removeItem(LEGACY_CONTRAST_KEY); } catch { /* Legacy preference is best effort. */ }
  try {
    const size = parseFontSize(window.localStorage.getItem(FONT_SIZE_KEY));
    if (size !== null) root.style.setProperty("--app-font-scale", String(size / 16));
    else root.style.removeProperty("--app-font-scale");
  } catch {
    /* Keep defaults when localStorage is unavailable. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}

export const THEME_RESET_EVENT = "signvoice:theme-reset";

export function clearDisplayPrefs(store?: Pick<Storage, "removeItem">) {
  changes++;
  clearThemeCache(store);
  dispatchPrefEvent(THEME_RESET_EVENT);
  if (typeof document !== "undefined") {
    document.documentElement.style.removeProperty("--app-font-scale");
    delete document.documentElement.dataset.contrast;
  }
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    target?.removeItem(FONT_SIZE_KEY);
    target?.removeItem(LEGACY_CONTRAST_KEY);
  } catch {
    /* Best-effort cleanup when storage is unavailable. */
  }
  dispatchPrefEvent(DISPLAY_PREFS_EVENT);
}
