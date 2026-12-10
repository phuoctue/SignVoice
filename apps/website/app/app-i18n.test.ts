import assert from "node:assert/strict";
import { test } from "node:test";
import "../scripts/next-test-imports.mjs";
import { localePath } from "../lib/i18n/types.ts";
import { safeReturn, signedInDestination, authUrl } from "../lib/auth-rules.ts";
import { appErrorMessage } from "../lib/i18n/errors.ts";
const { NextRequest } = await import("next/server.js");
const { default: proxy } = await import("../proxy.ts");

test("English app destinations retain locale and the return allowlist", () => {
  assert.equal(localePath("/app/ho-so?muc=giao-dien#language", "en"), "/en/app/ho-so?muc=giao-dien#language");
  assert.equal(localePath("/en/app/ho-so", "vi"), "/app/ho-so");
  assert.equal(safeReturn("/en/app/ho-so"), "/en/app/ho-so");
  assert.equal(signedInDestination(undefined, "en"), "/en/app");
  assert.equal(signedInDestination("/app/hoi-thoai", "en"), "/en/app/hoi-thoai");
  assert.match(authUrl("login", "/en/app/ho-so"), /^\/en\/dang-nhap\?/);
  for (const path of ["/en/app/../ho-so", "/en/app//ho-so", "/en/app/%2f%2fevil", "/en/app/not-a-route", "//evil.test/app"]) assert.equal(safeReturn(path), undefined);
});

test("known API codes are localized and unknown server text never reaches the UI", () => {
  assert.equal(appErrorMessage({ code: "PASSWORD_PROOF_INVALID", status: 400 }, "en"), "Your current password is incorrect.");
  assert.equal(appErrorMessage({ code: "AUTH_EMAIL_ALREADY_EXISTS" }, "vi"), "Email này đã được sử dụng.");
  assert.equal(appErrorMessage({ code: "UNKNOWN", message: "mongodb://private" }, "en"), "Unable to complete the request. Please try again.");
  assert.equal(appErrorMessage({ status: 429 }, "en"), "Too many requests. Please wait and try again.");
});

test("Next accepts both app prefixes with the same nonce and explicit URL locale", () => {
  for (const [path, locale] of [["/app/ho-so", "vi"], ["/en/app/ho-so", "en"]]) {
    const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { "x-nonce": "app-nonce", cookie: "signvoice-locale=en" } }));
    assert.notEqual(response.status, 404);
    assert.equal(response.headers.get("x-middleware-request-x-next-intl-locale"), locale);
    assert.equal(response.headers.get("x-middleware-request-x-nonce"), "app-nonce");
  }
});
