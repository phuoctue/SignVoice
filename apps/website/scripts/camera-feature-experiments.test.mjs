import assert from "node:assert/strict";
import test from "node:test";
import { featureDistance, featureVector, penalizedScore } from "./camera-feature-experiments.mjs";

function hand() {
	const features = new Float64Array(4 * 134), mask = new Uint8Array(features.length);
	for (let t = 0; t < 4; t++) {
		for (let j = 0; j < 21; j++) {
			features.set([j % 4 / 10, Math.floor(j / 4) / 10, (j % 3) / 20], t * 134 + j * 3);
			mask.fill(1, t * 134 + j * 3, t * 134 + j * 3 + 3);
		}
		features.set([t / 10, t * t / 20], t * 134 + 126);
		mask.fill(1, t * 134 + 126, t * 134 + 128);
	}
	return { features, mask, frames: 4 };
}

test("three descriptors distinguish geometry while missing evidence stays missing", () => {
	for (const kind of ["palm", "fingers", "wrist"]) {
		const a = hand(), b = hand();
		assert.equal(featureDistance(featureVector(a, kind), featureVector(b, kind)), 0);
		for (let t = 0; t < b.frames; t++) {
			if (kind === "wrist") b.features[t * 134 + 126] *= -1;
			else b.features[t * 134 + (kind === "palm" ? 5 : 8) * 3 + 2] += 0.5;
		}
		assert.ok(featureDistance(featureVector(a, kind), featureVector(b, kind)) > 0);
		b.mask.fill(0);
		assert.equal(featureDistance(featureVector(a, kind), featureVector(b, kind)), null);
	}
});

test("wrist path is translation invariant; zero-area palm has no orientation", () => {
	const a = hand(), b = hand();
	for (let t = 0; t < b.frames; t++) b.features[t * 134 + 126] += 10;
	assert.ok(featureDistance(featureVector(a, "wrist"), featureVector(b, "wrist")) < 1e-12);
	a.features.fill(0);
	assert.equal(featureVector(a, "palm").filter(Number.isFinite).length, 0);
});

test("continuous feature penalty cannot create a pass and missing evidence is neutral", () => {
	assert.equal(penalizedScore(0.7, null, 1), 0.7);
	assert.equal(penalizedScore(0.7, 0, 1), 0.7);
	assert.ok(penalizedScore(0.7, 1, 1) < 0.5);
	assert.ok(penalizedScore(0.49, 0.1, 1) < 0.5);
});
