import assert from "node:assert/strict";
import { test } from "node:test";
import { oauthProviders } from "../lib/auth-api.ts";

test("Google availability works without a retired provider flag", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ success: true, data: { google: true } })));
  assert.deepEqual(await oauthProviders(new AbortController().signal), { google: true });
});
