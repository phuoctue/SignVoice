import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import {
	adaptD1Template,
	cropReference,
	decodeTemplate,
	hasRestPose,
	matchSign,
	signingWindows,
} from "../lib/sign-practice/matcher.ts";
import type { LandmarkFrame } from "../lib/sign-practice/types.ts";

const fixture = (name: string) =>
	JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}`, import.meta.url), "utf8"));
const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true } as const;
const template = await adaptD1Template(fixture("ban-khoe-khong.json"), review);
/** Real seated learner (owner, 2026-12-10): one signing cycle, hands never hang below the webcam frame. */
const owner = fixture("owner-ban-khoe-khong-landmarks.json") as { aspect: number; frames: LandmarkFrame[] };
const attempt = (frames: LandmarkFrame[], against = template) => {
	const clip = extractClip(frames, owner.aspect, "right", against.frames);
	return matchSign({ ...clip, mask: clip.observedMask }, against);
};

test("CAMSCORE reference rest poses are optional: a correct seated attempt is no longer capped at 49/100", () => {
	const result = attempt(owner.frames);
	// Before: shape .35 path .46 visibility .53 and the endpoint/gap diagnostics capped the score at 49.
	assert.equal(result.quality.usable, true);
	assert.deepEqual(result.reasons, []);
	assert.ok(result.quality.scoreCap! > 0.5, JSON.stringify(result.quality));
	assert.ok(result.components!.visibility >= 0.8, `hands visible in the signing frames: ${result.components!.visibility}`);
	assert.equal(result.components!.missingHand, undefined);
	assert.equal(result.passed(0.5), true, JSON.stringify(result));
});

test("CAMSCORE signing windows isolate each repetition and ignore tracking dropouts", async () => {
	const reference = decodeTemplate(template);
	assert.equal(hasRestPose(reference), true);
	assert.deepEqual(signingWindows(reference), [[3, 29], [3, 12], [19, 29]]);
	const cropped = cropReference(reference, [19, 29]);
	assert.equal(cropped.frames, reference.frames);
	assert.ok(cropped.capture.durationMs < reference.capture.durationMs / 2);
	// A template whose first frames are merely undetected (not rest poses) must stay untouched.
	const fixtures = fixture("V104-occlusion-templates.json") as { words: string[]; packed: never }[];
	const plain = decodeTemplate(await adaptD1Template(fixtures.find((x) => x.words.includes("ẩm mốc"))!.packed, review));
	assert.equal(signingWindows(plain), null);
	assert.equal(hasRestPose(extractClip(owner.frames, owner.aspect, "right", 32)), false);
});

test("CAMSCORE negatives still fail: different signs, no movement, a single frame, no hands", async () => {
	const fixtures = [
		...(fixture("V139-additional-templates.json") as { words: string[]; packed: never }[]),
		...(fixture("V104-occlusion-templates.json") as { words: string[]; packed: never }[]),
	].filter((x) => !x.words.includes("bạn khỏe không"));
	let checked = 0;
	for (const item of fixtures) {
		const other = await adaptD1Template(item.packed, review);
		assert.equal(attempt(owner.frames, other).passed(0.5), false, `owner's sign must not pass as "${item.words[0]}"`);
		checked++;
	}
	assert.ok(checked >= 10);
	const still = owner.frames[owner.frames.length >> 1];
	const frozen = owner.frames.map((f, i) => ({ ...still, timestampMs: f.timestampMs + i * 0.001 }));
	const frozenResult = attempt(frozen);
	assert.equal(frozenResult.passed(0.5), false);
	assert.equal(frozenResult.quality.usable, false);
	assert.throws(() => extractClip([still], owner.aspect, "right", 32), /INVALID_LANDMARK_SHAPE/);
	assert.throws(
		() => extractClip(owner.frames.map((f) => ({ ...f, hands: [null, null] })), owner.aspect, "right", 32),
		/NO_USABLE_HANDS/,
	);
});
