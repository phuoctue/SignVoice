import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { safeReturn, signedInDestination } from "../lib/auth-rules.ts";
import { nextRoute } from "../lib/legacy-routes.ts";
import { legacyRootScript } from "./legacy-root.ts";

const id = "0123456789abcdef01234567";
const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

function loadRoot(hash: string, oauthReturn: string | null = null) {
  const destinations: string[] = [];
  const location = { pathname: "/", hash, replace: (url: string) => destinations.push(url) };
  let onHashChange: ((event: { newURL: string }) => void) | undefined;
  runInNewContext(legacyRootScript, {
    location,
    URL,
    URLSearchParams,
    sessionStorage: { getItem: (key: string) => key === "signvoice.next-oauth-return" ? oauthReturn : null },
    addEventListener: (event: string, callback: (event: { newURL: string }) => void) => {
      assert.equal(event, "hashchange");
      onHashChange = callback;
    },
  });
  return { destinations, location, onHashChange };
}

const login = (returnTo: string) => `/dang-nhap?${new URLSearchParams({ returnTo })}`;

test("opens public Flutter links on their Next pages", () => {
  for (const [hash, destination] of [
    ["#/home", "/"], ["#S01", "/"], ["#/login", "/dang-nhap"], ["#S05", "/dang-nhap"], ["#/S05", "/dang-nhap"],
    ["#/register", "/dang-ky"], ["#/forgot-password", "/quen-mat-khau"],
    ["#/dictionary", "/tu-dien"], ["#/dictionary/browse", "/tu-dien"], ["#/dictionary/browse?search=x", "/tu-dien"],
    [`#/dictionary/${id.toUpperCase()}`, `/tu-dien/${id}`],
    ["#/login?returnTo=S25", login("/S25")], [`#/login?returnTo=%2Fconversations%2F${id}`, login(`/conversations/${id}`)],
    ["#/register?returnTo=/profile", "/dang-ky?returnTo=%2Fprofile"],
    [`#/collections/shared/${code}`, `/bo-suu-tap/chia-se/${code}`], [`#/collections/shared/${code}?source=share`, `/bo-suu-tap/chia-se/${code}`],
    [`#/login?returnTo=/collections/shared/${code}`, login(`/collections/shared/${code}`)],
    ["#/forgot-password?returnTo=/profile", "/quen-mat-khau"],
  ]) assert.deepEqual(loadRoot(hash).destinations, [destination], hash);
});

test("sends account links through sign-in with a return the server maps to Next", () => {
  for (const [hash, returnTo, destination] of [
    ["#/profile", "/profile", "/app/ho-so"], ["#S30", "/S30", "/app/ho-so/quyen-rieng-tu"],
    ["#/dashboard", "/dashboard", "/app"], ["#/learn?tab=2", "/learn?tab=2", "/app/tu-dien/bo-suu-tap"],
    [`#/learn/topic/${id}?study=1`, `/learn/topic/${id}?study=1`, `/app/tu-dien/chu-de/${id}?study=1`],
    [`#/learn/history?entryId=${id}`, `/learn/history?entryId=${id}`, `/app/tu-dien/lich-su-hoc-tap?entryId=${id}`],
    [`#/collections/${id}/add`, `/collections/${id}/add`, `/app/tu-dien/bo-suu-tap/${id}/them`],
    [`#/admin/collections/${id}`, `/admin/collections/${id}`, `/app/quan-tri/bo-suu-tap/${id}`],
  ]) {
    assert.deepEqual(loadRoot(hash).destinations, [login(returnTo)], hash);
    assert.equal(signedInDestination(returnTo), destination);
  }
});

test("never copies an unexpected fragment into a request", () => {
  const token = "a".repeat(64);
  for (const hash of [`#/reset/${token}`, `#/reset-password/${token}`, `#/profile?token=${token}`, `#/x?access_token=${token}`, `#/${token}`,
    "#/<script>", "#/profile/%2e%2e", "#/profile/../x", "#/profile//x", "#/https://external.invalid", "#/a/b/c/d/e/f",
    `#/collections/shared/${code}0`, `#/collections/shared/${code.toUpperCase()}`, `#/collections/shared/${code}/`, `#/login?returnTo=${token}`, "#/login?returnTo=//external.invalid", "#/login?returnTo=https://external.invalid",
    "#/login?returnTo=/profile?token=1", "#/constructor/__proto__"]) {
    const [destination] = loadRoot(hash).destinations;
    assert.match(destination, /^\/(?:dang-nhap(?:\?returnTo=%2F(?:[a-z]{1,16}|%2F){1,4})?)?$/, hash);
    assert.ok(!destination.includes(token) && !destination.includes("external") && !destination.includes(code), hash);
  }
});

