import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../../../web/session-history.js", import.meta.url), "utf8");

for (const [label, state] of [
  ["missing state", null],
  ["changed state", { serialCount: "2" }],
  ["out-of-range depth", { serialCount: 5 }],
  ["rejected traversal", { serialCount: 2 }],
]) {
  test(`logout replaces and reloads login when history has ${label}`, () => {
    const window = { addEventListener() {} };
    const calls = [];
    const document = { documentElement: { style: {} } };
    runInNewContext(script, {
      window, document, URL, setTimeout() {},
      location: {
        href: "https://fixture.invalid/legacy-web#/profile",
        pathname: "/legacy-web",
        reload: () => calls.push("reload"),
      },
      history: {
        length: 5,
        state,
        replaceState: (_state, _title, url) => calls.push(String(url)),
        pushState() { calls.push("push"); },
        back() { calls.push("back"); },
        go() { throw new Error("Traversal unavailable"); },
      },
    });
    window.signvoiceFinishLogout();
    assert.equal(document.documentElement.style.display, "none");
    assert.deepEqual(calls, ["https://fixture.invalid/legacy-web#/login", "reload"]);
  });
}
