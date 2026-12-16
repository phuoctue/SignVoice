import assert from "node:assert/strict";
import {test} from "node:test";
import {GET} from "./sign-media/[file]/route.ts";

test("optimizer source accepts only JPEGs and preserves backend publication checks", async () => {
  const previous = process.env.API_INTERNAL_ORIGIN;
  const originalFetch = globalThis.fetch;
  const file = `${"a".repeat(64)}-2.jpg`;
  let calls = 0;
  try {
    process.env.API_INTERNAL_ORIGIN = "http://127.0.0.1:3003";
    globalThis.fetch = async (url, init) => {
      calls++;
      assert.equal(String(url), `http://127.0.0.1:3003/sign-media/${file}`);
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.headers, undefined);
      return calls === 1 ? new Response(new Uint8Array([255,216,255]), {headers: {
        "Content-Type":"image/jpeg", "Cache-Control":"public, max-age=86400, must-revalidate",
      }}) : new Response(null, {status:404});
    };
    const get = (name: string) => GET(new Request("http://localhost"), {params:Promise.resolve({file:name})});
    assert.equal((await get(`${"a".repeat(64)}.mp4`)).status, 404);
    assert.equal((await get("../private.jpg")).status, 404);
    assert.equal(calls, 0);
    const image = await get(file);
    assert.equal(image.status, 200);
    assert.equal((await image.arrayBuffer()).byteLength, 3);
    assert.match(image.headers.get("cache-control") ?? "", /max-age=86400/);
    assert.equal((await get(file)).status, 404);
    process.env.API_INTERNAL_ORIGIN = "http://untrusted.example";
    assert.equal((await get(file)).status, 503);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.API_INTERNAL_ORIGIN;
    else process.env.API_INTERNAL_ORIGIN = previous;
  }
});
