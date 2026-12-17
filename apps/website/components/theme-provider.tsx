"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ACCOUNT_THEME_SETTINGS_EVENT, THEME_CHANGE_EVENT } from "../lib/display-prefs";
import {
  APPEARANCE_THEME_KEY,
  type AppearancePayload,
  applyResolvedThemeToDocument,
  BG_MOTION_KEY,
  DEFAULT_APPEARANCE,
  decodeUserThemeSettings,
  fetchPublicAppearance,
  readStoredThemePreferences,
  resolveActiveTheme,
  type ResolvedThemeResult,
  type ThemeMode,
  themeMotifUrl,
  type UserThemePreferences,
  writeResolvedThemeCache,
  writeStoredThemePreferences,
} from "../lib/themes";

export const APPEARANCE_REFRESH_EVENT = "signvoice:appearance-refresh";

const ThemePickerDialog = dynamic(
  () => import("./theme-picker").then((mod) => mod.ThemePickerDialog),
  { ssr: false },
);

export type ThemeAccountSaver = {
  isSignedIn: boolean;
  save: (prefs: UserThemePreferences) => Promise<boolean>;
};

export interface ThemeContextValue {
  appearance: AppearancePayload;
  appearanceLoaded: boolean;
  prefs: UserThemePreferences;
  resolved: ResolvedThemeResult;
  reducedMotion: boolean;
  isSignedIn: boolean;
  saving: boolean;
  saveError: boolean;
  pickerOpen: boolean;
  openPicker: (trigger?: HTMLElement | null) => void;
  closePicker: () => void;
  updatePreferences: (patch: Partial<UserThemePreferences>) => Promise<void>;
  refreshAppearance: () => Promise<void>;
  bindAccountSaver: (saver: ThemeAccountSaver) => () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useThemeAppearance() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("ThemeProvider is required");
  return ctx;
}

