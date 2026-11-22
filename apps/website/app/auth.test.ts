import assert from "node:assert/strict";
import { test } from "node:test";
import { authMessage, authUrl, legacyDestination, signedInDestination, validateAuth } from "../lib/auth-rules.ts";
import { clearSessionHint, finishGuestOperation, guestOperation, publishSession } from "../lib/auth-session.ts";

const form = { email: " A+b@Example.COM ", password: "longpass1", displayName: " Tên ", confirmation: "longpass1", accepted: true };
const memory = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
};

test("validates each backend operation and keeps the password untrimmed", () => {
  assert.deepEqual(validateAuth("register", { ...form, password: " longpass1 ", confirmation: " longpass1 " }), {
    body: { email: "a+b@example.com", password: " longpass1 ", displayName: "Tên", requireLogin: true },
  });
  assert.deepEqual(validateAuth("login", { ...form, password: " " }), { body: { email: "a+b@example.com", password: " " } });
  assert.deepEqual(validateAuth("forgot", form), { body: { email: "a+b@example.com" } });
  for (const email of [".a@example.com", "a..b@example.com", "a@example.c", "a@example", "a@K.example"]) {
    assert.ok("errors" in validateAuth("forgot", { ...form, email }));
  }
  for (const password of ["12345678", "password", "p1", `${"A".repeat(128)}1`]) {
    assert.ok("errors" in validateAuth("register", { ...form, password, confirmation: password }));
  }
  assert.ok("errors" in validateAuth("register", { ...form, displayName: "x", accepted: false, confirmation: "" }));
});

test("allowlists known Flutter destinations and replaces invalid ones with dashboard", () => {
  const shared = `/collections/shared/${"a".repeat(32)}`;
  assert.equal(legacyDestination(shared), `/legacy-web#${shared}`);
  assert.equal(authUrl("register", "/profile"), "/dang-ky?returnTo=%2Fprofile");
  assert.equal(authUrl("login", "/app"), "/dang-nhap?returnTo=%2Fapp");
  assert.equal(legacyDestination("/app"), "/legacy-web#/dashboard");
  for (const input of ["//external.invalid", "/\\external.invalid", "/%2f%2fexternal.invalid", "/profile?r=//external.invalid",
    "javascript:alert(1)", "https://local.invalid/profile", ["/profile", "/dashboard"], "/profile\n", "/admin/users", "/oauth-complete",
    "/app/", "/app/unknown", "/app?returnTo=/profile", "/app#fragment"]) {
    assert.equal(legacyDestination(input), "/legacy-web#/dashboard");
    assert.equal(authUrl("login", input), "/dang-nhap");
    assert.equal(signedInDestination(input), "/app");
  }
});

test("sends signed-in users to Next Home or an allowlisted Flutter screen", () => {
  for (const input of [undefined, "/app", "/dashboard", "/home"]) {
    assert.equal(signedInDestination(input), "/app");
  }
  for (const path of ["/dictionary", "/learn", "/profile", "/collections", `/collections/shared/${"a".repeat(32)}`]) {
    assert.equal(signedInDestination(path), `/legacy-web#${path}`);
  }
  assert.equal(authUrl("login", "/home"), "/dang-nhap");
});

test("maps rate limiting, lockout and invalid credentials without exposing upstream messages", () => {
  assert.match(authMessage("login", 429, "UNRECOGNIZED", "43"), /43 giây/);
  assert.match(authMessage("login", 423), /khóa/);
  assert.match(authMessage("login", 401, "AUTH_INVALID_CREDENTIALS"), /không đúng/);
  assert.match(authMessage("register", 409, "AUTH_EMAIL_ALREADY_EXISTS"), /đã được sử dụng/);
  assert.equal(authMessage("forgot", 500, "upstream private detail"), authMessage("forgot", 500));
  assert.doesNotMatch(authMessage("login", 429, undefined, "<script>"), /script/);
});

test("publishes only the Flutter JSON hints after validating server metadata", () => {
  const store = memory();
  assert.equal(publishSession(store, { id: "a".repeat(24), role: "staff", tokens: { accessToken: "test-value" } }), true);
  assert.deepEqual([...store.entries], [["flutter.user_id", JSON.stringify("a".repeat(24))], ["flutter.user_role", '"STAFF"']]);
  assert.equal(publishSession(store, { id: "broken", role: "admin" }), false);
  assert.equal(store.entries.size, 0);
  publishSession(store, { id: "a".repeat(24), role: "staff" });
  clearSessionHint(store);
  assert.equal(store.entries.size, 0);
});

test("removes partial restoration hints when writing the role fails", () => {
  const store = memory();
  assert.equal(publishSession({ ...store, setItem: (key, value) => {
    if (key === "flutter.user_role") throw new Error("storage blocked");
    store.setItem(key, value);
  } }, { id: "a".repeat(24), role: "USER" }), false);
  assert.equal(store.entries.size, 0);
});

test("reuses the Flutter grant operation and records a confirmed conflict observation", () => {
  const store = memory();
  const first = guestOperation(store);
  assert.match(first.deviceKey, /^[a-f0-9]{64}$/);
  assert.match(first.requestKey, /^[a-f0-9]{64}$/);
  assert.equal(first.expectedLastGrantAt, null);
  assert.deepEqual(guestOperation(store), first);
  finishGuestOperation(store, first.requestKey, "2026-11-21T09:30:00.000Z");
  const next = guestOperation(store);
  assert.equal(next.deviceKey, first.deviceKey);
  assert.notEqual(next.requestKey, first.requestKey);
  assert.equal(next.expectedLastGrantAt, "2026-11-20T09:30:00.000Z");
  store.setItem("flutter.signvoice_guest_grant_pending", JSON.stringify(JSON.stringify({ confirmDiscard: true })));
  assert.throws(() => guestOperation(store));
});
