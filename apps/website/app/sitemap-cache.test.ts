import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheSitemap } from "../lib/sitemap-cache.ts";

test("coalesces cold sitemap reads and refreshes after five minutes", async () => {
  let now = 0;
  let reads = 0;
  const read = cacheSitemap(async () => ++reads, () => 0, () => now);
  assert.deepEqual(await Promise.all([read(), read(), read()]), [1, 1, 1]);
  now = 299_999;
  assert.equal(await read(), 1);
  now++;
  assert.equal(await read(), 2);
});

test("serves the last good sitemap when refresh fails and can retry", async () => {
  let now = 0;
  let reads = 0;
  const read = cacheSitemap(async () => {
    if (++reads === 2) throw new Error("unavailable");
    return reads;
  }, () => 0, () => now);
  assert.equal(await read(), 1);
  now = 300_000;
  assert.equal(await read(), 1);
  assert.equal(await read(), 3);
});

test("serves a minimal sitemap when a cold fetch fails and then retries", async () => {
  let reads = 0;
  const read = cacheSitemap(async () => {
    if (++reads === 1) throw new Error("unavailable");
    return ["/", "/tu-dien", "/tu-dien/id"];
  }, () => ["/", "/tu-dien"]);
  assert.deepEqual(await read(), ["/", "/tu-dien"]);
  assert.deepEqual(await read(), ["/", "/tu-dien", "/tu-dien/id"]);
});
