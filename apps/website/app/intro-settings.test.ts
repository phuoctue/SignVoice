import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import {
  applyContrastPreference,
  applyFontSizePreference,
  applyMotionPreference,
  applyThemePreference,
  CONTRAST_KEY,
  FONT_SIZE_KEY,
  isMotionReduced,
  MOTION_KEY,
  readDisplaySettings,
  THEME_KEY,
} from "../lib/display-prefs.ts";
import {
  consumeIntroForPath,
  INTRO_KEYS,
  resolveIntroScope,
  shouldPlayIntro,
} from "../lib/intro-session.ts";

function createMemoryStorage(initial?: Record<string, string>) {
  const entries = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

function extractThemeScript(): string {
  const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  const match = layout.match(/const themeScript = `([\s\S]*?)`;/);
  assert.ok(match, "themeScript should exist in app/layout.tsx");
  return match[1].replace(/\\\\/g, "\\");
}

function runBootstrap({
  pathname,
  local = {},
  session = {},
  prefersReducedMotion = false,
  throwSessionStorage = false,
}: {
  pathname: string;
  local?: Record<string, string>;
  session?: Record<string, string>;
  prefersReducedMotion?: boolean;
  throwSessionStorage?: boolean;
}) {
  const localStorage = createMemoryStorage(local);
  const sessionStorage = throwSessionStorage
    ? {
        getItem: () => { throw new Error("blocked"); },
        setItem: () => { throw new Error("blocked"); },
        removeItem: () => { throw new Error("blocked"); },
      }
    : createMemoryStorage(session);
  const dataset: Record<string, string> = {};
  const styles = new Map<string, string>();
  const context = vm.createContext({
    document: {
      documentElement: {
        dataset,
        style: {
          setProperty: (k: string, v: string) => { styles.set(k, v); },
          removeProperty: (k: string) => { styles.delete(k); },
        },
      },
    },
    localStorage,
    sessionStorage,
    location: { pathname },
    matchMedia: (query: string) => ({
      matches: query.includes("prefers-reduced-motion: reduce") ? prefersReducedMotion : false,
    }),
  });
  vm.runInContext(extractThemeScript(), context);
  return {
    dataset,
    styles,
    local: localStorage.entries,
    session: "entries" in sessionStorage ? sessionStorage.entries : new Map<string, string>(),
  };
}

test("intro session helpers isolate home and login flags and honour reduced motion", () => {
  assert.equal(resolveIntroScope("/"), "home");
  assert.equal(resolveIntroScope("///"), "home");
  assert.equal(resolveIntroScope("/dang-nhap"), "login");
  assert.equal(resolveIntroScope("/dang-nhap/"), "login");
  assert.equal(resolveIntroScope("/tu-dien"), null);
  assert.equal(resolveIntroScope("/dang-ky"), null);

  const tab = createMemoryStorage();
  assert.equal(consumeIntroForPath("/", tab, false), "home");
  assert.equal(tab.getItem(INTRO_KEYS.home), "1");
  assert.equal(consumeIntroForPath("/", tab, false), null);

  // Login still plays independently in the same session.
  assert.equal(consumeIntroForPath("/dang-nhap", tab, false), "login");
  assert.equal(tab.getItem(INTRO_KEYS.login), "1");
  assert.equal(consumeIntroForPath("/dang-nhap", tab, false), null);

  // Reduced motion suppresses intro and does not set flags.
  const fresh = createMemoryStorage();
  assert.equal(consumeIntroForPath("/", fresh, true), null);
  assert.equal(fresh.entries.size, 0);

  // Broken storage fails safely without throwing.
  assert.equal(shouldPlayIntro("home", { getItem: () => { throw new Error("denied"); } }, false), false);
});

test("layout bootstrap script applies theme, scale, contrast, motion, and first-visit intro before first paint", () => {
  // First visit to "/" plays home intro and persists session flag.
  const firstHome = runBootstrap({ pathname: "/" });
  assert.equal(firstHome.dataset.intro, "home");
  assert.equal(firstHome.session.get(INTRO_KEYS.home), "1");

  // Second visit to "/" skips intro.
  const secondHome = runBootstrap({ pathname: "/", session: { [INTRO_KEYS.home]: "1" } });
  assert.equal(secondHome.dataset.intro, undefined);

  // First visit to "/dang-nhap" plays login intro even after home was seen.
  const firstLogin = runBootstrap({ pathname: "/dang-nhap", session: { [INTRO_KEYS.home]: "1" } });
  assert.equal(firstLogin.dataset.intro, "login");
  assert.equal(firstLogin.session.get(INTRO_KEYS.login), "1");

  // Second visit to "/dang-nhap" skips intro.
  const secondLogin = runBootstrap({ pathname: "/dang-nhap", session: { [INTRO_KEYS.login]: "1" } });
  assert.equal(secondLogin.dataset.intro, undefined);

  // Non-intro route never sets data-intro.
  const dict = runBootstrap({ pathname: "/tu-dien" });
  assert.equal(dict.dataset.intro, undefined);
  assert.equal(dict.session.size, 0);

  // prefers-reduced-motion disables intro.
  const reducedOs = runBootstrap({ pathname: "/", prefersReducedMotion: true });
  assert.equal(reducedOs.dataset.intro, undefined);
  assert.equal(reducedOs.session.size, 0);

  // Stored signvoice-motion=reduce sets data-motion and disables intro.
  const reducedSetting = runBootstrap({
    pathname: "/",
    local: {
      [THEME_KEY]: "dark",
      [FONT_SIZE_KEY]: "18",
      [CONTRAST_KEY]: "high",
      [MOTION_KEY]: "reduce",
    },
  });
  assert.equal(reducedSetting.dataset.theme, "dark");
  assert.equal(reducedSetting.styles.get("--app-font-scale"), "1.125");
  assert.equal(reducedSetting.dataset.contrast, "high");
  assert.equal(reducedSetting.dataset.motion, "reduce");
  assert.equal(reducedSetting.dataset.intro, undefined);

  // Auto theme leaves data-theme unset; throwing sessionStorage skips intro safely.
  const autoBlocked = runBootstrap({ pathname: "/", throwSessionStorage: true });
  assert.equal(autoBlocked.dataset.theme, undefined);
  assert.equal(autoBlocked.dataset.intro, undefined);
});

test("display preference helpers persist and clear storage keys cleanly", (t) => {
  const store = createMemoryStorage();
  const dataset: Record<string, string> = {};
  const styles = new Map<string, string>();
  const dispatched: string[] = [];

  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document");
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      documentElement: {
        dataset,
        style: {
          setProperty: (k: string, v: string) => { styles.set(k, v); },
          removeProperty: (k: string) => { styles.delete(k); },
        },
      },
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: store,
      matchMedia: () => ({ matches: false }),
      dispatchEvent: (ev: Event) => { dispatched.push(ev.type); return true; },
    },
  });
  t.after(() => {
    if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc);
    else Reflect.deleteProperty(globalThis, "document");
    if (prevWin) Object.defineProperty(globalThis, "window", prevWin);
    else Reflect.deleteProperty(globalThis, "window");
  });

  assert.deepEqual(readDisplaySettings(store), {
    theme: "auto",
    fontSize: "16",
    contrast: "standard",
    motion: "auto",
  });

  applyThemePreference("dark", store);
  assert.equal(store.getItem(THEME_KEY), "dark");
  assert.equal(dataset.theme, "dark");

  applyThemePreference("auto", store);
  assert.equal(store.getItem(THEME_KEY), null);
  assert.equal(dataset.theme, undefined);

  applyFontSizePreference(18, store);
  assert.equal(store.getItem(FONT_SIZE_KEY), "18");
  assert.equal(styles.get("--app-font-scale"), "1.125");

  applyFontSizePreference(16, store);
  assert.equal(store.getItem(FONT_SIZE_KEY), "16");
  assert.equal(styles.get("--app-font-scale"), undefined);

  applyContrastPreference("high", store);
  assert.equal(store.getItem(CONTRAST_KEY), "high");
  assert.equal(dataset.contrast, "high");

  applyContrastPreference("standard", store);
  assert.equal(store.getItem(CONTRAST_KEY), null);
  assert.equal(dataset.contrast, undefined);

  applyMotionPreference("reduce", store);
  assert.equal(store.getItem(MOTION_KEY), "reduce");
  assert.equal(dataset.motion, "reduce");
  assert.equal(isMotionReduced(), true);

  applyMotionPreference("auto", store);
  assert.equal(store.getItem(MOTION_KEY), null);
  assert.equal(dataset.motion, undefined);
  assert.equal(isMotionReduced(), false);
  assert.ok(dispatched.includes("signvoice:theme-change"));
  assert.ok(dispatched.includes("signvoice:display-prefs-change"));
});

