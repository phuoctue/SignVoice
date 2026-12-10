import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { createTranslator } from "use-intl/core";
import { oauthProviders } from "../lib/auth-api.ts";
import enAuth from "../messages/en/auth.ts";
import viAuth from "../messages/vi/auth.ts";

const websiteDir = path.resolve(import.meta.dirname, "..");

test("Google availability works without a retired provider flag", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ success: true, data: { google: true } })));
  assert.deepEqual(await oauthProviders(new AbortController().signal), { google: true });
});

test("Google auth CTA is a full-width secondary button with visible label and unavailable note in VI and EN", () => {
  const authShell = fs.readFileSync(path.join(websiteDir, "components/auth-shell.tsx"), "utf8");
  const authCss = fs.readFileSync(path.join(websiteDir, "app/(auth)/auth.css"), "utf8");

  assert.match(authShell, /className="button secondary auth-provider-btn"/);
  assert.match(authShell, /<GoogleMark \/>\s*<span>\{googleLabel\}<\/span>/);
  assert.match(authShell, /showGoogleNote = providers\?\.google === false \|\| providerError/);
  assert.match(authShell, /aria-describedby=\{showGoogleNote \? "auth-google-unavailable" : undefined\}/);
  assert.match(authShell, /id="auth-google-unavailable"/);
  assert.equal(authShell.includes("auth-provider-row"), false);
  assert.equal(authShell.includes("auth-provider-item"), false);

  assert.match(authCss, /\.button\.auth-provider-btn\s*\{[^}]*width:\s*100%/s);
  assert.match(authCss, /\.button\.auth-provider-btn:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--focus\)/s);
  assert.match(authCss, /\.button\.auth-provider-btn:disabled/);
  assert.equal(authCss.includes("repeat(2, 54px)"), false);
  assert.equal(authCss.includes("width: 54px"), false);

  const viT = createTranslator({ locale: "vi", messages: viAuth });
  const enT = createTranslator({ locale: "en", messages: enAuth });
  assert.equal(viT("continueWithProvider", { provider: "Google" }), "Tiếp tục với Google");
  assert.equal(enT("continueWithProvider", { provider: "Google" }), "Continue with Google");
  assert.match(viT("providerLoadError"), /tạm thời chưa sẵn sàng/i);
  assert.match(enT("providerLoadError"), /temporarily unavailable/i);
});
