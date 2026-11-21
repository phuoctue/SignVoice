import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { notify } from "../lib/notify.ts";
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

test("app-ui.css skips Preflight and leaves globals.css untouched", () => {
  const appUiCss = readFileSync(new URL("./(app)/app-ui.css", import.meta.url), "utf8");
  const globalsCss = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
  assert.doesNotMatch(appUiCss, /preflight\.css/);
  assert.match(appUiCss, /tailwindcss\/theme\.css/);
  assert.match(appUiCss, /tailwindcss\/utilities\.css/);
  assert.doesNotMatch(globalsCss, /tailwindcss|app-ui\.css/);
});

test("app-shell uses Flutter Material SVG icons and Flutter account menu routes", () => {
  const appShell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(appShell, /signvoice-mark\.svg|lucide-react/);
  assert.match(appShell, /name="sign_language"/);
  for (const href of [
    "/legacy-web#/profile",
    "/legacy-web#/study-reminder",
    "/legacy-web#/S27",
    "/legacy-web#/S28",
  ]) {
    assert.ok(appShell.includes(`href="${href}"`), `missing ${href}`);
  }
});
