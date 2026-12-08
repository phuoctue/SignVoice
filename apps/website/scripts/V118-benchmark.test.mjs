import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { performance } from "node:perf_hooks";
import {
	adaptD1Template,
	decodeTemplate,
	matchSign,
} from "../lib/sign-practice/matcher.ts";
import { normalizeClip } from "../lib/sign-practice/normalize.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { benchmark, fixtureCalibration, review } from "./V118-benchmark.mjs";

const fixture = JSON.parse(
	readFileSync(
		new URL("./fixtures/V115-speed-corpus.json", import.meta.url),
		"utf8",
	),
);

test("V118 deterministic reconstruction subset uses under 30 CPU seconds and keeps raw gates", async (t) => {
	const started = performance.now();
	const cpuStarted = process.cpuUsage();
	const ids = new Set(
		fixture.targets.slice(0, 2).flatMap((t) => [t.id, ...t.impostors]),
	);
	const corpus = await Promise.all(
		fixture.corpus
			.filter((x) => ids.has(x.id))
			.map(async (x) => {
				const template = await adaptD1Template(x.packed, review);
				return { ...x, template, clip: decodeTemplate(template) };
			}),
	);
	const result = await benchmark(corpus);
	assert.equal(result.rows.length, 7);
	for (const row of result.rows) {
		assert.equal(row.genuine.total, corpus.length * 4);
		assert.equal(
			row.genuine.histogram.reduce((a, b) => a + b),
			row.genuine.total,
		);
		for (const item of Object.values(row.impostors))
			assert.equal(item.before, item.after);
	}
	const cpu = process.cpuUsage(cpuStarted), cpuMs = (cpu.user + cpu.system) / 1000;
	const wallMs = performance.now() - started;
	t.diagnostic(`V118 CPU ${cpuMs.toFixed(0)}ms, wall ${wallMs.toFixed(0)}ms`);
	// Concurrent test files compete for CPU; retain the compute budget and a bounded wall-clock watchdog.
	assert.ok(cpuMs < 30000, `CPU ${cpuMs}ms`);
	assert.ok(wallMs < 120000, `wall ${wallMs}ms`);
});

test("V118 real pixel capture statistics and regression similarity stay reproducible", async () => {
	const r = await fixtureCalibration();
	assert.equal(r.pixel.sourceFrames, 46);
	assert.ok(Math.abs(r.pixel.capture.fps - 6.740099804402304) < 1e-10);
	assert.ok(r.pixel.score >= .55 && r.pixel.score <= 1);
	assert.deepEqual(r.pixel.reasons, []);
});

test("V118 keeps an explicitly supplied baseline separate from the current matcher", async () => {
	const corpus = await Promise.all(fixture.corpus.slice(0, 2).map(async (item) => {
		const template = await adaptD1Template(item.packed, review);
		return { ...item, template, clip: decodeTemplate(template) };
	}));
	const result = await benchmark(corpus, () => ({
		score: 1, distance: 0, reasons: [], passed: () => true,
	}));
	const genuine = result.attempts.filter((x) => x.kind === "genuine");
	assert.equal(genuine.length, 8);
	assert.ok(genuine.every((x) => x.before.score === 1));
	assert.ok(genuine.some((x) => x.after.score < 1));
	const tuned = await benchmark(corpus, matchSign, { scoreScale: .001 });
	assert.ok(tuned.attempts.some((x) => x.before.score > x.after.score));
});

test("V118 camera distance preserves body trajectory and explicit mirror correction retains anatomy", async () => {
	const pixel = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/reference-pixel-replay.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const raw = {
		frames: pixel.source,
		aspect: pixel.aspect,
		fps: 6.74,
		dominantHand: "right",
		mirrored: false,
	};
	const base = normalizeClip(raw, { frames: 32 });
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/ban-khoe-khong.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const realTemplate = await adaptD1Template(packed, review);
	for (const scale of [0.8, 1.25])
		for (const mirrored of [false, true]) {
			const point = (p) => {
				const x = 0.5 + (p[0] - 0.5) * scale + 0.025;
				return [
					mirrored ? 1 - x : x,
					0.5 + (p[1] - 0.5) * scale - 0.02,
					p[2] * scale,
					...p.slice(3),
				];
			};
			const transformed = {
				...raw,
				mirrored,
				frames: raw.frames.map((f) => ({
					...f,
					hands: f.hands.map((h) => h?.map(point) ?? null),
					pose: f.pose.map(point),
				})),
			};
			const changed = normalizeClip(transformed, {
				frames: 32,
				correctMirror: mirrored,
			});
			assert.deepEqual(changed.mask, base.mask);
			for (let i = 0; i < base.features.length; i++)
				if (base.mask[i] && i % 134 >= 126)
					assert.ok(
						Math.abs(changed.features[i] - base.features[i]) < 1e-10,
						JSON.stringify({
							scale,
							mirrored,
							i,
							before: base.features[i],
							after: changed.features[i],
						}),
					);
			// The absolute .015 palm floor limits shape invariance for very small hands.
			const unreflect = (p) => [mirrored ? 1 - p[0] : p[0], ...p.slice(1)];
			const extracted = extractClip(
				transformed.frames.map((f) => ({
					...f,
					hands: f.hands.map((h) => h?.map(unreflect) ?? null),
					pose: f.pose.map(unreflect),
				})),
				raw.aspect,
				"right",
			);
			const result = matchSign(
				{ ...extracted, mask: extracted.observedMask },
				realTemplate,
			);
			assert.equal(
				result.quality.usable,
				true,
				JSON.stringify({ scale, mirrored, result }),
			);
			assert.ok(result.score >= .55, "X2 coherent motion survives framing changes");
			assert.equal(result.passed(.5), true);
		}
	assert.throws(
		() =>
			normalizeClip(
				{ ...raw, dominantHand: "left" },
				{ targetDominantHand: "right", adaptDominantHand: true },
			),
		/permission/,
	);
	assert.throws(
		() =>
			extractClip(
				raw.frames.map((f) => ({ ...f, hands: [null, null] })),
				raw.aspect,
				"right",
			),
		/NO_USABLE_HANDS/,
	);
	const absent = { ...base, mask: new Uint8Array(base.mask.length) };
	const template = {
		version: 1,
		featureSchema: "signvoice-hands-pose-134-v1",
		frames: 32,
		dimensions: 134,
		fps: base.fps,
		scale: 0.001,
		features: Int16Array.from(base.features, (v) =>
			Number.isFinite(v) ? Math.round(v * 1000) : 0,
		),
		mask: base.mask,
		timestampsMs: base.timestampsMs,
		mirrored: false,
		dominantHand: "right",
		allowMirror: false,
		motion: "dynamic",
		quality: { usable: true },
	};
	assert.equal(matchSign(absent, template).passed(0.5), false);
	const reflect = (p) => [1 - p[0], ...p.slice(1)];
	const left = normalizeClip(
		{
			...raw,
			dominantHand: "left",
			frames: raw.frames.map((f) => ({
				...f,
				hands: f.hands.toReversed().map((h) => h?.map(reflect) ?? null),
				pose: f.pose.map(reflect),
			})),
		},
		{
			frames: 32,
			targetDominantHand: "right",
			adaptDominantHand: true,
			allowMirror: true,
		},
	);
	assert.equal(
		matchSign(left, { ...template, allowMirror: true }).passed(0.5),
		true,
	);
	assert.equal(matchSign(left, template).passed(0.5), false);
});
