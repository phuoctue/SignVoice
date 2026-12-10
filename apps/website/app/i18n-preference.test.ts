import assert from "node:assert/strict";
import { test } from "node:test";
import { createAccountLocaleSync, pendingLocale, persistLocale, storageEventLocale } from "../lib/i18n/preference.ts";

test("cross-tab updates ignore superseded events so rapid VI then EN cannot echo VI back", () => {
  const current = { getItem: () => "en" };
  assert.equal(storageEventLocale("vi", current), null);
  assert.equal(storageEventLocale("en", current), "en");
  assert.equal(storageEventLocale("fr", current), null);
  assert.equal(storageEventLocale("vi", { getItem: () => { throw Error("blocked"); } }), null);
});

test("pending device choices are bound to one account and discarded on an account change", () => {
  let value: string | null = JSON.stringify({ id: "account-a", locale: "en" });
  const store = { getItem: () => value, removeItem: () => { value = null; } };
  assert.equal(pendingLocale(store, "account-a"), "en");
  assert.equal(pendingLocale(store, "account-b"), null);
  assert.equal(value, null);
});

test("device locale writes a scoped cookie and mirrors storage best effort", () => {
  let cookie = "";
  const doc = { get cookie() { return cookie; }, set cookie(value: string) { cookie = value; } };
  assert.equal(persistLocale("en", doc, { setItem: () => { throw Error("blocked"); } }, true), true);
  assert.match(cookie, /^signvoice-locale=en; Path=\/; SameSite=Lax; Max-Age=31536000; Secure$/);
  assert.equal(persistLocale("vi", { get cookie() { return ""; }, set cookie(_value: string) {} }, undefined, false), false);
});

test("late account GET never replaces an explicit locale choice and PATCHes are serialized", async () => {
  let resolveRead!: (value: unknown) => void;
  let releaseSave!: () => void;
  const saved: string[] = [];
  const adopted: string[] = [];
  const sync = createAccountLocaleSync(() => new Promise(resolve => { resolveRead = resolve; }), async locale => {
    saved.push(locale);
    if (saved.length === 1) await new Promise<void>(resolve => { releaseSave = resolve; });
  }, locale => adopted.push(locale), () => true);
  const loading = sync.load();
  const first = sync.choose("en");
  const last = sync.choose("vi");
  resolveRead({ language: "en" });
  await loading;
  assert.deepEqual(adopted, []);
  assert.deepEqual(saved, ["en"]);
  releaseSave();
  assert.equal(await first, true);
  assert.equal(await last, true);
  assert.deepEqual(saved, ["en", "vi"]);
});

test("account switching fences old reads and pending writes; offline choice stays local", async () => {
  let current = true;
  let resolveRead!: (value: unknown) => void;
  const adopted: string[] = [];
  const sync = createAccountLocaleSync(() => new Promise(resolve => { resolveRead = resolve; }), async () => { throw Error("offline"); }, locale => adopted.push(locale), () => current);
  const read = sync.load();
  current = false;
  resolveRead({ language: "en" });
  await read;
  assert.deepEqual(adopted, []);
  current = true;
  assert.equal(await sync.choose("en"), false);
  assert.deepEqual(adopted, []);
  sync.dispose();
  assert.equal(await sync.choose("vi"), false);
});
