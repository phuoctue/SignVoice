import assert from "node:assert/strict";
import { test } from "node:test";
import "../scripts/next-test-imports.mjs";
import { localePath } from "../lib/i18n/types.ts";
import { safeReturn, signedInDestination, authUrl } from "../lib/auth-rules.ts";
import { appErrorMessage } from "../lib/i18n/errors.ts";
const { NextRequest } = await import("next/server.js");
const { default: proxy } = await import("../proxy.ts");
const { default: requestConfig } = await import("../lib/i18n/request.ts");
const { getAppMessages } = await import("../lib/i18n/server.ts");

test("public request catalogs exclude app namespaces and app layouts can load them in either locale", async () => {
  for (const locale of ["vi", "en"] as const) {
    const config = await requestConfig({ requestLocale: Promise.resolve(locale) });
    assert.deepEqual(Object.keys(config.messages ?? {}).sort(), ["auth", "dictionary", "landing", "shell"]);
    const messages = await getAppMessages(locale);
    assert.equal(messages.app.profile, locale === "en" ? "Profile" : "Cá nhân");
    assert.equal(messages.errors.expired, locale === "en" ? "Your session has expired. Please sign in again." : "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }
});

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

test("backend authentication and deletion codes have safe, specific messages in both locales", () => {
  for (const locale of ["vi", "en"] as const) {
    for (const code of ["AUTH_SESSION_INVALID", "AUTH_TOKEN_INVALID", "AUTH_TOKEN_MISSING", "AUTH_TOKEN_EXPIRED"]) {
      assert.equal(appErrorMessage({ code }, locale), appErrorMessage({ status: 401 }, locale));
    }
    assert.equal(appErrorMessage({ code: "AUTH_FORBIDDEN" }, locale), appErrorMessage({ status: 403 }, locale));
    assert.match(appErrorMessage({ code: "AUTH_GUEST_RESTRICTED" }, locale), locale === "en" ? /personal account/ : /tài khoản cá nhân/);
    assert.match(appErrorMessage({ code: "ACCOUNT_DELETION_PENDING", status: 423 }, locale), locale === "en" ? /pending permanent deletion/ : /chờ xóa vĩnh viễn/);
  }
});

test("Next accepts both app prefixes with the same nonce and explicit URL locale", () => {
  for (const [path, locale] of [["/app/ho-so", "vi"], ["/en/app/ho-so", "en"]]) {
    const response = proxy(new NextRequest(`http://localhost${path}`, { headers: { "x-nonce": "app-nonce", cookie: "signvoice-locale=en" } }));
    assert.notEqual(response.status, 404);
    assert.equal(response.headers.get("x-middleware-request-x-next-intl-locale"), locale);
    assert.equal(response.headers.get("x-middleware-request-x-nonce"), "app-nonce");
  }
});
