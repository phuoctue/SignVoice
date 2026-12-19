import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hasHeaderFavoritesAction } from "../lib/app-routes.ts";
import { publishSession } from "../lib/auth-session.ts";
import { clearDisplayPrefs, parseFontSize } from "../lib/display-prefs.ts";
import { connectToaster, notify, onToastWaiting } from "../lib/notify.ts";
import { cn } from "../lib/ui-utils.ts";

test("cn merges conflicting Tailwind classes cleanly", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", false && "hidden", undefined, "font-semibold"), "text-sm font-semibold");
});

test("notify exposes typed variants for success, error, info, and warning", () => {
  assert.equal(typeof notify, "function");
  for (const kind of ["success", "error", "info", "warning"] as const) {
    assert.equal(typeof notify[kind], "function");
  }
});

test("toasts raised before the toaster loads wake it and arrive once, in order", () => {
  const shown: string[] = [];
  let woken = 0;
  notify.error("một");
  const stop = onToastWaiting(() => { woken++; });
  notify.info("hai");
  assert.equal(woken, 2);
  const disconnect = connectToaster((kind, message) => { shown.push(`${kind} ${message}`); });
  notify.success("ba");
  assert.deepEqual(shown, ["error một", "info hai", "success ba"]);
  assert.equal(woken, 2);
  disconnect();
  stop();
});

test("app-ui.css skips Preflight and leaves globals.css untouched", () => {
  const appUiCss = readFileSync(new URL("./(app)/app-ui.css", import.meta.url), "utf8");
  const globalsCss = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
  assert.doesNotMatch(appUiCss, /preflight\.css/);
  assert.match(appUiCss, /tailwindcss\/theme\.css/);
  assert.match(appUiCss, /tailwindcss\/utilities\.css/);
  assert.doesNotMatch(globalsCss, /tailwindcss|app-ui\.css/);
});

test("the account menu keeps its settings routes", () => {
  const accountMenu = readFileSync(new URL("../components/app-account-menu.tsx", import.meta.url), "utf8");
  for (const href of [
    "/app/ho-so/giong-doc",
    "/app/ho-so/giao-dien",
  ]) {
    assert.ok(accountMenu.includes(`href="${href}"`), `missing ${href}`);
  }
});

test("layout inline themeScript applies allowlisted font-size and ignores legacy high-contrast before first paint", () => {
  const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /signvoice-font-size/);
  assert.match(layout, /size >= 12 && size <= 24/);
  assert.match(layout, /--app-font-scale/);
  assert.match(layout, /delete root\.dataset\.contrast/);
  assert.match(layout, /removeItem\("signvoice-contrast"\)/);
  assert.doesNotMatch(layout, /dataset\.contrast\s*=\s*"high"/);
  assert.match(layout, /<script nonce=\{nonce\} dangerouslySetInnerHTML=\{\{ __html: themeScript \}\} \/>/);
});

test("display-prefs parses allowlisted font sizes and clears user display prefs including theme on logout", () => {
  assert.equal(parseFontSize("20"), 20);
  assert.equal(parseFontSize("12"), 12);
  assert.equal(parseFontSize("24"), 24);
  for (const bad of [null, "", "11", "25", "NaN", "20px", "0x14", "1e2", "20;color:red"]) {
    assert.equal(parseFontSize(bad), null);
  }
  const entries = new Map<string, string>([
    ["signvoice-font-size", "20"],
    ["signvoice-contrast", "high"],
    ["signvoice-theme", "dark"],
    ["signvoice-appearance-theme", "sen-hong"],
    ["signvoice-theme-resolved", "cached"],
    ["signvoice-bg-motion", "0"],
  ]);
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  clearDisplayPrefs(store);
  assert.equal(entries.has("signvoice-font-size"), false);
  assert.equal(entries.has("signvoice-contrast"), false);
  assert.equal(entries.size, 0);

  entries.set("signvoice-theme", "dark");
  entries.set("signvoice-font-size", "22");
  entries.set("signvoice-contrast", "high");
  assert.equal(publishSession(store, { id: "a".repeat(24), role: "USER" }), true);
  assert.equal(entries.has("signvoice-font-size"), false);
  assert.equal(entries.has("signvoice-contrast"), false);
  assert.equal(entries.has("signvoice-theme"), false);
});

test("headers keep the dictionary link beside the bell and leave the theme to the appearance settings", () => {
  for (const file of ["../components/app-shell.tsx", "./(app)/app/quan-tri/admin-shell.tsx"]) {
    const shell = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(shell, /<AppDictionaryLink \/>\s*<NotificationBell \/>/);
    assert.doesNotMatch(shell, /theme-toggle|ThemeToggle/);
  }
});

