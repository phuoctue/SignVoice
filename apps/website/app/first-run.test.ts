import assert from "node:assert/strict";
import { test } from "node:test";
import { onboardingKey, markNewAccount, needsOnboarding, finishOnboarding } from "../lib/first-run.ts";
import { requestAuth } from "../lib/auth-api.ts";
const memory = () => { const values = new Map<string, string>(); return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } }; };
test("V82B: only confirmed new accounts opt in; returning and other accounts stay untouched", () => {
  const store = memory();
  assert.equal(needsOnboarding(store, "returning"), false);
  markNewAccount(store, { _id: "new", isGuest: false });
  assert.equal(needsOnboarding(store, "new"), true);
  assert.equal(needsOnboarding(store, "other"), false);
  markNewAccount(store, { _id: "guest", isGuest: true });
  assert.equal(needsOnboarding(store, "guest"), false);
});
test("V82B: skip/completion persists per account; explicit reset is possible", () => {
  const store = memory();
  markNewAccount(store, { id: "new" });
  finishOnboarding(store, "new");
  assert.equal(needsOnboarding(store, "new"), false);
  markNewAccount(store, { id: "new" });
  assert.equal(needsOnboarding(store, "new"), false);
  store.setItem(onboardingKey("new"), "pending");
  assert.equal(needsOnboarding(store, "new"), true);
});
test("V82B: registration response opts in, login never opts returning accounts in", async () => {
  const store = memory();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: store } });
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { loginRequired: true, user: { id: "registered", isGuest: false } } }), { status: 200 });
    await requestAuth("register", {});
    assert.equal(needsOnboarding(store, "registered"), true);
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { user: { id: "returning", isGuest: false } } }), { status: 200 });
    await requestAuth("login", {});
    assert.equal(needsOnboarding(store, "returning"), false);
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false, data: { user: { id: "failed" } } }), { status: 400 });
    await assert.rejects(requestAuth("register", {}));
    assert.equal(needsOnboarding(store, "failed"), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
