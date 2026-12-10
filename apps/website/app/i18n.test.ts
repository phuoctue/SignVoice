import assert from "node:assert/strict";
import { test } from "node:test";
import "../scripts/next-test-imports.mjs";
import { localePath, parseLocale, pathLocale } from "../lib/i18n/types.ts";
import { formatDate, formatNumber } from "../lib/i18n/format.ts";
const { NextRequest } = await import("next/server.js");
const { default: proxy } = await import("../proxy.ts");

test("locale allowlist ignores browser language and invalid remembered preferences", () => {
  for (const value of [undefined, null, "", "EN", "en-US", "fr", "en;secret=x"]) assert.equal(parseLocale(value), "vi");
  assert.equal(parseLocale("en"), "en");
  assert.equal(parseLocale("vi"), "vi");
});

test("locale paths preserve queries and fragments and leave app URLs unprefixed", () => {
  assert.equal(localePath("/dang-nhap?returnTo=%2Fapp#form", "en"), "/en/dang-nhap?returnTo=%2Fapp#form");
  assert.equal(localePath("/en/tu-dien?search=x#results", "vi"), "/tu-dien?search=x#results");
  assert.equal(localePath("/", "en"), "/en");
  assert.equal(localePath("/en", "vi"), "/");
  assert.equal(localePath("/app/ho-so", "en"), "/app/ho-so");
  assert.equal(pathLocale("/english"), "vi");
  assert.equal(pathLocale("/en/dang-nhap"), "en");
  for (const path of ["//evil.test", "https://evil.test", "/en/app", "/%2f/evil", "/a/../b"]) assert.throws(() => localePath(path, "en"));
});

test("Next proxy defaults to VI, remembers only explicit root choice, and selects EN with the ingress nonce", () => {
  const first = proxy(new NextRequest("http://localhost/", { headers: { "Accept-Language": "en-US" } }));
  assert.equal(first.headers.get("location"), null);
  assert.equal(first.headers.get("x-middleware-request-x-next-intl-locale"), "vi");
  const remembered = proxy(new NextRequest("http://localhost/?from=logo", { headers: { cookie: "signvoice-locale=en" } }));
  assert.equal(remembered.headers.get("location"), "http://localhost/en?from=logo");
  const english = proxy(new NextRequest("http://localhost/en/dang-nhap?returnTo=%2Fapp", {
    headers: { host: "127.0.0.1", "x-nonce": "fixture-nonce", "Content-Security-Policy": "script-src 'nonce-fixture-nonce'" },
  }));
  assert.equal(english.headers.get("x-middleware-rewrite"), null);
  assert.equal(english.headers.get("x-middleware-request-x-next-intl-locale"), "en");
  assert.equal(english.headers.get("x-middleware-request-x-nonce"), "fixture-nonce");
  assert.equal(english.headers.get("link"), null);
  assert.equal(english.headers.get("set-cookie"), null);
  assert.equal(proxy(new NextRequest("http://localhost/en/app")).status, 404);
});

test("formatters use the selected locale and preserve explicit timezone", () => {
  assert.equal(formatNumber("vi", 1000), "1.000");
  assert.equal(formatNumber("en", 1000), "1,000");
  assert.equal(formatDate("en", new Date("2026-12-10T20:00:00Z"), { timeZone: "Asia/Ho_Chi_Minh", day: "numeric" }), "11");
});