test("learning navigation uses a graduation cap and keeps the dictionary shortcut", () => {
  const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /dictionary: GraduationCap/);
  assert.match(shell, /href=\{dictionary\} className=\{breadcrumbLink\}>\{t\("learning"\)\}<\/AppLink>/);
  assert.match(shell, /dictionaryLabel = "Khám phá từ điển"/);
  assert.match(shell, /<BookOpen size=\{20\} aria-hidden="true" \/>/);
});

test("session preview never reads account data", () => {
  const preview = readFileSync(new URL("../components/app-session-preview.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(preview, /useAppAccount|useContext|localStorage|sessionStorage|fetch\(|request\(/);
});

test("list skeletons expose visually hidden loading status outside aria-hidden", () => {
  const appSkeleton = readFileSync(new URL("../components/ui-app/list-skeleton.tsx", import.meta.url), "utf8");
  const dictSkeleton = readFileSync(new URL("./(app)/app/tu-dien/list-skeleton.tsx", import.meta.url), "utf8");
  for (const src of [appSkeleton, dictSkeleton]) {
    assert.match(src, /className="sr-only" role="status"/);
    assert.match(src, /Đang tải…|t\("loading"\)/);
    assert.match(src, /aria-hidden="true"/);
  }
});

test("app header language switch appears on every /app page except learning hub pages showing favorites", () => {
  for (const path of [
    "/app/tu-dien",
    "/en/app/tu-dien",
    "/app/tu-dien/dang-hoc",
    "/en/app/tu-dien/dang-hoc",
    "/app/tu-dien/kham-pha",
    "/en/app/tu-dien/kham-pha",
  ]) {
    assert.equal(hasHeaderFavoritesAction(path), true, `expected favorites exception for ${path}`);
  }
  for (const path of [
    "/app",
    "/en/app",
    "/app/tu-dien/so-loi",
    "/en/app/tu-dien/so-loi",
    "/app/tu-dien/on-tap",
    "/app/tu-dien/on-tap/hom-nay",
    "/app/hoi-thoai",
    "/app/giao-tiep",
    "/app/ho-so",
    "/app/thong-bao",
    "/app/phan-thuong",
    "/app/quan-tri",
  ]) {
    assert.equal(hasHeaderFavoritesAction(path), false, `expected EN/VI switch for ${path}`);
  }

  const switchSrc = readFileSync(new URL("../components/app-language-switch.tsx", import.meta.url), "utf8");
  assert.match(switchSrc, /useLocalePreferences/);
  // One toggle button: shows the current language and switches to the other one.
  assert.match(switchSrc, /<button\b/);
  assert.doesNotMatch(switchSrc, /<fieldset\b/);
  assert.match(switchSrc, /t\("headerLanguageSwitchLabel"\)/);
  assert.match(switchSrc, /lang=\{locale\}/);
  assert.match(switchSrc, /switchLocale\(next\)/);
  assert.match(switchSrc, /en: \{ short: "EN"/);
  assert.match(switchSrc, /vi: \{ short: "VI"/);

  const shellSrc = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  assert.match(shellSrc, /hasHeaderFavoritesAction\(path\)/);
  assert.match(shellSrc, /<AppLanguageSwitch \/>/);
  assert.match(shellSrc, /<AppLanguageSwitch \/>[\s\S]*?<AppDictionaryLink \/>/);

  const adminSrc = readFileSync(new URL("./(app)/app/quan-tri/admin-shell.tsx", import.meta.url), "utf8");
  assert.match(adminSrc, /<AppLanguageSwitch \/>\s*<AppDictionaryLink \/>/);

  const accountMenuSrc = readFileSync(new URL("../components/app-account-menu.tsx", import.meta.url), "utf8");
  assert.match(accountMenuSrc, /app-account-lang-overflow/);
  assert.match(accountMenuSrc, /<AppLanguageSwitch\b/);
});

test("app header has no refresh icon button and pages keep in-page refresh affordances on desktop and mobile", () => {
  const learnControls = readFileSync(new URL("./(app)/app/tu-dien/learn-controls.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(learnControls, /AppHeaderContent[^>]*actions=/);
  assert.doesNotMatch(learnControls, /hub-refresh-mobile|learn-refresh-all/);
  assert.match(learnControls, /className="hub-toolbar"/);

  const hoiThoai = readFileSync(new URL("./(app)/app/hoi-thoai/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(hoiThoai, /hub-refresh-mobile/);
  assert.match(hoiThoai, /data-testid="conversations-refresh"/);

  const discover = readFileSync(new URL("./(app)/app/tu-dien/bo-suu-tap/collection-discover.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(discover, /hub-refresh-mobile/);
  assert.match(discover, /data-testid="collection-discover-refresh"/);

  for (const pageFile of [
    "./(app)/app/thong-bao/page.tsx",
    "./(app)/app/tu-dien/on-tap/review-quiz.tsx",
    "./(app)/app/tu-dien/chu-de/[id]/page.tsx",
    "./(app)/app/tu-dien/chu-de/[id]/cau/sentence-unit-screen.tsx",
  ]) {
    const src = readFileSync(new URL(pageFile, import.meta.url), "utf8");
    assert.match(src, /<LearningRefresh\b/);
    assert.doesNotMatch(src, /<LearningRefresh\b[^>]*toolbar=\{false\}/);
  }

  const hubCss = readFileSync(new URL("./(app)/app/tu-dien/learning-hub.css", import.meta.url), "utf8");
  assert.doesNotMatch(hubCss, /\.hub-toolbar\s*\{\s*display:\s*none;/);
  assert.doesNotMatch(hubCss, /learn-refresh-all/);

  const hoiThoaiCss = readFileSync(new URL("./(app)/app/hoi-thoai/hoi-thoai.css", import.meta.url), "utf8");
  assert.doesNotMatch(hoiThoaiCss, /\.conv-toolbar,\s*\.conv-table-card\s*\{\s*display:\s*none;/);

  const collectionCss = readFileSync(new URL("./(app)/app/tu-dien/bo-suu-tap/collection-detail.css", import.meta.url), "utf8");
  assert.doesNotMatch(collectionCss, /\.collection-discover-refresh[^{]*\{\s*display:\s*none;/);
});

test("webshell layout, profile order, always-on contrast without thick borders, and compact public collections", () => {
  const homeSrc = readFileSync(new URL("./(app)/app/home-page.tsx", import.meta.url), "utf8");
  const mobileBlock = homeSrc.slice(homeSrc.indexOf("function MobileGreeting("));
  assert.ok(
    mobileBlock.indexOf('data-testid="home-features"') > -1 &&
    mobileBlock.indexOf('data-testid="home-features"') < mobileBlock.indexOf('className="home-review-mobile-slot"'),
    "mobile Home should render communication shortcuts above learning/goal cards",
  );

  const profileSrc = readFileSync(new URL("./(app)/app/ho-so/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(profileSrc, /ClassroomEntry|Lớp của tôi|Học ngoại tuyến/);
  assert.match(profileSrc, /<FirstRunReset \/>/);
  assert.match(profileSrc, /Chế độ tối, cỡ chữ và ngôn ngữ/);

  const appearanceSrc = readFileSync(new URL("./(app)/app/ho-so/panels/appearance-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(appearanceSrc, /high-contrast|highContrast/);

  const tokensCss = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  const appUiCss = readFileSync(new URL("./(app)/app-ui.css", import.meta.url), "utf8");
  assert.doesNotMatch(tokensCss, /data-contrast="high"/);
  assert.doesNotMatch(appUiCss, /data-contrast="high"/);

  const discoverSrc = readFileSync(new URL("./(app)/app/tu-dien/bo-suu-tap/collection-discover.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(discoverSrc, /<select\b|publicCollectionsIntro/);
  assert.match(discoverSrc, /data-testid="collection-discover-sort"/);
  assert.match(discoverSrc, /aria-label=\{t\("refreshPublicCollections"\)\}/);
  assert.match(discoverSrc, /option !== sort/);

  const homeCss = readFileSync(new URL("./(app)/app/home.css", import.meta.url), "utf8");
  const subBlock = homeCss.slice(homeCss.indexOf(".home-feature-sub {"), homeCss.indexOf(".home-feature-arrow {"));
  assert.doesNotMatch(subBlock, /line-clamp/);

  const collectionCss = readFileSync(new URL("./(app)/app/tu-dien/bo-suu-tap/collection-detail.css", import.meta.url), "utf8");
  const sortBtnBlock = collectionCss.slice(
    collectionCss.indexOf(".collection-discover fieldset.collection-discover-sort .collection-sort-btn {"),
    collectionCss.indexOf(".collection-discover fieldset.collection-discover-sort .collection-sort-btn[aria-pressed=\"true\"]"),
  );
  assert.match(sortBtnBlock, /min-height:\s*48px;/);
  const refreshBlock = collectionCss.slice(
    collectionCss.indexOf(".collection-discover-refresh {"),
    collectionCss.indexOf(".collection-discover-refresh:hover"),
  );
  assert.match(refreshBlock, /min-width:\s*48px;/);
  assert.match(refreshBlock, /min-height:\s*48px;/);
  assert.match(collectionCss, /\.collection-discover fieldset\.collection-discover-topics button \{[^}]*min-height:\s*48px;/);
});