test("DisplaySettings popover uses semantic fieldsets/radios without language or login rows", () => {
  const src = readFileSync(new URL("../components/ui/display-settings.tsx", import.meta.url), "utf8");
  assert.match(src, /aria-label="Cài đặt hiển thị"/);
  assert.match(src, /aria-expanded=\{open\}/);
  assert.match(src, /aria-controls=\{panelId\}/);
  assert.match(src, /<legend>Giao diện<\/legend>/);
  assert.match(src, /<legend>Cỡ chữ<\/legend>/);
  assert.match(src, /<legend>Tương phản<\/legend>/);
  assert.match(src, /<legend>Chuyển động<\/legend>/);
  assert.match(src, /type="radio"/);
  assert.doesNotMatch(src, /Ngôn ngữ|Tiếng Anh|Đăng nhập/);

  const nav = readFileSync(new URL("../components/ui/site-navigation.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(nav, /theme-toggle|ThemeToggle/);

  const siteFrame = readFileSync(new URL("../components/ui/site-frame.tsx", import.meta.url), "utf8");
  assert.match(siteFrame, /<DisplaySettings \/>/);
  assert.match(siteFrame, /<a className="mast-login" href="\/dang-nhap">Đăng nhập<\/a>/);

  const authLayout = readFileSync(new URL("./(auth)/layout.tsx", import.meta.url), "utf8");
  assert.match(authLayout, /<DisplaySettings \/>/);
});

test("BrandIntro and landing styles keep CSP nonce, fallback safety, and image reveal rules", () => {
  const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  const scriptTags = layout.match(/<script\b[^>]*>/g) ?? [];
  assert.equal(scriptTags.length, 1, "layout.tsx should only have the existing nonce-bearing bootstrap script");
  assert.match(scriptTags[0], /nonce=\{nonce\}/);

  const introSrc = readFileSync(new URL("../components/ui/brand-intro.tsx", import.meta.url), "utf8");
  assert.match(introSrc, /aria-hidden="true"/);
  assert.match(introSrc, /event\.key === "Escape"/);

  const introCss = readFileSync(new URL("../components/ui/brand-intro.css", import.meta.url), "utf8");
  assert.match(introCss, /brand-intro-fallback/);
  assert.match(introCss, /:root\[data-motion="reduce"\] \.brand-intro/);

  const globalsCss = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
  assert.match(globalsCss, /img\[data-reveal="waiting"\]/);
  assert.match(globalsCss, /img\[data-reveal="shown"\]/);
  assert.match(globalsCss, /blur\(8px\)/);
});
