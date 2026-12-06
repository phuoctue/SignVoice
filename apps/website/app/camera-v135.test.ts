import assert from "node:assert/strict";
import { test } from "node:test";
import { recordingDurationMs, customRecordingDurationMs, restoredCustomDurationMs } from "../lib/sign-practice/capture/duration.ts";
import { cameraQualityTips } from "./(app)/app/tu-dien/camera-practice/quality-feedback.ts";

test("custom cap is independent of template, bounded and snapped to half seconds", () => {
	for (const span of [700, 3000, 9000]) {
		assert.equal(recordingDurationMs(span, "custom", 2000), 2000);
		assert.equal(recordingDurationMs(span, "custom", 7500), 7500);
		assert.equal(recordingDurationMs(span, "custom", 8000), 8000);
	}
	assert.equal(customRecordingDurationMs(3200), 3000);
	assert.equal(customRecordingDurationMs(100), 2000);
	assert.equal(customRecordingDurationMs(9000), 8000);
	assert.equal(customRecordingDurationMs(Number.NaN), 4000);
	assert.equal(recordingDurationMs(6710, "short"), 7000);
	assert.equal(recordingDurationMs(3000, "auto"), 4500);
	assert.equal(recordingDurationMs(3000, "long"), 5500);
});

test("quality feedback follows failing gates and shows one specific reason", () => {
	assert.match(cameraQualityTips(["HAND_GAP"])[0], /rời khung/);
	assert.match(cameraQualityTips(["HAND_COVERAGE"])[0], /Mẫu cần tay/);
	assert.match(cameraQualityTips(["TOO_SHORT"])[0], /Tùy chỉnh/);
	assert.match(cameraQualityTips(["MISSING_PHASE"])[0], /Thiếu nhịp/);
	assert.match(cameraQualityTips(["NO_USABLE_POSE"])[0], /vai/);
	assert.equal(cameraQualityTips(["HAND_GAP", "HAND_GAP", "MISSING_PHASE", "TOO_SHORT"]).length, 1);
});

test("legacy presets migrate once to custom seconds", () => {
  for (const [saved, ms] of [[null, 4500], ["auto", 4500], ["short", 3500], ["long", 5500], ["unknown", 4500]] as const) {
    assert.equal(restoredCustomDurationMs(saved, null), ms);
    assert.equal(restoredCustomDurationMs(saved, "8000"), ms);
  }
  assert.equal(restoredCustomDurationMs("custom", "7500"), 7500);
  assert.equal(restoredCustomDurationMs("custom", null), 4500);
  assert.equal(restoredCustomDurationMs("custom", "garbage"), 4500);
  assert.equal(restoredCustomDurationMs("custom", "9000"), 8000);
});