test("routes reset links to the Next page keeping the token only in the fragment", () => {
  const token = "a".repeat(64);
  assert.deepEqual(loadRoot(`#/reset-password?token=${token}`).destinations, [`/dat-lai-mat-khau#token=${token}`]);
  assert.deepEqual(loadRoot("#/reset-password?token=bad").destinations, ["/dat-lai-mat-khau"]);
  assert.deepEqual(loadRoot("#/reset-password").destinations, ["/dat-lai-mat-khau"]);
});

test("leaves normal landing anchors on the public shell", () => {
  for (const hash of ["", "#about", "#//external.example", "#/\\external.example", "#S05-extra"]) {
    assert.deepEqual(loadRoot(hash).destinations, []);
  }
});

test("completes only OAuth callbacks started in this tab", () => {
  assert.deepEqual(loadRoot("#/oauth-complete", "").destinations, ["/dang-nhap?oauth="]);
  assert.deepEqual(loadRoot("#/oauth-complete?error=OAUTH_CANCELLED&returnTo=//external.example", "/app/tu-dien").destinations,
    ["/dang-nhap?oauth=OAUTH_CANCELLED&returnTo=%2Fapp%2Ftu-dien"]);
  assert.deepEqual(loadRoot("#/oauth-complete").destinations, ["/dang-nhap"]);
  assert.deepEqual(loadRoot("#/oauth-complete?error=<script>").destinations, ["/dang-nhap"]);
});

test("forwards hash changes while the root shell is already open", () => {
  const { destinations, location, onHashChange } = loadRoot("");
  assert.ok(onHashChange);
  location.hash = "#S05";
  const event = { newURL: "https://signvoice.test/#S05" };
  onHashChange(event);
  location.pathname = "/tu-dien";
  onHashChange(event);
  assert.deepEqual(destinations, ["/dang-nhap"]);
});

test("forwards an old reset link when hydration clears the hash before hashchange", () => {
  const { destinations, onHashChange } = loadRoot("");
  assert.ok(onHashChange);
  const token = "a".repeat(64);
  onHashChange({ newURL: `https://signvoice.test/#/reset-password?token=${token}` });
  assert.deepEqual(destinations, [`/dat-lai-mat-khau#token=${token}`]);
});

test("every mapped Flutter route lands on an allowlisted Next path and look-alikes do not", () => {
  for (const route of ["/learn?tab=1", "/learn?tab=0", "/learn", "/S10", "/S15", "/S20", "/S24", "/S27", "/S28", "/S29", "/S31", "/study-reminder",
    "/notifications", "/staff", "/staff/content", "/admin/content", "/staff/users", "/admin/users", "/admin/roles", "/admin/dictionary",
    "/admin/categories", "/admin/sessions", "/admin/collections", "/collections/discover", "/learn/personal", "/learn/insights", "/change-password",
    `/staff/content/${id}`, `/staff/users/${id}`, `/learn/quiz/${id}`, `/collections/save/${id}`, `/collections/${id}/personal`, `/dictionary/${id}`]) {
    const target = nextRoute(route);
    assert.ok(target, route);
    assert.equal(safeReturn(route), target);
    assert.equal(safeReturn(target), target, "a mapped return is stable");
  }
  for (const route of ["/profile/", "/profile?x=1", "/profile#x", "/profile\n", "profile", "//profile", "/learn?tab=3", "/learn?tab=1&tab=2",
    `/collections/shared/${code.toUpperCase()}`, `/collections/shared/${code}/x`, `/conversations/${id}\n`, `/conversations/${id}0`, "/admin/other",
    `/staff/content/${id}/x`, `/learn/topic/${id}?study=0`, "/oauth-complete", "/reset-password", "/constructor", "/legacy-web"]) {
    assert.equal(nextRoute(route), undefined, route);
    assert.equal(safeReturn(route), undefined, route);
  }
});

test("no product source or launcher links to the Flutter web bridge", () => {
  const root = join(import.meta.dirname, "../../..");
  // The bridge itself stays until Flutter web is removed; nothing else may point at it.
  const allowed = new Set(["backend/src/config/env.ts"]);
  const found: string[] = [];
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) { if (![".next", "node_modules"].includes(entry.name)) visit(file); }
      else if (/\.(?:tsx?|mjs|cjs|css|ps1)$/.test(entry.name) && !/\.test\.(?:ts|mjs)$/.test(entry.name) &&
          /legacy-web/i.test(readFileSync(file, "utf8"))) found.push(relative(root, file).split(sep).join("/"));
    }
  };
  for (const directory of ["apps/website/app", "apps/website/components", "apps/website/lib", "apps/website/scripts", "apps/website/e2e", "backend/src", "scripts"]) {
    visit(join(root, directory));
  }
  assert.deepEqual(found.filter((file) => !allowed.has(file)), []);
});
