import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
	adaptD1Template,
	decodeTemplate,
	dtwDistance,
	matchSign,
} from "../lib/sign-practice/matcher.ts";
import { referenceHandNearFace } from "../lib/sign-practice/quality.ts";
import type { D1Template } from "../lib/sign-practice/types.ts";
const fixtures = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/V104-occlusion-templates.json",
			import.meta.url,
		),
		"utf8",
	),
) as { id: string; words: string[]; packed: D1Template }[];
for (const fixture of fixtures) {
	const template = await adaptD1Template(fixture.packed, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: false,
		policyAllowed: true,
	});
	test(`V104 aligned occlusion properties: ${fixture.words.join(", ")}`, () => {
		for (const shift of [-2, -1, 1, 2]) {
			const source = decodeTemplate(template),
				warped = decodeTemplate(template);
			for (let t = 0; t < warped.frames; t++) {
				const j =
					t === 0 || t === warped.frames - 1
						? t
						: Math.max(0, Math.min(source.frames - 1, t + shift));
				warped.features.set(
					source.features.subarray(j * 134, (j + 1) * 134),
					t * 134,
				);
				warped.mask.set(source.mask.subarray(j * 134, (j + 1) * 134), t * 134);
				if (referenceHandNearFace(source, j) && t % 2 === 0)
					warped.mask.fill(0, t * 134 + 130, t * 134 + 132);
			}
			const aligned = matchSign(warped, template);
			const strict = dtwDistance(warped.features, source.features, {
				frames: source.frames,
				maxRun: 2,
				queryMask: warped.mask,
				referenceMask: source.mask,
			});
			assert.ok(Number.isFinite(aligned.distance));
			assert.ok(
				aligned.distance <= strict,
				`aligned occlusion cannot add missing-face penalties: ${shift}`,
			);
			for (let t = 0; t < warped.frames; t++)
				for (const d of [130, 131])
					if (warped.mask[t * 134 + d]) warped.features[t * 134 + d] += 0.7;
			assert.ok(
				matchSign(warped, template).score < aligned.score,
				`visible evidence remains required under shift ${shift}`,
			);
		}
		for (const period of [2, 3, 5]) {
			const clean = decodeTemplate(template),
				drift = decodeTemplate(template);
			for (let t = 0; t < clean.frames; t++) {
				if (referenceHandNearFace(clean, t) && t % period === 0) {
					clean.mask.fill(0, t * 134 + 130, t * 134 + 132);
					drift.mask.fill(0, t * 134 + 130, t * 134 + 132);
				} else for (const d of [130, 131]) drift.features[t * 134 + d] += 0.7;
			}
			const cleanResult = matchSign(clean, template),
				driftResult = matchSign(drift, template);
			assert.equal(cleanResult.passed(0.8), true, JSON.stringify(cleanResult));
			assert.ok(
				driftResult.score < cleanResult.score,
				"visible face evidence must contribute despite other missing frames",
			);
			if (fixture.words.includes("bánh") && period === 2) {
				assert.equal(
					driftResult.passed(0.8),
					false,
					`V103 adversarial replay: ${driftResult.score}`,
				);
				assert.ok(Math.abs(driftResult.score - 0.7423460382003977) < 1e-12);
			}
		}
		for (const mode of [
			"wrong-visible-face",
			"no-hands",
			"wrong-occluded",
		] as const) {
			const q = decodeTemplate(template);
			for (let t = 0; t < q.frames; t++) {
				for (let d = 0; d < 130; d++) {
					if (mode === "no-hands") q.mask[t * 134 + d] = 0;
					else q.features[t * 134 + d] += 1;
				}
				if (mode === "wrong-occluded" && referenceHandNearFace(q, t))
					q.mask.fill(0, t * 134 + 130, t * 134 + 132);
			}
			assert.equal(matchSign(q, template).passed(0.8), false, mode);
		}
	});
}
test("V104 real chào cờ preserves every predicate-selected hand-over-face frame", async () => {
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/chao-co.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const template = await adaptD1Template(packed, {
		dominantHand: "right",
		motion: "dynamic",
		policyAllowed: true,
		reviewed: false,
	});
	const q = decodeTemplate(template);
	const selected = [];
	for (let t = 0; t < q.frames; t++)
		if (referenceHandNearFace(q, t)) {
			selected.push(t);
			q.mask.fill(0, t * 134 + 130, t * 134 + 132);
		}
	assert.deepEqual(
		selected,
		Array.from({ length: 18 }, (_, i) => i + 9),
	);
	assert.equal(matchSign(q, template).score, 1);
	assert.equal(matchSign(q, template).passed(0.8), true);
});
test("V104 DTW uses reference j permission for query i, including off-diagonal paths", () => {
	const frames = 4,
		dims = 134;
	const r = new Float64Array(frames * dims),
		q = r.slice(),
		rm = new Uint8Array(r.length).fill(1),
		qm = rm.slice();
	// Unique hand phases force the shifted path (0,0), (1,0), (2,1), (3,2), (3,3).
	for (let t = 0; t < frames; t++)
		for (let d = 0; d < 130; d++) r[t * dims + d] = t === 0 ? 0 : 1;
	for (let t = 0; t < frames; t++)
		for (let d = 0; d < 130; d++) q[t * dims + d] = t < 2 ? 0 : 1;
	qm.fill(0, dims + 130, dims + 132);
	const options = { frames, queryMask: qm, referenceMask: rm, maxRun: 2 };
	const permitted = dtwDistance(q, r, {
		...options,
		referenceFaceOptional: [true, false, false, false],
	});
	const wrongIndex = dtwDistance(q, r, {
		...options,
		referenceFaceOptional: [false, true, false, false],
	});
	assert.equal(permitted, 0);
	assert.ok(wrongIndex > 0);
});
