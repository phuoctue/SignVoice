import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { generatePublicLearningSession, output } from "./generate-public-learning-session.mjs";

const script = readFileSync(output, "utf8");
test("Express static reconciler stays in sync with the Next watcher and snapshot cleanup", () => {
  assert.equal(script, generatePublicLearningSession(), "Run node apps/website/scripts/generate-public-learning-session.mjs");
});

const owner = "2123456789abcdef01234567";
const other = "3123456789abcdef01234567";
const prefix = "signvoice.home.learning.v1:";
function fixture(id = JSON.stringify(owner)) {
  const hints = new Map([["flutter.user_id", id], ["flutter.user_role", '\"USER\"']]);
  const entries = new Map([[prefix + owner, "private"], [prefix + other, "other"], ["signvoice.home.learning.v1", "legacy"], ["unrelated", "keep"]]);
  const target = Object.assign(new EventTarget(), {
    localStorage: { getItem: key => hints.get(key) ?? null },
    sessionStorage: { get length() { return entries.size; }, key: i => [...entries.keys()][i] ?? null,
      removeItem: key => entries.delete(key) },
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
  });
  vm.runInNewContext(script, { window: target });
  return { target, hints, entries };
}
for (const id of [null, "{", "123", '\"invalid\"', JSON.stringify(other), JSON.stringify(owner)]) {
  test(`static script reconciles initial ownership: ${id}`, () => {
    const { entries } = fixture(id);
    assert.deepEqual([...entries], id === JSON.stringify(owner) ? [[prefix + owner, "private"], ["unrelated", "keep"]]
      : id === JSON.stringify(other) ? [[prefix + other, "other"], ["unrelated", "keep"]] : [["unrelated", "keep"]]);
  });
}
for (const event of ["storage", "focus", "visibilitychange"]) {
  for (const change of ["logout", "switch"]) {
    test(`static script clears on ${change} via ${event}`, () => {
      const { target, hints, entries } = fixture();
      if (change === "logout") hints.clear();
      else hints.set("flutter.user_id", JSON.stringify(other));
      if (event === "visibilitychange") target.document.dispatchEvent(new Event(event));
      else target.dispatchEvent(Object.assign(new Event(event), { key: "flutter.user_id", storageArea: target.localStorage }));
      assert.deepEqual([...entries], [["unrelated", "keep"]]);
    });
  }
}
test("unchanged focus/visibility and unrelated storage preserve the owner", () => {
  const { target, entries } = fixture();
  target.dispatchEvent(new Event("focus"));
  target.document.dispatchEvent(new Event("visibilitychange"));
  target.dispatchEvent(Object.assign(new Event("storage"), { key: "theme", storageArea: target.localStorage }));
  assert.equal(entries.get(prefix + owner), "private");
});
test("restricted storage fails closed", () => {
  const { target, entries } = fixture();
  target.localStorage.getItem = () => { throw new Error("blocked"); };
  assert.doesNotThrow(() => target.dispatchEvent(new Event("focus")));
  assert.deepEqual([...entries], [["unrelated", "keep"]]);
});
