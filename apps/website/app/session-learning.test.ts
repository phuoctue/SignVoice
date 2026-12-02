import assert from "node:assert/strict";
import test from "node:test";
import * as auth from "../lib/auth-session.ts";

// Browser event targets with real storage cleanup; no React/DOM test package needed.
function fixture() {
  const entries = new Map<string, string>();
  const storage = () => {
    const values = new Map<string, string>();
    return { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); } };
  };
  const localStorage = storage();
  const target = Object.assign(new EventTarget(), { localStorage,
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    sessionStorage: { get length() { return entries.size; }, key: (i: number) => [...entries.keys()][i] ?? null,
      removeItem: (key: string) => { entries.delete(key); } },
  });
  localStorage.setItem("flutter.user_id", '"2123456789abcdef01234567"');
  localStorage.setItem("flutter.user_role", '"USER"');
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: target });
  const seed = () => {
    entries.set("signvoice.home.learning.v1:2123456789abcdef01234567", "private");
    entries.set("signvoice.home.learning.v1:anon", "legacy");
    entries.set("unrelated", "keep");
  };
  seed();
  return { target, localStorage, entries, seed, restore: () => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  } };
}

test("session reconciler clears all snapshots on cross-tab hint events, including remove/re-publish", () => {
  const f = fixture();
  try {
    assert.equal(typeof auth.watchLearningSession, "function");
    const stop = auth.watchLearningSession();
    assert.equal(f.entries.get("signvoice.home.learning.v1:2123456789abcdef01234567"), "private", "same session preserves its snapshot");
    f.seed();
    for (const key of ["flutter.user_id", "flutter.user_role", null]) {
      f.seed();
      f.target.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea: f.localStorage }));
      assert.deepEqual([...f.entries], [["unrelated", "keep"]]);
    }
    f.seed();
    f.target.dispatchEvent(Object.assign(new Event("storage"), { key: "signvoice-theme", storageArea: f.localStorage }));
    f.target.dispatchEvent(Object.assign(new Event("storage"), { key: "flutter.user_id", storageArea: f.target.sessionStorage }));
    assert.equal(f.entries.size, 3);
    stop();
    f.localStorage.removeItem("flutter.user_id");
    f.target.dispatchEvent(new Event("focus"));
    f.target.document.dispatchEvent(new Event("visibilitychange"));
    f.target.dispatchEvent(Object.assign(new Event("storage"), { key: null, storageArea: f.localStorage }));
    assert.equal(f.entries.size, 3, "unmount removes every listener");
  } finally { f.restore(); }
});

test("focus and visible resume reconcile missed logout, deletion and account/role switches", () => {
  const f = fixture();
  try {
    assert.equal(typeof auth.watchLearningSession, "function");
    const stop = auth.watchLearningSession();
    f.seed();
    f.target.dispatchEvent(new Event("focus"));
    assert.equal(f.entries.size, 3);
    f.localStorage.setItem("flutter.user_id", '"3123456789abcdef01234567"');
    f.target.dispatchEvent(new Event("focus"));
    assert.deepEqual([...f.entries], [["unrelated", "keep"]]);
    f.seed();
    f.localStorage.setItem("flutter.user_role", '"STAFF"');
    f.target.document.visibilityState = "hidden";
    f.target.document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(f.entries.size, 3, "hidden notifications defer reconciliation until resume");
    f.target.document.visibilityState = "visible";
    f.target.document.dispatchEvent(new Event("visibilitychange"));
    assert.deepEqual([...f.entries], [["unrelated", "keep"]]);
    for (const key of ["flutter.user_id", "flutter.user_role"]) {
      f.seed();
      f.localStorage.removeItem(key);
      f.target.document.dispatchEvent(new Event("visibilitychange"));
      assert.deepEqual([...f.entries], [["unrelated", "keep"]]);
    }
    stop();
    f.seed();
    const stopMissing = auth.watchLearningSession();
    assert.deepEqual([...f.entries], [["unrelated", "keep"]], "mount without hints purges stale snapshots");
    stopMissing();
  } finally { f.restore(); }
});

test("restricted hint storage fails closed without crashing", () => {
  const f = fixture();
  try {
    assert.equal(typeof auth.watchLearningSession, "function");
    f.localStorage.getItem = () => { throw new Error("storage blocked"); };
    const stop = auth.watchLearningSession();
    assert.deepEqual([...f.entries], [["unrelated", "keep"]]);
    assert.doesNotThrow(() => f.target.dispatchEvent(new Event("focus")));
    stop();
  } finally { f.restore(); }
});

for (const [name, hint, kept] of [
  ["owner mismatch before mount", '"3123456789abcdef01234567"', false],
  ["no hint", null, false],
  ["malformed hint", '"invalid"', false],
  ["non-string hint", "123", false],
  ["unparseable hint", "{", false],
  ["same account refresh", '"2123456789abcdef01234567"', true],
] as const) {
  test(`initial session reconciliation: ${name}`, () => {
    const f = fixture();
    try {
      if (hint === null) f.localStorage.removeItem("flutter.user_id");
      else f.localStorage.setItem("flutter.user_id", hint);
      f.entries.set("signvoice.home.learning.v1:4123456789abcdef01234567", "another owner");
      f.entries.set("signvoice.home.learning.v1", "unscoped legacy");
      const stop = auth.watchLearningSession();
      try {
        assert.deepEqual([...f.entries], kept ? [
          ["signvoice.home.learning.v1:2123456789abcdef01234567", "private"], ["unrelated", "keep"],
        ] : [["unrelated", "keep"]]);
      } finally { stop(); }
    } finally { f.restore(); }
  });
}
