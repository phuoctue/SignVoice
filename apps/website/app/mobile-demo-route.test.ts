import assert from "node:assert/strict";
import { test } from "node:test";
import { mobileRoutes, visibleMobileRoutes } from "../lib/app-routes.ts";

test("mobile bottom bar adds Quay demo only for demo recorders", () => {
  assert.deepEqual(visibleMobileRoutes([]), mobileRoutes);
  assert.deepEqual(visibleMobileRoutes(["learning:read"]), mobileRoutes);
  const ids = visibleMobileRoutes(["demo:record"]).map(route => route.id);
  assert.deepEqual(ids, ["home", "dictionary", "demo", "classes", "history", "profile"]);
  assert.equal(visibleMobileRoutes(["demo:record"])[2].label, "Quay demo");
});
