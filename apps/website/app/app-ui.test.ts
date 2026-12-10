import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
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

test("layout inline themeScript applies allowlisted font-size and high-contrast before first paint", () => {
  const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /signvoice-font-size/);
  assert.match(layout, /size >= 12 && size <= 24/);
  assert.match(layout, /--app-font-scale/);
  assert.match(layout, /signvoice-contrast.*===.*"high"/);
  assert.match(layout, /<script nonce=\{nonce\} dangerouslySetInnerHTML=\{\{ __html: themeScript \}\} \/>/);
});

test("display-prefs parses allowlisted font sizes and clears user display prefs while keeping theme", () => {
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
  ]);
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  clearDisplayPrefs(store);
  assert.equal(entries.has("signvoice-font-size"), false);
  assert.equal(entries.has("signvoice-contrast"), false);
  assert.equal(entries.get("signvoice-theme"), "dark");

  entries.set("signvoice-font-size", "22");
  entries.set("signvoice-contrast", "high");
  assert.equal(publishSession(store, { id: "a".repeat(24), role: "USER" }), true);
  assert.equal(entries.has("signvoice-font-size"), false);
  assert.equal(entries.has("signvoice-contrast"), false);
  assert.equal(entries.get("signvoice-theme"), "dark");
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
