import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptD1Template, matchSign, componentScore } from "../lib/sign-practice/matcher.ts";
import { attempt } from "./V115-speed-benchmark.mjs";

const fixture = JSON.parse(
	readFileSync(
		new URL("./fixtures/V115-speed-corpus.json", import.meta.url),
		"utf8",
	),
);
const templates = await Promise.all(
	fixture.corpus.map(async ({ packed }) =>
		adaptD1Template(packed, {
			dominantHand: "right",
			motion: "dynamic",
			reviewed: false,
			policyAllowed: true,
		}),
	),
);

test("V122 valid short spans receive graded geometry credit while flashes fail", () => {
	let checked = 0;
	for (const template of templates) {
		const { query } = attempt(template, 2.5);
		const result = matchSign(query, template);
		if (query.capture.durationMs >= 1000 || !result.quality.usable) continue;
		if (result.distance > 0.053 && result.distance < 0.079) {
			assert.ok(result.score > 0 && result.score <= 1);
			assert.equal(result.passed(.5), result.score >= .5);
			assert.equal(matchSign({...query, capture:{...query.capture, durationMs:249}}, template).score, 0);
			checked++;
		}
		if (result.distance <= 0.04)
			assert.ok(
				Math.abs(result.score - componentScore(result.components) * (result.quality.penaltyFactor ?? 1)) < 1e-12,
			);
	}
	assert.ok(
		checked > 0,
		"exercise ambiguous geometry near the old decision boundary",
	);
});
