import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import {
  clearDisplayNameHint,
  clearSessionHint,
  publishSession,
  readDisplayNameHint,
  rememberDisplayName,
} from "../lib/auth-session.ts";
import {
  applyContrastPreference,
  applyFontSizePreference,
  applyThemePreference,
  CONTRAST_KEY,
  FONT_SIZE_KEY,
  isMotionReduced,
  readDisplaySettings,
  THEME_KEY,
} from "../lib/display-prefs.ts";
import {
  consumeIntroForPath,
  INTRO_KEYS,
  INTRO_TIMINGS,
  isOAuthCallbackSearch,
  resolveIntroScope,
  shouldPlayIntro,
  shouldPlayLoginHandoff,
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
  search = "",
  local = {},
  session = {},
  prefersReducedMotion = false,
  throwSessionStorage = false,
  throwLocalRemoval = false,
}: {
  pathname: string;
  search?: string;
  local?: Record<string, string>;
  session?: Record<string, string>;
  prefersReducedMotion?: boolean;
  throwSessionStorage?: boolean;
  throwLocalRemoval?: boolean;
}) {
  const localStorage = createMemoryStorage(local);
  if (throwLocalRemoval) localStorage.removeItem = () => { throw new Error("blocked"); };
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
    location: { pathname, search },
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

  // The legacy motion key is cleared and never overrides the operating system.
  const reducedSetting = runBootstrap({
    pathname: "/",
    local: {
      [THEME_KEY]: "dark",
      [FONT_SIZE_KEY]: "18",
      [CONTRAST_KEY]: "high",
      "signvoice-motion": "reduce",
    },
  });
  assert.equal(reducedSetting.dataset.theme, "dark");
  assert.equal(reducedSetting.styles.get("--app-font-scale"), "1.125");
  assert.equal(reducedSetting.dataset.contrast, "high");
  assert.equal(reducedSetting.dataset.motion, undefined);
  assert.equal(reducedSetting.dataset.intro, "home");
  assert.equal(reducedSetting.local.get("signvoice-motion"), undefined);

  // Auto theme leaves data-theme unset; throwing sessionStorage skips intro safely.
  const autoBlocked = runBootstrap({ pathname: "/", throwSessionStorage: true });
  assert.equal(autoBlocked.dataset.theme, undefined);
  assert.equal(autoBlocked.dataset.intro, undefined);
});

test("OS motion wins across every legacy preference and storage-removal failure; switching locale never replays intro", () => {
  for (const reduced of [false, true]) for (const old of ["reduce", "auto", undefined]) for (const blocked of [false, true]) {
    const result = runBootstrap({
      pathname: "/en",
      prefersReducedMotion: reduced,
      local: old ? { "signvoice-motion": old } : {},
      throwLocalRemoval: blocked,
    });
    assert.equal(result.dataset.motion, undefined);
    assert.equal(result.dataset.intro, reduced ? undefined : "home");
    if (!blocked) assert.equal(result.local.has("signvoice-motion"), false);
  }
  const switched = runBootstrap({ pathname: "/en", session: { [INTRO_KEYS.home]: "1" } });
  assert.equal(switched.dataset.intro, undefined);
  assert.equal(resolveIntroScope("/en/dang-nhap"), "login");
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

  dataset.motion = "reduce";
  assert.equal(isMotionReduced(), false);
  assert.ok(dispatched.includes("signvoice:theme-change"));
  assert.ok(dispatched.includes("signvoice:display-prefs-change"));
});

