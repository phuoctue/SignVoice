import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type {
	LandmarkClip,
	NormalizedClip,
	SignTemplate,
} from "../lib/sign-practice/index.ts";
import {
	adaptD1Template,
	decodeTemplate,
	dtwDistance,
	matchSign,
	normalizeClip,
} from "../lib/sign-practice/index.ts";

const golden = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/python-golden.json",
			import.meta.url,
		),
		"utf8",
	),
);
function floats(encoded: string, size: 4 | 8): number[] {
	const bytes = Buffer.from(encoded, "base64");
	return Array.from({ length: bytes.length / size }, (_, i) =>
		size === 4 ? bytes.readFloatLE(i * size) : bytes.readDoubleLE(i * size),
	);
}
function raw(): LandmarkClip {
	const h = floats(golden.handsF64LE, 8),
		p = floats(golden.poseF64LE, 8);
	return {
		fps: 10,
		aspect: 1,
		mirrored: false,
		dominantHand: "right",
		frames: Array.from({ length: 8 }, (_, i) => ({
			timestampMs: i * 100,
			hands: [0, 1].map((s) =>
				Array.from({ length: 21 }, (_, j) =>
					h.slice(i * 126 + s * 63 + j * 3, i * 126 + s * 63 + j * 3 + 3),
				),
			),
			pose: Array.from({ length: 33 }, (_, j) =>
				p.slice(i * 132 + j * 4, i * 132 + j * 4 + 4),
			),
		})),
	};
}
function normalized(clip = raw()) {
	return normalizeClip(clip, { frames: 32 });
}
function template(clip: NormalizedClip): SignTemplate {
	return {
		version: 1,
		featureSchema: "signvoice-hands-pose-134-v1",
		frames: clip.frames,
		dimensions: 134,
		fps: clip.fps,
		scale: 0.0001,
		features: Array.from(clip.features, (x) =>
			Number.isFinite(x) ? Math.round(x / 0.0001) : 0,
		),
		mask: Array.from(clip.mask),
		timestampsMs: Array.from(clip.timestampsMs),
		mirrored: false,
		dominantHand: "right",
		allowMirror: false,
		motion: "dynamic",
		quality: { usable: true },
	};
}
const threshold = 0.8; // Test policy only; no production calibration.

