import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheSitemap } from "../lib/sitemap-cache.ts";

test("coalesces cold sitemap reads and refreshes after five minutes", async () => {
  let now = 0;
  let reads = 0;
  const read = cacheSitemap(async () => ++reads, () => now);
  assert.deepEqual(await Promise.all([read(), read(), read()]), [1, 1, 1]);
  now = 299_999;
  assert.equal(await read(), 1);
  now++;
  assert.equal(await read(), 2);
});

test("a failed generation may retry without serving an expired snapshot", async () => {
  let now = 0;
  let reads = 0;
  const read = cacheSitemap(async () => {
    if (++reads === 2) throw new Error("unavailable");
    return reads;
  }, () => now);
  assert.equal(await read(), 1);
  now = 300_000;
  await assert.rejects(read(), /unavailable/);
  assert.equal(await read(), 3);
});