test("DisplaySettings keeps accessible fieldsets and replaces user motion with working language radios", () => {
  const src = readFileSync(new URL("../components/ui/display-settings.tsx", import.meta.url), "utf8");
  assert.match(src, /aria-label=\{t\("settingsTitle"\)\}/);
  assert.match(src, /aria-expanded=\{open\}/);
  assert.match(src, /aria-controls=\{panelId\}/);
  assert.match(src, /t\("theme"\)/);
  assert.match(src, /t\("fontSize"\)/);
  assert.match(src, /t\("contrast"\)/);
  assert.match(src, /t\("language"\)/);
  assert.match(src, /type="radio"/);
  assert.match(src, /English/);
  assert.match(src, /Tiếng Việt/);
  assert.doesNotMatch(src, /MotionPreference|motionOptions|applyMotionPreference/);

  const nav = readFileSync(new URL("../components/ui/site-navigation.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(nav, /theme-toggle|ThemeToggle/);

  const siteFrame = readFileSync(new URL("../components/ui/site-frame.tsx", import.meta.url), "utf8");
  assert.match(siteFrame, /<DisplaySettings \/>/);
  assert.match(siteFrame, /t\("login"\)/);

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
  assert.match(introSrc, /Đang vào SignVoice…/);
  assert.match(introSrc, /brand-handoff/);
  const landmarkRows = introSrc.match(/^\s*\[\d+,\s*\d+,\s*-?\d+,\s*-?\d+,\s*\d+(?:\.\d+)?,\s*\d+,\s*(?:true|false)\],$/gm) ?? [];
  assert.equal(landmarkRows.length, 21, "intro should render 21 hand-landmark converging dots");

  const introCss = readFileSync(new URL("../components/ui/brand-intro.css", import.meta.url), "utf8");
  assert.match(introCss, /brand-intro-fallback\s+0\.5s\s+ease\s+9s/);
  assert.match(introCss, /brand-intro-brand-fallback\s+0\.3s\s+ease\s+9s/);
  assert.match(introCss, /brand-intro-aura/);
  assert.match(introCss, /brand-intro-word-sheen/);
  assert.match(introCss, /:root\[data-intro-reveal="home"\]/);
  assert.match(introCss, /:root\[data-intro="handoff"\] \.brand-handoff/);
  assert.doesNotMatch(introCss, /data-motion/);
  assert.match(introCss, /prefers-reduced-motion: reduce/);

  const globalsCss = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
  assert.match(globalsCss, /img\[data-reveal="waiting"\]/);
  assert.match(globalsCss, /img\[data-reveal="shown"\]/);
  assert.match(globalsCss, /blur\(8px\)/);
});

test("reduced motion skips splash on / and /dang-nhap while normal motion renders animated tagline under lockup", () => {
  // Reduced motion: splash is skipped on both "/" and signed-out "/dang-nhap" (VI & EN); signed-in handoff stays active.
  for (const pathname of ["/", "/en", "/dang-nhap", "/en/dang-nhap"]) {
    const boot = runBootstrap({ pathname, prefersReducedMotion: true });
    assert.equal(boot.dataset.intro, undefined, `reduced motion must skip splash on ${pathname}`);
    assert.equal(boot.session.size, 0, `reduced motion must not mark intro seen on ${pathname}`);
    assert.equal(consumeIntroForPath(pathname, createMemoryStorage(), true), null);
  }
  const signedInReduced = runBootstrap({
    pathname: "/dang-nhap",
    local: { "flutter.user_role": '"USER"' },
    prefersReducedMotion: true,
  });
  assert.equal(signedInReduced.dataset.intro, "handoff");

  // Normal motion: first visit activates splash on both "/" and "/dang-nhap".
  assert.equal(runBootstrap({ pathname: "/" }).dataset.intro, "home");
  assert.equal(runBootstrap({ pathname: "/dang-nhap" }).dataset.intro, "login");

  // Both routes pass dedicated splash i18n tagline strings into BrandIntro (independent of landing hero heading).
  const homePage = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
  const loginPage = readFileSync(new URL("./(auth)/dang-nhap/page.tsx", import.meta.url), "utf8");
  for (const pageSrc of [homePage, loginPage]) {
    assert.match(pageSrc, /introTaglineLead/);
    assert.match(pageSrc, /introTaglineAccent/);
    assert.match(pageSrc, /tagline=\{tagline\}/);
  }
  const viLanding = readFileSync(new URL("../messages/vi/landing.ts", import.meta.url), "utf8");
  const enLanding = readFileSync(new URL("../messages/en/landing.ts", import.meta.url), "utf8");
  assert.match(viLanding, /introTaglineLead:\s*"Kết nối giao tiếp,"/);
  assert.match(viLanding, /introTaglineAccent:\s*"xóa nhòa khoảng cách"/);
  assert.match(enLanding, /introTaglineLead:\s*"Connecting communication,"/);
  assert.match(enLanding, /introTaglineAccent:\s*"closing the gap"/);

  // BrandIntro renders the tagline under the lockup inside a vertical stage with staggered word spans.
  const introSrc = readFileSync(new URL("../components/ui/brand-intro.tsx", import.meta.url), "utf8");
  const lockupIdx = introSrc.indexOf('className="brand-intro-lockup"');
  const taglineIdx = introSrc.indexOf('className="brand-intro-tagline"');
  assert.ok(lockupIdx > -1 && taglineIdx > lockupIdx, "tagline must render below lockup in BrandIntro");
  assert.match(introSrc, /brand-intro-tagline-lead/);
  assert.match(introSrc, /brand-intro-tagline-accent/);
  assert.match(introSrc, /brand-intro-tagline-word/);
  assert.match(introSrc, /taglineWordStyle/);

  // CSS stacks lockup + tagline vertically, animates tagline words, hides splash under reduced motion (no dead tagline rule).
  const introCss = readFileSync(new URL("../components/ui/brand-intro.css", import.meta.url), "utf8");
  assert.match(introCss, /\.brand-intro-stage\s*\{[^}]*flex-direction:\s*column;/s);
  assert.match(introCss, /\.brand-intro-tagline-lead\s*\{\s*color:\s*var\(--ink\);/);
  assert.match(introCss, /\.brand-intro-tagline-accent\s*\{\s*color:\s*var\(--primary-hover\);/);
  assert.match(introCss, /\.brand-intro-tagline-word\s*\{[^}]*animation:\s*brand-intro-tagline-rise\b/s);
  assert.match(introCss, /@keyframes brand-intro-tagline-rise/);
  assert.match(introCss, /:root\[data-intro-stage="flight"\] \.brand-intro-tagline/);
  const mobileBlock = introCss.slice(introCss.indexOf("@media (max-width: 40rem)"), introCss.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(mobileBlock, /\.brand-intro-slide\s*\{[^}]*flex-direction:\s*column;[^}]*align-items:\s*center;/s);
  assert.match(mobileBlock, /\.brand-intro-word\s*\{[^}]*margin-left:\s*0;[^}]*text-align:\s*center;/s);
  assert.match(mobileBlock, /\.brand-intro-tagline\s*\{[^}]*flex-direction:\s*column;[^}]*align-items:\s*center;/s);
  const reducedMotionBlock = introCss.slice(introCss.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reducedMotionBlock, /:root\[data-intro\] \.brand-intro\s*\{\s*display:\s*none;/);
  assert.doesNotMatch(reducedMotionBlock, /\.brand-intro-tagline/);
});

test("INTRO2+INTROTAG timings stay within budget (+350ms tagline hold) and 1.0-1.4s signed-in hand-off", () => {
  assert.equal(INTRO_TIMINGS.assemblyMs, 1400);
  assert.equal(INTRO_TIMINGS.holdMs, 350);
  assert.equal(INTRO_TIMINGS.wordmarkStartMs, INTRO_TIMINGS.assemblyMs + INTRO_TIMINGS.holdMs);
  assert.equal(INTRO_TIMINGS.wordmarkMs, 900);
  assert.ok(INTRO_TIMINGS.taglineStartMs >= INTRO_TIMINGS.wordmarkStartMs);
  assert.ok(INTRO_TIMINGS.taglineHoldMs <= 400, "tagline extension must stay within +400ms budget");
  assert.equal(
    INTRO_TIMINGS.flipStartMs,
    INTRO_TIMINGS.wordmarkStartMs + INTRO_TIMINGS.wordmarkMs + INTRO_TIMINGS.taglineHoldMs,
  );
  assert.equal(INTRO_TIMINGS.flipDurationMs, 800);
  const totalMs = INTRO_TIMINGS.flipStartMs + INTRO_TIMINGS.flipDurationMs + INTRO_TIMINGS.veilFadeMs;
  assert.ok(totalMs >= 3700 && totalMs <= 4130, `Expected total intro ${totalMs}ms within 3700-4130ms`);
  assert.equal(INTRO_TIMINGS.fallbackSeconds, 9);
  assert.ok(INTRO_TIMINGS.handoffMs >= 1000 && INTRO_TIMINGS.handoffMs <= 1400);
});

test("signed-in /dang-nhap triggers branded hand-off without replaying full intro or flashing login form", () => {
  assert.equal(isOAuthCallbackSearch(""), false);
  assert.equal(isOAuthCallbackSearch("?returnTo=/app"), false);
  assert.equal(isOAuthCallbackSearch("?oauth=ok"), true);
  assert.equal(isOAuthCallbackSearch("?returnTo=/app&oauth=ok"), true);

  assert.equal(shouldPlayLoginHandoff("/dang-nhap", true), true);
  assert.equal(shouldPlayLoginHandoff("/dang-nhap", false), false);
  assert.equal(shouldPlayLoginHandoff("/dang-nhap", true, "?oauth=ok"), false);
  assert.equal(shouldPlayLoginHandoff("/", true), false);

  // First visit to /dang-nhap while signed in enters handoff and does not mark login intro seen.
  const signedInFirst = runBootstrap({
    pathname: "/dang-nhap",
    local: { "flutter.user_role": '"USER"' },
  });
  assert.equal(signedInFirst.dataset.intro, "handoff");
  assert.equal(signedInFirst.session.get(INTRO_KEYS.login), undefined);

  // Second visit while signed in still uses handoff (never replays full intro, never flashes form).
  const signedInRepeat = runBootstrap({
    pathname: "/dang-nhap",
    local: { "flutter.user_role": '"USER"' },
    session: { [INTRO_KEYS.login]: "1" },
  });
  assert.equal(signedInRepeat.dataset.intro, "handoff");

  // Reduced motion while signed in still sets handoff so CSS renders static handoff with zero form flash.
  const signedInReduced = runBootstrap({
    pathname: "/dang-nhap",
    local: { "flutter.user_role": '"USER"', "signvoice-motion": "reduce" },
    prefersReducedMotion: true,
  });
  assert.equal(signedInReduced.dataset.intro, "handoff");
  assert.equal(signedInReduced.dataset.motion, undefined);

  // OAuth callback bypasses handoff even if a stale role hint exists.
  const oauthCallback = runBootstrap({
    pathname: "/dang-nhap",
    search: "?oauth=ok",
    local: { "flutter.user_role": '"USER"' },
    session: { [INTRO_KEYS.login]: "1" },
  });
  assert.equal(oauthCallback.dataset.intro, undefined);

  // Signed-in user visiting "/" still gets normal first-visit home intro.
  const signedInHome = runBootstrap({
    pathname: "/",
    local: { "flutter.user_role": '"USER"' },
  });
  assert.equal(signedInHome.dataset.intro, "home");
});

test("tab-scoped display name hint binds strictly to active user_id and clears on sign-out", (t) => {
  const local = createMemoryStorage();
  const session = createMemoryStorage();
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { sessionStorage: session },
  });
  t.after(() => {
    if (prevWin) Object.defineProperty(globalThis, "window", prevWin);
    else Reflect.deleteProperty(globalThis, "window");
  });

  const userA = "a".repeat(24);
  const userB = "b".repeat(24);
  assert.equal(publishSession(local, { id: userA, role: "USER" }), true);
  rememberDisplayName(local, userA, "  Minh Anh  ", session);
  assert.equal(readDisplayNameHint(local, session), "Minh Anh");

  // Mismatched user id never reads another account's display name.
  local.setItem("flutter.user_id", JSON.stringify(userB));
  assert.equal(readDisplayNameHint(local, session), null);

  // Restore userA, then clearSessionHint wipes display name hint too.
  local.setItem("flutter.user_id", JSON.stringify(userA));
  assert.equal(readDisplayNameHint(local, session), "Minh Anh");
  clearSessionHint(local);
  assert.equal(readDisplayNameHint(local, session), null);

  // Direct clearDisplayNameHint clears safely.
  assert.equal(publishSession(local, { id: userA, role: "USER" }), true);
  rememberDisplayName(local, userA, "Lan", session);
  clearDisplayNameHint(session);
  assert.equal(readDisplayNameHint(local, session), null);
});
