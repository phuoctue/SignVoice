import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { componentAdvice } from "../lib/sign-practice/coach.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import {
	activeHandSlot,
	adaptD1Template,
	decodeTemplate,
	fillHandGaps,
	keepHand,
	matchSign,
	mirrorClip,
	trimToHand,
} from "../lib/sign-practice/matcher.ts";
import type { LandmarkFrame, NormalizedClip } from "../lib/sign-practice/types.ts";

const fixture = (name: string) =>
	JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}`, import.meta.url), "utf8"));
const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true } as const;
const chao = await adaptD1Template(fixture("chao.json"), review);
const banKhoeKhong = await adaptD1Template(fixture("ban-khoe-khong.json"), review);
/** Real seated learner (owner, 2026-12-11): one-handed salute at the forehead with the LEFT hand, the right hand resting in the lap. */
const owner = fixture("owner-chao-landmarks.json") as { aspect: number; frames: LandmarkFrame[] };
const ownerBanKhoe = fixture("owner-ban-khoe-khong-landmarks.json") as { aspect: number; frames: LandmarkFrame[] };

/** Mirror image of the performer: hands swap sides, x flips, pose left/right landmarks swap. */
const flip = (frames: LandmarkFrame[]): LandmarkFrame[] =>
	frames.map((f) => ({
		timestampMs: f.timestampMs,
		hands: [f.hands[1] && f.hands[1].map((p) => [1 - p[0], p[1], p[2]]), f.hands[0] && f.hands[0].map((p) => [1 - p[0], p[1], p[2]])],
		pose: Array.from({ length: 33 }, (_, i) => {
			const p = f.pose[i === 0 ? 0 : i % 2 ? i + 1 : i - 1];
			return [1 - p[0], p[1], p[2], p[3]];
		}),
	}));
const without = (frames: LandmarkFrame[], slot: 0 | 1): LandmarkFrame[] =>
	frames.map((f) => ({ ...f, hands: f.hands.map((h, i) => (i === slot ? null : h)) }));
const run = (frames: LandmarkFrame[], against = chao, aspect = owner.aspect) => {
	const clip = extractClip(frames, aspect, "right", against.frames);
	return matchSign({ ...clip, mask: clip.observedMask }, against);
};

test("CAMHAND templates are classified by the hands that sign, not by an incidental second hand", async () => {
	// Standing-person template: the left hand only hangs at the hip while the right hand salutes.
	assert.equal(activeHandSlot(decodeTemplate(chao)), 1);
	assert.equal(activeHandSlot(decodeTemplate(await adaptD1Template(fixture("chao-co.json"), review))), 1);
	// Genuinely two-handed (both hands move in signing space): both stay required.
	assert.equal(activeHandSlot(decodeTemplate(banKhoeKhong)), null);
	// Input is untouched by the helpers.
	const reference = decodeTemplate(chao);
	const before = Array.from(reference.mask);
	keepHand(reference, 1);
	fillHandGaps(reference, 1);
	assert.deepEqual(Array.from(reference.mask), before);
});

test("CAMHAND the owner's one-handed 'chào' passes with either hand and whatever the other hand does", () => {
	// Before: 49/100, "Tay trái chưa vào đủ khung camera: đưa cả hai tay vào khung camera".
	for (const [name, frames] of [
		["left hand, other hand resting in view", owner.frames],
		["left hand, other hand out of frame", without(owner.frames, 1)],
		["right hand (mirror image), other hand resting in view", flip(owner.frames)],
		["right hand (mirror image), other hand out of frame", without(flip(owner.frames), 0)],
	] as const) {
		const result = run(frames);
		assert.deepEqual(result.reasons, [], name);
		assert.equal(result.passed(0.5), true, `${name}: ${JSON.stringify(result.components)}`);
		assert.equal(result.components!.missingHand, undefined, name);
		assert.ok(result.components!.handShape >= 0.75 && result.components!.pathShape >= 0.6, name);
	}
});

test("CAMHAND a resting hand is not the sign, and a missing signing hand is never reported as 'bring both hands'", () => {
	assert.equal(run(without(owner.frames, 0)).passed(0.5), false, "only the resting hand is visible");
	assert.equal(run(without(flip(owner.frames), 1)).passed(0.5), false);
	// Signing hand visible in about a quarter of the frames only.
	const flicker = owner.frames.map((f, i) => (i % 4 === 0 ? f : { ...f, hands: [null, f.hands[1]] }));
	const result = run(flicker);
	assert.equal(result.passed(0.5), false);
	assert.equal(result.components?.missingHand, undefined);
	const advice = componentAdvice({ components: result.components, reasons: result.reasons }).join(" ");
	assert.ok(!/cả hai tay/.test(advice), advice);
	// The sign made far lower than the template (here: one shoulder width) is another gesture.
	const lowered = owner.frames.map((f) => ({
		...f,
		hands: f.hands.map((h) => h && h.map((p) => [p[0], p[1] + 0.3, p[2]])),
	}));
	assert.equal(run(lowered).passed(0.5), false);
});

test("CAMHAND genuinely two-handed signs still need both hands", () => {
	const both = run(ownerBanKhoe.frames, banKhoeKhong, ownerBanKhoe.aspect);
	assert.equal(both.passed(0.5), true);
	for (const slot of [0, 1] as const) {
		const one = run(without(ownerBanKhoe.frames, slot), banKhoeKhong, ownerBanKhoe.aspect);
		assert.equal(one.passed(0.5), false, `slot ${slot}`);
		assert.notEqual(one.components?.missingHand, undefined, `slot ${slot}`);
	}
});

test("CAMHAND mirroring is an involution and a mirrored replay of the template scores like the replay", () => {
	const reference = decodeTemplate(chao);
	const twice = mirrorClip(mirrorClip(reference));
	assert.deepEqual(Array.from(twice.mask), Array.from(reference.mask));
	for (let i = 0; i < reference.features.length; i++)
		if (reference.mask[i]) assert.equal(twice.features[i], reference.features[i]);
	assert.deepEqual(twice.capture.maxHandGapMs, reference.capture.maxHandGapMs);
	for (const query of [reference, mirrorClip(reference)]) {
		const result = matchSign(query, chao);
		assert.ok(result.score > 0.99, String(result.score));
		assert.equal(result.passed(0.9), true);
	}
});

test("CAMHAND trimming to the signing hand only removes unseen edges and dropouts are bridged for short gaps", () => {
	const clip = mirrorClip(extractClip(owner.frames, owner.aspect, "right", 32)) as NormalizedClip;
	const own = keepHand(clip, 1);
	const trimmed = trimToHand(own, 1);
	assert.ok(trimmed.capture.durationMs < clip.capture.durationMs);
	assert.equal(trimmed.frames, clip.frames);
	assert.ok(trimmed.capture.maxHandGapMs[1] <= own.capture.maxHandGapMs[1]);
	assert.equal(trimToHand(trimmed, 1).capture.durationMs, trimmed.capture.durationMs);
	const gapped = decodeTemplate(chao);
	const slot = gapped.mask.slice();
	for (let t = 2; t <= 9; t++) slot.fill(0, t * 134 + 63, t * 134 + 128); // 8 frames: too long to bridge
	const wide = fillHandGaps({ ...gapped, mask: slot }, 1);
	assert.equal(wide.mask[5 * 134 + 63 + 27], 0);
	const narrow = decodeTemplate(chao);
	const short = narrow.mask.slice();
	for (let t = 12; t <= 15; t++) short.fill(0, t * 134 + 63, t * 134 + 128); // 4 frames: bridged
	assert.equal(fillHandGaps({ ...narrow, mask: short }, 1).mask[13 * 134 + 63 + 27], 1);
});

test("CAMHAND the owner's clip is stable under landmark noise", () => {
	const clip = extractClip(owner.frames, owner.aspect, "right", 32);
	let seed = 7;
	const random = () => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
	for (const sigma of [0.03, 0.06]) {
		let passed = 0;
		for (let k = 0; k < 20; k++) {
			const features = Float64Array.from(clip.features);
			for (let i = 0; i < features.length; i++) if (clip.observedMask[i] && i % 134 < 130) features[i] += sigma * gauss();
			passed += matchSign({ ...clip, features, mask: clip.observedMask }, chao).passed(0.5) ? 1 : 0;
		}
		assert.equal(passed, 20, `sigma ${sigma}`);
	}
});

test("CAMHAND other one-handed and two-handed signs still fail against the owner's 'chào'", async () => {
	const fixtures = [
		...(fixture("V139-additional-templates.json") as { words: string[]; packed: never }[]),
		...(fixture("V104-occlusion-templates.json") as { words: string[]; packed: never }[]),
	].filter((x) => !x.words.includes("bạn khỏe không"));
	let checked = 0;
	for (const item of fixtures) {
		const other = await adaptD1Template(item.packed, review);
		for (const frames of [owner.frames, flip(owner.frames)]) {
			const result = run(frames, other);
			assert.equal(result.passed(0.5), false, `${item.words[0]}: ${JSON.stringify(result.components)}`);
		}
		checked++;
	}
	assert.ok(checked >= 10, String(checked));
	// A clip with no movement and a clip with no hands never pass.
	const still = owner.frames.map((f) => ({ ...f, timestampMs: f.timestampMs, hands: owner.frames[12].hands, pose: owner.frames[12].pose }));
	assert.equal(run(still).passed(0.5), false);
	assert.throws(() => run(owner.frames.map((f) => ({ ...f, hands: [null, null] }))));
});
