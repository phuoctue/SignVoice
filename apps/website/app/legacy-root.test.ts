import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { legacyRootScript } from "./legacy-root.ts";

function loadRoot(hash: string) {
  const destinations: string[] = [];
  const location = { pathname: "/", hash, replace: (url: string) => destinations.push(url) };
  let onHashChange: (() => void) | undefined;
  runInNewContext(legacyRootScript, {
    location,
    addEventListener: (event: string, callback: () => void) => {
      assert.equal(event, "hashchange");
      onHashChange = callback;
    },
  });
  return { destinations, location, onHashChange };
}

test("forwards legacy root fragments verbatim to the same-origin Flutter shell", () => {
  for (const hash of ["#S05", "#/S05", "#/dictionary/browse", "#/oauth-complete", "#/reset-password?token=test%20value"]) {
    const { destinations } = loadRoot(hash);
    assert.deepEqual(destinations, [`/legacy-web${hash}`]);
  }
});

test("leaves normal landing anchors on the public shell", () => {
  for (const hash of ["", "#about", "#//external.example", "#S05-extra"]) {
    assert.deepEqual(loadRoot(hash).destinations, []);
  }
});

test("forwards hash changes while the root shell is already open", () => {
  const { destinations, location, onHashChange } = loadRoot("");
  assert.ok(onHashChange);
  location.hash = "#S05";
  onHashChange();
  location.pathname = "/tu-dien";
  onHashChange();
  assert.deepEqual(destinations, ["/legacy-web#S05"]);
});
