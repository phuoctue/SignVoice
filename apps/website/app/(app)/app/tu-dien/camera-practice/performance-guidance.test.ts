import assert from "node:assert/strict";
import { test } from "node:test";
import { cameraPerformanceGuidance } from "./performance-guidance.ts";

test("healthy capture needs no performance warning", () => {
  assert.equal(cameraPerformanceGuidance({ fps: 24 }), null);
});
test("low measured fps and LOW_FPS explain device limits without blaming the learner", () => {
  for (const input of [{ fps: 3 }, { reasons: ["LOW_FPS"] }]) {
    assert.match(cameraPerformanceGuidance(input) ?? "", /khung hình chậm/);
  }
});
test("CPU fallback and slow preparation have distinct actionable messages", () => {
  assert.match(cameraPerformanceGuidance({ cpuFallback: true }) ?? "", /CPU/);
  assert.match(cameraPerformanceGuidance({ modelLoadSlow: true }) ?? "", /chuẩn bị/);
});
test("unavailable fps is not misreported as a measured slowdown", () => {
  for (const fps of [undefined, NaN, Infinity, 0, -1]) {
    assert.equal(cameraPerformanceGuidance({ fps }), null);
  }
});
