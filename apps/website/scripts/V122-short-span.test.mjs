import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptD1Template, matchSign } from "../lib/sign-practice/matcher.ts";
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

test("V122 short spans require stronger geometry while preserving close replays", () => {
	let checked = 0;
	for (const template of templates) {
		const { query } = attempt(template, 2.5);
		const result = matchSign(query, template);
		if (query.capture.durationMs >= 1000 || !result.quality.usable) continue;
		if (result.distance > 0.053 && result.distance < 0.079) {
			assert.equal(
				result.passed(0.5),
				false,
				`ambiguous short replay distance ${result.distance}`,
			);
			checked++;
		}
		if (result.distance <= 0.04)
			assert.ok(
				Math.abs(result.score - Math.min(result.quality.scoreCap ?? 1,
					Math.exp(-result.distance / 0.24) * (0.95 + 0.05 * Math.min(1, result.quality.coverage)))) < 1e-12,
			);
	}
	assert.ok(
		checked > 0,
		"exercise ambiguous geometry near the old decision boundary",
	);
});
