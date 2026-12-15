import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthRequestError, requestAuth } from "../lib/auth-api.ts";
import { authMessage, authNotice } from "../lib/auth-rules.ts";

for (const locale of ["vi", "en"] as const) {
  for (const status of [401, 429, 0]) {
    test(`${locale} login ${status} stays distinct from expired sessions`, async (t) => {
      const calls: string[] = [];
      t.mock.method(globalThis, "fetch", async (url: string) => {
        calls.push(url);
        if (status === 0) throw new TypeError("Failed to fetch");
        return Response.json({ success: false, error: {
          code: status === 401 ? "AUTH_INVALID_CREDENTIALS" : "TOO_MANY_REQUESTS",
        } }, { status, headers: { "Retry-After": "30" } });
      });
      await assert.rejects(requestAuth("login", { email: "fixture@example.com", password: "wrong" }, locale), (error: unknown) => {
        assert.ok(error instanceof AuthRequestError);
        assert.equal(error.status, status);
        assert.notEqual(error.message, authNotice("expired", locale));
        assert.equal(error.message, authMessage("login", status, status === 0 ? "NETWORK_ERROR" : status === 401 ? "AUTH_INVALID_CREDENTIALS" : "TOO_MANY_REQUESTS", "30", locale));
        return true;
      });
      assert.deepEqual(calls, ["/api/v1/auth/login"]);
    });
  }
}