export function useOptionalThemeAppearance() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<AppearancePayload>(DEFAULT_APPEARANCE);
  const [appearanceLoaded, setAppearanceLoaded] = useState(false);
  const [prefs, setPrefs] = useState<UserThemePreferences>({
    themeKey: "default",
    themeMode: "SYSTEM",
    backgroundMotion: true,
  });
  const [prefersDark, setPrefersDark] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  const saverRef = useRef<ThemeAccountSaver | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const lastFetchedRef = useRef(0);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const userEditedRef = useRef(false);

  const refreshAppearance = useCallback(async (revalidate = false) => {
    const result = await fetchPublicAppearance(fetch, undefined, revalidate);
    lastFetchedRef.current = Date.now();
    setAppearance(result.data);
    setAppearanceLoaded(true);
  }, []);

  useEffect(() => {
    setPrefs(readStoredThemePreferences());
    const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
    const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMedia = () => {
      setPrefersDark(darkMedia.matches);
      setReducedMotion(motionMedia.matches);
    };
    syncMedia();
    darkMedia.addEventListener("change", syncMedia);
    motionMedia.addEventListener("change", syncMedia);

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === APPEARANCE_THEME_KEY ||
        event.key === BG_MOTION_KEY ||
        event.key === "signvoice-theme"
      ) {
        setPrefs(readStoredThemePreferences());
      }
    };
    const onThemeEvent = () => {
      const stored = readStoredThemePreferences();
      setPrefs((prev) =>
        prev.themeMode === stored.themeMode &&
        prev.themeKey === stored.themeKey &&
        prev.backgroundMotion === stored.backgroundMotion
          ? prev
          : stored,
      );
    };
    const onAccountSettings = (event: Event) => {
      if (userEditedRef.current) return;
      const detail = event instanceof CustomEvent ? event.detail : undefined;
      const incoming = decodeUserThemeSettings(detail);
      if (
        incoming.themeKey === undefined &&
        incoming.themeMode === undefined &&
        incoming.backgroundMotion === undefined
      ) {
        return;
      }
      setPrefs((prev) => {
        const next: UserThemePreferences = {
          themeKey: incoming.themeKey ?? prev.themeKey,
          themeMode: incoming.themeMode ?? prev.themeMode,
          backgroundMotion: incoming.backgroundMotion ?? prev.backgroundMotion,
        };
        writeStoredThemePreferences(next);
        return next;
      });
    };
    const onRefresh = () => {
      void refreshAppearance(true);
    };
    const onFocus = () => {
      if (document.visibilityState === "visible" && Date.now() - lastFetchedRef.current >= 60_000) {
        void refreshAppearance(true);
      }
    };

    void refreshAppearance();
    window.addEventListener("storage", onStorage);
    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener(ACCOUNT_THEME_SETTINGS_EVENT, onAccountSettings);
    window.addEventListener(APPEARANCE_REFRESH_EVENT, onRefresh);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      darkMedia.removeEventListener("change", syncMedia);
      motionMedia.removeEventListener("change", syncMedia);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener(ACCOUNT_THEME_SETTINGS_EVENT, onAccountSettings);
      window.removeEventListener(APPEARANCE_REFRESH_EVENT, onRefresh);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refreshAppearance]);

  const resolved = useMemo(
    () =>
      resolveActiveTheme(prefs, appearance, {
        prefersDark,
        prefersReducedMotion: reducedMotion,
      }),
    [prefs, appearance, prefersDark, reducedMotion],
  );

  useEffect(() => {
    applyResolvedThemeToDocument(resolved);
    if (appearanceLoaded) {
      writeResolvedThemeCache(resolved.theme);
    }
  }, [resolved, appearanceLoaded]);

  const bindAccountSaver = useCallback((saver: ThemeAccountSaver) => {
    saverRef.current = saver;
    setIsSignedIn(saver.isSignedIn);
    return () => {
      if (saverRef.current === saver) {
        saverRef.current = null;
        setIsSignedIn(false);
      }
    };
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<UserThemePreferences>) => {
    userEditedRef.current = true;
    const next: UserThemePreferences = {
      themeKey: patch.themeKey ?? prefsRef.current.themeKey,
      themeMode: (patch.themeMode ?? prefsRef.current.themeMode) as ThemeMode,
      backgroundMotion: patch.backgroundMotion ?? prefsRef.current.backgroundMotion,
    };
    setPrefs(next);
    writeStoredThemePreferences(next);
    setSaveError(false);

    const saver = saverRef.current;
    if (saver?.isSignedIn) {
      setSaving(true);
      try {
        const ok = await saver.save(next);
        if (!ok) setSaveError(true);
      } catch {
        setSaveError(true);
      } finally {
        setSaving(false);
      }
    }
  }, []);

  const openPicker = useCallback((trigger?: HTMLElement | null) => {
    triggerRef.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setSaveError(false);
    setPickerOpen(true);
    if (Date.now() - lastFetchedRef.current >= 15_000) {
      void refreshAppearance(true);
    }
  }, [refreshAppearance]);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    const target = triggerRef.current;
    triggerRef.current = null;
    if (target?.isConnected) {
      requestAnimationFrame(() => target.focus());
    }
  }, []);

  const motifUrl = themeMotifUrl(resolved.theme.motif);

  const value = useMemo<ThemeContextValue>(
    () => ({
      appearance,
      appearanceLoaded,
      prefs,
      resolved,
      reducedMotion,
      isSignedIn,
      saving,
      saveError,
      pickerOpen,
      openPicker,
      closePicker,
      updatePreferences,
      refreshAppearance,
      bindAccountSaver,
    }),
    [
      appearance,
      appearanceLoaded,
      prefs,
      resolved,
      reducedMotion,
      isSignedIn,
      saving,
      saveError,
      pickerOpen,
      openPicker,
      closePicker,
      updatePreferences,
      refreshAppearance,
      bindAccountSaver,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>
      {motifUrl && (
        <div
          className="sv-theme-motif"
          aria-hidden="true"
          data-motif-key={resolved.theme.motif}
          style={{ backgroundImage: `url(${motifUrl})` }}
        />
      )}
      {children}
      {pickerOpen && <ThemePickerDialog open={pickerOpen} onClose={closePicker} />}
    </ThemeContext.Provider>
  );
}
