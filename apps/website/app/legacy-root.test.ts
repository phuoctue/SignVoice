import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { legacyRootScript } from "./legacy-root.ts";

function loadRoot(hash: string, oauthReturn: string | null = null) {
  const destinations: string[] = [];
  const location = { pathname: "/", hash, replace: (url: string) => destinations.push(url) };
  let onHashChange: (() => void) | undefined;
  runInNewContext(legacyRootScript, {
    location,
    URLSearchParams,
    sessionStorage: { getItem: (key: string) => key === "signvoice.next-oauth-return" ? oauthReturn : null },
    addEventListener: (event: string, callback: () => void) => {
      assert.equal(event, "hashchange");
      onHashChange = callback;
    },
  });
  return { destinations, location, onHashChange };
}

test("forwards legacy root fragments verbatim to the same-origin Flutter shell", () => {
  for (const hash of ["#S05", "#/S05", "#/dictionary/browse", "#/oauth-complete"]) {
    const { destinations } = loadRoot(hash);
    assert.deepEqual(destinations, [`/legacy-web${hash}`]);
  }
});

test("routes reset links to the Next page keeping the token only in the fragment", () => {
  const token = "a".repeat(64);
  assert.deepEqual(loadRoot(`#/reset-password?token=${token}`).destinations, [`/dat-lai-mat-khau#token=${token}`]);
  assert.deepEqual(loadRoot("#/reset-password?token=bad").destinations, ["/dat-lai-mat-khau"]);
  assert.deepEqual(loadRoot("#/reset-password").destinations, ["/dat-lai-mat-khau"]);
});

test("leaves normal landing anchors on the public shell", () => {
  for (const hash of ["", "#about", "#//external.example", "#S05-extra"]) {
    assert.deepEqual(loadRoot(hash).destinations, []);
  }
});

test("routes only OAuth callbacks started in Next to the Next login shell", () => {
  assert.deepEqual(loadRoot("#/oauth-complete", "").destinations, ["/dang-nhap?oauth="]);
  assert.deepEqual(loadRoot("#/oauth-complete?error=OAUTH_CANCELLED&returnTo=//external.example", "/dictionary").destinations,
    ["/dang-nhap?oauth=OAUTH_CANCELLED&returnTo=%2Fdictionary"]);
  assert.deepEqual(loadRoot("#/oauth-complete/other", "").destinations, ["/legacy-web#/oauth-complete/other"]);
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
