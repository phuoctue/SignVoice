import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import {
	adaptD1Template,
	cropReference,
	decodeTemplate,
	hasRestPose,
	matchOriented,
	matchSign,
	mirrorClip,
	DEFAULT_MAX_RUN,
	DEFAULT_SCORE_SCALE,
	signingWindows,
	windowMotion,
} from "../lib/sign-practice/matcher.ts";
import { attempt as speedAttempt, evaluate as speedEvaluate, speeds, variants } from "../scripts/V115-speed-benchmark.mjs";
import type { LandmarkFrame, NormalizedClip } from "../lib/sign-practice/types.ts";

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
	assert.ok(result.quality.scoreCap !== undefined && result.quality.scoreCap > 0.5, JSON.stringify(result.quality));
	assert.ok(result.components);
	assert.ok(result.components.visibility >= 0.8, `hands visible in the signing frames: ${result.components.visibility}`);
	assert.equal(result.components.missingHand, undefined);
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
	const mold = fixtures.find((x) => x.words.includes("ẩm mốc"));
	assert.ok(mold);
	const plain = decodeTemplate(await adaptD1Template(mold.packed, review));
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

/** V115 corpus: target 0 is "phòng máy tính", a mostly-resting clip whose only signing window is a nearly still two-hand pose. */
const speed = JSON.parse(readFileSync(new URL("../scripts/fixtures/V115-speed-corpus.json", import.meta.url), "utf8")) as {
	corpus: { id: string; packed: never }[];
	targets: { id: string; impostors: string[] }[];
};
const speedTemplates = new Map(await Promise.all(speed.corpus.map(async ({ id, packed }) => [id, await adaptD1Template(packed, review)] as const)));
function speedTemplate(id: string) {
	const value = speedTemplates.get(id);
	assert.ok(value, `Missing speed fixture: ${id}`);
	return value;
}

test("CAMFIX2 a cropped reference needs stronger evidence: still two-hand poses no longer match any look-alike", () => {
	const target = speed.targets[0];
	const reference = decodeTemplate(speedTemplate(target.id));
	const windows = signingWindows(reference);
	assert.deepEqual(windows, [[7, 21]]);
	assert.ok(windowMotion(reference, 7, 21) < 0.15, "target sign is a still pose");
	assert.ok(windowMotion(decodeTemplate(template), 3, 29) > 0.3, "owner template moves");
	let checked = 0;
	for (const source of target.impostors)
		for (const rate of speeds)
			for (const variant of variants) {
				const result = speedEvaluate(speedAttempt(speedTemplate(source), rate, variant), speedTemplate(target.id));
				assert.equal(result.passed, false, `${source.slice(0, 8)} ${rate} ${variant} scored ${result.score}`);
				checked++;
			}
	assert.equal(checked, 3 * speeds.length * variants.length);
	// Hand shape .55 with a perfect still path used to reach the .69 phase cap: a still window now demands shape >= .6.
	const still = speedEvaluate(speedAttempt(speedTemplate(target.impostors[2]), 2, "uniform"), speedTemplate(target.id));
	assert.ok(still.score <= 0.49 + 1e-9, String(still.score));
});

test("CAMFIX2 weak shape/path joint evidence against a cropped reference is capped below the pass bar", () => {
	const target = speed.targets[0];
	const query = speedAttempt(speedTemplate(target.impostors[0]), 1, "fast-start").query as NormalizedClip;
	const template = speedTemplate(target.id);
	const original = matchOriented(query, decodeTemplate(template), template, {}, DEFAULT_SCORE_SCALE, DEFAULT_MAX_RUN);
	assert.ok(original.components);
	assert.ok(Math.sqrt(original.components.handShape * original.components.pathShape) < 0.45);
	const result = matchSign(query, template);
	assert.equal(result.score, matchSign(mirrorClip(query), template).score);
	assert.ok(result.quality.penalties?.includes("JOINT_EVIDENCE"));
	assert.ok(result.score <= 0.49 + 1e-9, JSON.stringify(result.components));
});

test("CAMFIX2 a template with a single signing frame has no usable window and falls back to the uncropped reference", () => {
	const base = template;
	const features = Int16Array.from(base.features), mask = Array.from(base.mask);
	for (let t = 0; t < base.frames; t++)
		for (const h of [0, 1]) {
			const i = t * 134 + 126 + h * 2 + 1;
			mask[i] = 1;
			features[i] = Math.round((t === 15 ? 0.1 : 1.0) / base.scale);
		}
	const lone = { ...base, features, mask };
	assert.deepEqual(signingWindows(decodeTemplate(lone)), []);
	const clip = extractClip(owner.frames, owner.aspect, "right", lone.frames);
	const result = matchSign({ ...clip, mask: clip.observedMask }, lone);
	assert.ok(result && Number.isFinite(result.score));
	assert.equal(result.passed(0.5), false);
});
