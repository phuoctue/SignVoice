import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateTier } from "./V119-tier.mjs";
import { matchSign } from "../lib/sign-practice/matcher.ts";

import { fixture } from "./V119-fixtures.mjs";

test("V119 experimental tier follows graded bounded-gap production scoring", () => {
	const { query, template } = fixture();
	const r = evaluateTier(query, template);
	assert.equal(r.soft, false);
	assert.equal(r.passed, matchSign(query, template).passed(.5));
	assert.equal(r.score, matchSign(query, template).score);
	assert.ok(r.score > .49);
	assert.equal(r.tips.length, 0);
});

test("V119 experimental tier follows graded sparse-evidence production scoring", () => {
	const { query, template } = fixture("sparse-coverage");
	assert.equal(matchSign(query, template).quality.usable, true);
	const r = evaluateTier(query, template);
	assert.equal(r.coverage, .5);
	assert.equal(r.passed, matchSign(query, template).passed(.5));
	assert.equal(r.soft, false);
	assert.equal(r.score, matchSign(query, template).score);
});

test("V119 soft tier cannot bypass absent hands, wrong signs, phase or capture requirements", () => {
	for (const mode of ["no-hands", "one-hand", "wrong-partial", "reversed", "too-short", "wrong-handed"]) {
		const { query, template } = fixture(mode);
		if (mode === 'too-short') query.capture.durationMs = 249;
		assert.equal(evaluateTier(query, template).passed, false, mode);
	}
});

test("V119 weak observed geometry cannot exploit a high overall score", () => {
	const { query, template } = fixture();
	for (let t = 0; t < 32; t++) for (let d = 0; d < 126; d++) query.features[t * 134 + d] += d % 2 ? .018 : -.018;
	const r = evaluateTier(query, template);
	const clean = fixture();
	assert.ok(r.score < evaluateTier(clean.query, clean.template).score);
	assert.ok(r.observed < .95);
	assert.equal(r.soft, false);
	assert.equal(r.passed, matchSign(query, template).passed(.5));
});

test("V119 grades excessive gaps and preserves the 50% strict pass bar", () => {
	const { query, template } = fixture();
	query.capture.maxHandGapMs = [501, 0];
	assert.equal(evaluateTier(query, template).passed, matchSign(query, template).passed(.5));
	assert.ok(matchSign(query, template).quality.penalties.includes("HAND_GAP"));
	const clean = fixture("clean");
	assert.equal(evaluateTier(clean.query, clean.template).passed, matchSign(clean.query, clean.template).passed(.5));
});
