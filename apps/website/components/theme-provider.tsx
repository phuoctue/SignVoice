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
import {
  ACCOUNT_THEME_SETTINGS_EVENT,
  getThemeEditSeq,
  markThemePreferenceEdited,
  THEME_CHANGE_EVENT,
} from "../lib/display-prefs";
import {
  APPEARANCE_THEME_KEY,
  type AppearancePayload,
  applyResolvedThemeToDocument,
  BG_MOTION_KEY,
  createAccountThemeSaveQueue,
  DEFAULT_APPEARANCE,
  decodeAccountThemeEventDetail,
  fetchPublicAppearance,
  readResolvedThemeCache,
  readStoredThemePreferences,
  type ResolvedThemeCache,
  type ResolvedThemeResult,
  resolveThemeWithCache,
  shouldApplyAccountThemeSettings,
  shouldRetainResolvedThemeCache,
  type ThemeAccountSaver,
  type ThemeMode,
  themeMotifUrl,
  type UserThemePreferences,
  writeResolvedThemeCache,
  writeStoredThemePreferences,
} from "../lib/themes";

export type { ThemeAccountSaver };

export const APPEARANCE_REFRESH_EVENT = "signvoice:appearance-refresh";

const ThemePickerDialog = dynamic(
  () => import("./theme-picker").then((mod) => mod.ThemePickerDialog),
  { ssr: false },
);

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
  const [hydrated, setHydrated] = useState(false);
  const [cachedTheme, setCachedTheme] = useState<ResolvedThemeCache | null>(null);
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

  const activeAccountIdRef = useRef<string | null>(null);
  const lastEditedAccountRef = useRef<string | null>(null);
  const lastEditedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const saveQueueRef = useRef<ReturnType<typeof createAccountThemeSaveQueue> | null>(null);
  if (!saveQueueRef.current) {
    saveQueueRef.current = createAccountThemeSaveQueue((status) => {
      if (!mountedRef.current) return;
      setSaving(status.saving);
      setSaveError(status.saveError);
    });
  }
  const triggerRef = useRef<HTMLElement | null>(null);
  const lastFetchedRef = useRef(0);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    mountedRef.current = true;
    const queue = saveQueueRef.current;
    return () => {
      mountedRef.current = false;
      queue?.dispose();
    };
  }, []);

  const refreshAppearance = useCallback(async (revalidate = false) => {
    const result = await fetchPublicAppearance(fetch, undefined, revalidate);
    lastFetchedRef.current = Date.now();
    setAppearance(result.data);
    setAppearanceLoaded(true);
  }, []);

  useEffect(() => {
    const storedPrefs = readStoredThemePreferences();
    const storedCache = readResolvedThemeCache();
    prefsRef.current = storedPrefs;
    setPrefs(storedPrefs);
    setCachedTheme(
      shouldRetainResolvedThemeCache(storedCache, storedPrefs.themeKey) ? storedCache : null,
    );
    const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
    const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMedia = () => {
      setPrefersDark(darkMedia.matches);
      setReducedMotion(motionMedia.matches);
    };
    syncMedia();
    setHydrated(true);
    darkMedia.addEventListener("change", syncMedia);
    motionMedia.addEventListener("change", syncMedia);

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === APPEARANCE_THEME_KEY ||
        event.key === BG_MOTION_KEY ||
        event.key === "signvoice-theme"
      ) {
        const nextStored = readStoredThemePreferences();
        prefsRef.current = nextStored;
        setPrefs(nextStored);
      }
    };
    const onThemeEvent = () => {
      const stored = readStoredThemePreferences();
      setPrefs((prev) => {
        if (
          prev.themeMode === stored.themeMode &&
          prev.themeKey === stored.themeKey &&
          prev.backgroundMotion === stored.backgroundMotion
        ) {
          return prev;
        }
        prefsRef.current = stored;
        return stored;
      });
    };
    const onAccountSettings = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : undefined;
      const payload = decodeAccountThemeEventDetail(detail);
      if (
        !shouldApplyAccountThemeSettings(payload, {
          activeAccountId: activeAccountIdRef.current,
          currentEditSeq: getThemeEditSeq(),
          lastEditedAccountId: lastEditedAccountRef.current,
          lastEditedSeq: lastEditedSeqRef.current,
        })
      ) {
        return;
      }
      const incoming = payload.settings;
      if (incoming.themeKey !== undefined) {
        setCachedTheme((prev) =>
          shouldRetainResolvedThemeCache(prev, incoming.themeKey) ? prev : null,
        );
      }
      setPrefs((prev) => {
        const next: UserThemePreferences = {
          themeKey: incoming.themeKey ?? prev.themeKey,
          themeMode: incoming.themeMode ?? prev.themeMode,
          backgroundMotion: incoming.backgroundMotion ?? prev.backgroundMotion,
        };
        prefsRef.current = next;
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

  const resolved = useMemo<ResolvedThemeResult>(
    () =>
      resolveThemeWithCache(prefs, appearance, {
        appearanceLoaded,
        cachedTheme,
        prefersDark,
        prefersReducedMotion: reducedMotion,
      }),
    [appearanceLoaded, cachedTheme, prefs, appearance, prefersDark, reducedMotion],
  );

  useEffect(() => {
    if (!hydrated) return;
    applyResolvedThemeToDocument(resolved);
    if (appearanceLoaded) {
      writeResolvedThemeCache(resolved.theme, undefined, resolved.selectedKey);
    }
  }, [hydrated, resolved, appearanceLoaded]);

  const bindAccountSaver = useCallback((saver: ThemeAccountSaver) => {
    const nextAccount = saver.isSignedIn ? saver.accountId : null;
    activeAccountIdRef.current = nextAccount;
    setIsSignedIn(saver.isSignedIn);
    saveQueueRef.current?.bind(saver);
    return () => {
      if (saveQueueRef.current?.unbind(saver)) {
        activeAccountIdRef.current = null;
        setIsSignedIn(false);
      }
    };
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<UserThemePreferences>) => {
    const seq = markThemePreferenceEdited();
    lastEditedSeqRef.current = seq;
    lastEditedAccountRef.current = activeAccountIdRef.current;
    if (patch.themeKey !== undefined) {
      setCachedTheme((prev) =>
        shouldRetainResolvedThemeCache(prev, patch.themeKey) ? prev : null,
      );
    }
    const next: UserThemePreferences = {
      themeKey: patch.themeKey ?? prefsRef.current.themeKey,
      themeMode: (patch.themeMode ?? prefsRef.current.themeMode) as ThemeMode,
      backgroundMotion: patch.backgroundMotion ?? prefsRef.current.backgroundMotion,
    };
    prefsRef.current = next;
    setPrefs(next);
    writeStoredThemePreferences(next);
    setSaveError(false);

    await saveQueueRef.current?.enqueue(next, patch);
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
        >
          <div
            className="sv-theme-motif-layer"
            style={{ backgroundImage: `url(${motifUrl})` }}
          />
        </div>
      )}
      {children}
      {pickerOpen && <ThemePickerDialog open={pickerOpen} onClose={closePicker} />}
    </ThemeContext.Provider>
  );
}
