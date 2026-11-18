import assert from "node:assert/strict";
import { test } from "node:test";
import { nextArgs } from "./server-config.mjs";

test("defaults to port 3002 and accepts explicit listener settings", () => {
  assert.deepEqual(nextArgs("dev", {}), ["dev", "--hostname", "127.0.0.1", "--port", "3002"]);
  assert.deepEqual(nextArgs("start", { PORT: "4123", WEBSITE_HOST: "::1" }),
    ["start", "--hostname", "::1", "--port", "4123"]);
  for (const value of ["0", "65536", "text", "", "3002.5"]) {
    assert.throws(() => nextArgs("dev", { PORT: value }), /PORT/);
  }
});