test("DTW matches the Python golden real clips within 1e-5", () => {
	const refs = floats(golden.referencesF32LE, 4),
		size = 32 * 134;
	for (let i = 0; i < 2; i++)
		assert.ok(
			Math.abs(
				dtwDistance(refs.slice(0, size), refs.slice(i * size, (i + 1) * size)) -
					golden.distances[i],
			) <= 1e-5,
		);
});
test("the time band and repetition limit prevent arbitrary phase stretching", () => {
	const query = [0, 0, 0, 0, 1, 1, 1, 1].flatMap((v) => Array(134).fill(v));
	const ref = [0, 1, 1, 1, 1, 1, 1, 1].flatMap((v) => Array(134).fill(v));
	assert.equal(dtwDistance(query, ref, { frames: 8 }), 0);
	assert.equal(dtwDistance(query, ref, { frames: 8, band: 0 }), 3 / 8);
	assert.ok(dtwDistance(query, ref, { frames: 8, maxRun: 1 }) > 0);
});
test("normalization agrees with Python on fully observed landmarks", () => {
	const expected = floats(golden.normalizedF32LE, 4),
		actual = normalized();
	actual.features.forEach((x, i) => {
		assert.ok(Math.abs(x - expected[i]) <= 1e-5, `dimension ${i}`);
	});
});
test("small noise and translation/scale preserve a passing match", () => {
	const ref = template(normalized()),
		clip = raw();
	for (const frame of clip.frames) {
		for (const hand of frame.hands)
			for (const point of hand ?? []) {
				point[0] = point[0] * 0.7 + 0.1;
				point[1] = point[1] * 0.7 + 0.2;
				point[2] *= 0.7;
			}
		for (const point of frame.pose) {
			point[0] = point[0] * 0.7 + 0.1;
			point[1] = point[1] * 0.7 + 0.2;
			point[2] *= 0.7;
		}
	}
	const hand = clip.frames[3].hands[0];
	assert.ok(hand);
	hand[5][0] += 0.0001;
	assert.equal(matchSign(normalized(clip), ref).passed(threshold), true);
});
test("invalid clips fail and low cadence receives graded feedback; pose is optional", () => {
	const ref = template(normalized());
	for (const kind of [
		"frozen",
		"reverse",
		"missing",
		"pose",
		"fps",
		"nan",
	] as const) {
		const clip = raw();
		if (kind === "frozen")
			clip.frames = clip.frames.map((f) => ({
				...structuredClone(clip.frames[4]),
				timestampMs: f.timestampMs,
			}));
		if (kind === "reverse")
			clip.frames = clip.frames
				.toReversed()
				.map((f, i) => ({ ...f, timestampMs: i * 100 }));
		if (kind === "missing") for (const f of clip.frames) f.hands[0] = null;
		if (kind === "pose") for (const f of clip.frames) f.pose[11][3] = 0;
		if (kind === "fps")
			clip.frames.forEach((f, i) => {
				f.timestampMs = i * 300;
			});
		if (kind === "nan") {
			const hand = clip.frames[3].hands[0];
			assert.ok(hand);
			hand[0][0] = NaN;
		}
		const result = matchSign(normalized(clip), ref);
		if (kind === "pose") { assert.equal(result.passed(.7), true, kind); continue; }
		assert.equal(result.passed(threshold), false, kind);
		if (kind === "nan" || kind === "frozen") assert.ok(result.reasons.length, kind);
		else assert.ok(Number.isFinite(result.score) && result.score < (kind === "fps" ? threshold : .5), kind);
	}
});
test("long gaps retain missing masks and conditional missing cost", () => {
	const clip = raw();
	for (const frame of clip.frames.slice(2, 6)) frame.hands[0] = null;
	for (const frame of clip.frames.slice(4)) frame.timestampMs += 1500;
	const query = normalized(clip),
		ref = normalized();
	assert.equal(query.mask[12 * 134], 0);
	assert.ok(Number.isNaN(query.features[12 * 134]));
	assert.ok(
		dtwDistance(query.features, ref.features, {
			queryMask: query.mask,
			referenceMask: ref.mask,
		}) > 0,
	);
	const both = new Uint8Array(query.mask.length);
	assert.equal(
		dtwDistance(query.features, query.features, {
			queryMask: both,
			referenceMask: both,
		}),
		Infinity,
	);
});
test("mirror correction is explicit and dominant-hand adaptation requires template permission", () => {
	const clip = raw(),
		ref = template(normalized());
	clip.mirrored = true;
	for (const f of clip.frames) {
		for (const h of f.hands) for (const p of h ?? []) p[0] = 1 - p[0];
		for (const p of f.pose) p[0] = 1 - p[0];
	}
	assert.equal(matchSign(normalized(clip), ref).passed(threshold), false);
	assert.equal(
		matchSign(
			normalizeClip(clip, { frames: 32, correctMirror: true }),
			ref,
		).passed(threshold),
		true,
	);
	const left = normalized();
	left.dominantHand = "left";
	assert.equal(matchSign(left, ref).passed(threshold), false);
	assert.throws(() =>
		normalizeClip(raw(), {
			targetDominantHand: "left",
			adaptDominantHand: true,
			allowMirror: false,
		}),
	);
});
test("an explicitly permitted dominant-hand reflection maps back to the reference", () => {
	const clip = raw(),
		ref = template(normalized());
	clip.dominantHand = "left";
	for (const f of clip.frames) {
		f.hands.reverse();
		for (const h of f.hands) for (const p of h ?? []) p[0] = 1 - p[0];
		for (const p of f.pose) p[0] = 1 - p[0];
	}
	const query = normalizeClip(clip, {
		frames: 32,
		targetDominantHand: "right",
		adaptDominantHand: true,
		allowMirror: true,
	});
	assert.equal(matchSign(query, ref).passed(threshold), false);
	assert.equal(
		matchSign(query, { ...ref, allowMirror: true }).passed(threshold),
		true,
	);
});
test("a one-hand template does not require an absent second hand", () => {
	const clip = raw();
	for (const f of clip.frames) f.hands[0] = null;
	const ref = template(normalized(clip));
	assert.equal(matchSign(normalized(clip), ref).passed(threshold), true);
});
test("template validation rejects corrupted masks, int16, scale, shape and nonfinite data", () => {
	const ref = template(normalized());
	assert.ok(decodeTemplate(ref).features.length);
	for (const patch of [
		{ version: 2 },
		{ scale: NaN },
		{ fps: 0 },
		{ features: [1] },
		{ features: Array.from(ref.features, (x, i) => (i ? x : 32768)) },
		{ mask: Array.from(ref.mask, (x, i) => (i ? x : 2)) },
	]) {
		const result = matchSign(normalized(), {
			...ref,
			...patch,
		} as SignTemplate);
		assert.equal(result.passed(0), false);
	}
	const result = matchSign(normalized(), ref);
	assert.equal(result.passed(NaN), false);
	assert.equal(result.passed(-1), false);
	assert.equal(result.passed(2), false);
});
test("D1 gzip/int16/bitmask adapter respects observed masks and requires manual review", async () => {
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const review = {
		dominantHand: "right" as const,
		motion: "dynamic" as const,
		reviewed: false,
	};
	const unavailable = await adaptD1Template(packed, review);
	assert.equal(matchSign(normalized(), unavailable).passed(threshold), false);
	const ref = await adaptD1Template(packed, { ...review, reviewed: true });
	assert.equal(matchSign(normalized(), ref).passed(threshold), true);
	const decoded = decodeTemplate(ref),
		expected = floats(golden.normalizedF32LE, 4);
	decoded.features.forEach((x, i) => {
		assert.ok(Math.abs(x - expected[i]) <= 0.000501);
	});
	const bad = structuredClone(packed);
	bad.features.count--;
	await assert.rejects(adaptD1Template(bad, review));
	const missing = structuredClone(packed);
	missing.observedMask.data = Buffer.alloc((32 * 134) / 8).toString("base64");
	assert.equal(
		matchSign(
			normalized(),
			await adaptD1Template(missing, { ...review, reviewed: true }),
		).passed(0),
		false,
	);
});
test("missing fingers and corrupted timing fail; partial phases receive graded feedback", () => {
	const ref = template(normalized());
	for (const kind of ["fingers", "face", "phase", "time"] as const) {
		const query = normalized();
		if (kind === "time") query.timestampsMs[4] = NaN;
		if (kind === "phase")
			for (let t = 0; t < query.frames; t++)
				for (const d of [126, 127, 128, 129])
					query.features[t * 134 + d] =
						query.features[d] +
						(query.features[t * 134 + d] - query.features[d]) * 0.3;
		if (kind === "fingers")
			for (let t = 0; t < query.frames; t++)
				for (let d = 3; d < 63; d++)
					if (d < 27 || d >= 30) {
						query.mask[t * 134 + d] = 0;
						query.features[t * 134 + d] = NaN;
					}
		if (kind === "face")
			for (let t = 0; t < query.frames; t++)
				for (const d of [130, 131]) {
					query.mask[t * 134 + d] = 0;
					query.features[t * 134 + d] = NaN;
				}
		assert.equal(matchSign(query, ref).passed(threshold), kind === "face" || kind === "phase", kind);
	}
});
test("static signs can hold with natural jitter but exactly frozen frames are rejected", () => {
	const clip = raw();
	clip.frames = clip.frames.map((f) => ({
		...structuredClone(clip.frames[4]),
		timestampMs: f.timestampMs,
	}));
	const ref = { ...template(normalized(clip)), motion: "static" as const };
	assert.equal(matchSign(normalized(clip), ref).passed(threshold), false);
	clip.frames.forEach((f, i) => {
		const hand = f.hands[0];
		assert.ok(hand);
		hand[5][0] += (i % 2) * 0.00001;
	});
	assert.equal(matchSign(normalized(clip), ref).passed(threshold), true);
});

