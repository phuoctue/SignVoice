import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateTier } from "./V119-tier.mjs";
import { matchSign } from "../lib/sign-practice/matcher.ts";

import { fixture } from "./V119-fixtures.mjs";

test("V119 strong observed evidence can recover bounded gaps without inflating score", () => {
	const { query, template } = fixture();
	const r = evaluateTier(query, template);
	assert.equal(r.soft, true);
	assert.equal(r.passed, true);
	assert.equal(r.score, 1);
	assert.equal(r.tips.length, 1);
});

test("V119 bounded template-relative sparse coverage can pass only with strong scores", () => {
	const { query, template } = fixture("sparse-coverage");
	assert.equal(matchSign(query, template).passed(.5), false);
	const r = evaluateTier(query, template);
	assert.equal(r.coverage, .5);
	assert.equal(r.passed, true);
	assert.equal(r.soft, true);
	assert.equal(r.score, matchSign(query, template).score);
});

test("V119 soft tier cannot bypass absent hands, wrong signs, phase or capture requirements", () => {
	for (const mode of ["no-hands", "one-hand", "wrong-partial", "reversed", "too-short", "wrong-handed"]) {
		const { query, template } = fixture(mode);
		assert.equal(evaluateTier(query, template).passed, false, mode);
	}
});

test("V119 weak observed geometry cannot exploit a high overall score", () => {
	const { query, template } = fixture();
	for (let t = 0; t < 32; t++) for (let d = 0; d < 126; d++) query.features[t * 134 + d] += d % 2 ? .018 : -.018;
	const r = evaluateTier(query, template);
	assert.ok(r.score > .9);
	assert.ok(r.observed < .95);
	assert.equal(r.passed, false);
});

test("V119 rejects excessive gaps and preserves the 50% strict pass bar", () => {
	const { query, template } = fixture();
	query.capture.maxHandGapMs = [501, 0];
	assert.equal(evaluateTier(query, template).passed, false);
	const clean = fixture("clean");
	assert.equal(evaluateTier(clean.query, clean.template).passed, matchSign(clean.query, clean.template).passed(.5));
});
