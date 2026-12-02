import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
	adaptD1Template,
	decodeTemplate,
	matchSign,
} from "../lib/sign-practice/matcher.ts";
import type { LandmarkFrame } from "../lib/sign-practice/types.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { recordingDurationMs } from "../lib/sign-practice/capture/duration.ts";
const packed = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/ban-khoe-khong.json",
			import.meta.url,
		),
		"utf8",
	),
);
test("V51 real sparse template replay passes 50% without inventing observations", async () => {
	const template = await adaptD1Template(packed, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: false,
		policyAllowed: true,
	});
	const replay = decodeTemplate(template);
	const result = matchSign(replay, template);
	assert.equal(result.passed(0.5), true, JSON.stringify(result));
	assert.equal(result.quality.coverage, 1);
	const slowCapture = {
		...replay,
		capture: {
			...replay.capture,
			fps: 4.5,
			maxHandGapMs: [300, 300] as [number, number],
		},
	};
	assert.equal(
		matchSign(slowCapture, template).passed(0.5),
		true,
		"ordinary sampling intervals must not become hand occlusion",
	);
	const absent = { ...replay, mask: new Uint8Array(replay.mask) };
	for (let t = 0; t < absent.frames; t++)
		for (let d = 0; d < 130; d++) absent.mask[t * 134 + d] = 0;
	const noHands = matchSign(absent, template);
	assert.equal(noHands.passed(0.5), false);
	assert.equal(noHands.score, 0);
	const otherPacked = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const other = await adaptD1Template(otherPacked, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: true,
	});
	const shortReplay = decodeTemplate(other);
	const steadyCamera = { ...shortReplay, capture: { ...shortReplay.capture, sourceFrames: 6, fps: 7.14 } };
	assert.equal(matchSign(steadyCamera, other).passed(.5), true, "short resampled templates must not demand more than 80% of the 8 fps extraction target");
	const wrong = decodeTemplate(other);
	assert.equal(matchSign(wrong, template).passed(0.5), false);
});
test("V51 automatic duration follows template and clamps preferences", () => {
	assert.equal(recordingDurationMs(1800, "auto"), 2800);
	assert.equal(recordingDurationMs(100, "auto"), 2500);
	assert.equal(recordingDurationMs(6710, "auto"), 6000);
	assert.equal(recordingDurationMs(3000, "short"), 3000);
	assert.equal(recordingDurationMs(3000, "long"), 5000);
});

test("V51 real reference pixels tolerate independently missed hand observations", async () => {
	const replay = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/reference-pixel-replay.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const template = await adaptD1Template(packed, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: false,
		policyAllowed: true,
	});
	const clip = extractClip(replay.source, replay.aspect, "right");
	const result = matchSign({ ...clip, mask: clip.observedMask }, template);
	assert.ok(result.score >= 0.5);
	assert.equal(result.passed(0.5), true, JSON.stringify(result));
	assert.ok(result.quality.coverage >= 0.8);
	assert.throws(
		() =>
			extractClip(
				replay.source.map((frame: LandmarkFrame) => ({
					...frame,
					hands: [null, null],
				})),
				replay.aspect,
				"right",
			),
		/NO_USABLE_HANDS/,
	);
});