test("policy-authorized deployed D1 template keeps QC warnings and observed evidence", async () => {
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/ban-khoe-khong.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const review = {
		dominantHand: "right" as const,
		motion: "dynamic" as const,
		reviewed: false,
		policyAllowed: true,
	};
	const ref = await adaptD1Template(packed, review);
	assert.equal(ref.quality.usable, true);
	const decoded = decodeTemplate(ref);
	assert.ok(
		Math.abs(
			decoded.mask.reduce((a, b) => a + b, 0) / decoded.mask.length -
				packed.quality.observedFeatureCoverage,
		) < 1e-10,
	);
	const denied = { ...review, policyAllowed: false };
	assert.equal((await adaptD1Template(packed, denied)).quality.usable, false);
	for (const flag of ["FEATURE_INT16_SATURATION", "UNKNOWN_QC_FAILURE"]) {
		const invalid = structuredClone(packed);
		invalid.quality.qcFlags.push(flag);
		assert.equal(
			(await adaptD1Template(invalid, review)).quality.usable,
			false,
		);
	}
	const clipped = structuredClone(packed);
	clipped.quality.quantizationClippedValues = 1;
	assert.equal((await adaptD1Template(clipped, review)).quality.usable, false);
	const result = matchSign(normalized(), ref);
	assert.equal(
		result.passed(0.8),
		false,
		"unrelated golden sign must not pass the real reference",
	);
	const missing = normalized();
	missing.mask.fill(0);
	assert.equal(matchSign(missing, ref).quality.usable, false);
	assert.equal(
		matchSign(missing, ref).passed(0),
		false,
		"missing observations cannot pass even at zero threshold",
	);
});
