import assert from "node:assert/strict";
import { test } from "node:test";
import { assessQuality } from "../lib/sign-practice/quality.ts";
import { decodeTemplate } from "../lib/sign-practice/matcher.ts";
import { FEATURE_SCHEMA } from "../lib/sign-practice/types.ts";

export function independentMisses() {
	const template = {
		version: 1,
		featureSchema: FEATURE_SCHEMA,
		frames: 32,
		dimensions: 134,
		fps: 24,
		scale: 0.001,
		features: Int16Array.from({ length: 32 * 134 }, (_, i) =>
			i % 134 >= 132 ? 400 : Math.floor(i / 134),
		),
		mask: new Uint8Array(32 * 134).fill(1),
		timestampsMs: Array.from({ length: 32 }, (_, t) => t * 100),
		mirrored: false,
		dominantHand: "right",
		allowMirror: false,
		motion: "static",
		quality: { usable: true },
	};
	for (let t = 0; t < 12; t++) template.mask.fill(0, t * 134, t * 134 + 63);
	const reference = decodeTemplate(template),
		query = decodeTemplate({
			...template,
			mask: new Uint8Array(32 * 134).fill(1),
		});
	for (let t = 20; t < 32; t++) query.mask.fill(0, t * 134, t * 134 + 63);
	return { template, reference, query };
}

test("V118 diagnosis grades independent tracking misses before temporal alignment", () => {
	const { template, reference, query } = independentMisses();
	const result = assessQuality(query, reference, template);
	// The independently counted candidate was rejected by the hard-impostor ROC.
	assert.deepEqual(result.reasons, []);
	assert.equal(result.quality.scoreCap, 1);
	assert.ok(result.quality.penalties.length);
	assert.equal(result.quality.coverage, 1);
	for (let t = 0; t < 32; t++) query.mask[t * 134 + 4] = 0;
	assert.ok(
		assessQuality(query, reference, template).quality.penaltyFactor < 1,
	);
});
