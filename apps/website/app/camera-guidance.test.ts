import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeHints, encodeHints, handsNeeded, HAND_REASONS, liveHints } from "./(app)/app/tu-dien/camera-practice/guidance.ts";
import { adaptD1Template } from "../lib/sign-practice/matcher.ts";
import type { LandmarkFrame } from "../lib/sign-practice/types.ts";

const fixture = (name: string) =>
	JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}`, import.meta.url), "utf8"));
const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true } as const;

test("X9 pre-check follows the v2 one-hand classification of the template", async () => {
	assert.equal(handsNeeded(await adaptD1Template(fixture("chao.json"), review)), "one");
	assert.equal(handsNeeded(await adaptD1Template(fixture("ban-khoe-khong.json"), review)), "two");
	assert.equal(handsNeeded({} as never), null);
});

const hand = (x: number, y: number) => Array.from({ length: 21 }, () => [x, y, 0]);
const pose = (visibility = 0.9) => Array.from({ length: 33 }, () => [0.5, 0.5, 0, visibility]);
const frame = (hands: (number[][] | null)[], p = pose()): LandmarkFrame => ({ timestampMs: 0, hands, pose: p });

test("X9 live chips: one-hand sign accepts either hand and never asks for a second one", () => {
	for (const hands of [[hand(0.5, 0.5), null], [null, hand(0.5, 0.5)]]) {
		assert.deepEqual(liveHints(frame(hands), "one"), { hands: "ok", edge: false, shoulders: true });
	}
	assert.equal(liveHints(frame([null, null]), "one").hands, "none");
});

test("X9 live chips: two-hand sign flags the missing second hand, edge and shoulders", () => {
	assert.equal(liveHints(frame([hand(0.5, 0.5), null]), "two").hands, "second");
	assert.equal(liveHints(frame([hand(0.5, 0.5), hand(0.4, 0.5)]), "two").hands, "ok");
	assert.equal(liveHints(frame([hand(0.01, 0.5), null]), "one").edge, true);
	assert.equal(liveHints(frame([hand(0.5, 0.5), null], pose(0.2)), "one").shoulders, false);
	assert.equal(liveHints(frame([hand(0.5, 0.5), null], []), "one").shoulders, false);
});

test("X9 hint key round-trips and rejects junk", () => {
	const h = { hands: "second", edge: true, shoulders: false } as const;
	assert.deepEqual(decodeHints(encodeHints(h)), h);
	assert.equal(decodeHints(""), null);
	assert.ok(HAND_REASONS.has("HAND_COVERAGE") && !HAND_REASONS.has("LOW_FPS"));
});

test("X9 hand-specific copy exists in both languages and never asks one-hand signs for two hands", async () => {
	const en = (await import("../messages/en/learningStudy.ts")).default as Record<string, string>;
	const vi = (await import("../messages/vi/learningStudy.ts")).default as Record<string, string>;
	for (const key of Object.keys(en).filter((k) => /^(tip|framing|live|recovery|guideLabel|previewHint|sitBackSoYour)/.test(k))) {
		assert.ok(vi[key], key);
	}
	for (const text of [en.tipKeepSigningHandInView, en.framingOneHand, en.guideLabelOneHand, en.previewHintOneHand, en.liveHandOne, en.guideLabelUnknownHands, en.sitBackSoYourHands, en.previewHintUnknownHands]) {
		assert.doesNotMatch(text, /both hands|two hands/i);
	}
	for (const text of [vi.tipKeepSigningHandInView, vi.framingOneHand, vi.guideLabelOneHand, vi.previewHintOneHand, vi.liveHandOne, vi.guideLabelUnknownHands, vi.sitBackSoYourHands, vi.previewHintUnknownHands]) {
		assert.doesNotMatch(text, /hai tay/i);
	}
});
