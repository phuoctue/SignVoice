import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	adaptD1Template,
	decodeTemplate,
	matchSign,
} from "../lib/sign-practice/matcher.ts";
import { ActiveSpan } from "../lib/sign-practice/capture/active-span.ts";
import { recordingDurationMs } from "../lib/sign-practice/capture/duration.ts";

export const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];
export const variants = ["uniform", "fast-start", "fast-end", "jitter-drop"];
export const scoreScales = [0.2, 0.16, 0.12, 0.1, 0.085];
const calibrations = [0.04, 0.06, 0.08].flatMap((knee) =>
	[2, 4, 8].map((tail) => ({ knee, tail })),
);
const dims = 134;

// Sample only observed coordinates; missing detector evidence never becomes a zero.
function sample(clip, phase) {
	const x = phase * (clip.frames - 1),
		a = Math.floor(x),
		b = Math.min(a + 1, clip.frames - 1);
	const weight = x - a,
		nearest = weight < 0.5 ? a : b;
	const features = new Float64Array(dims),
		mask = new Uint8Array(dims);
	for (let d = 0; d < dims; d++) {
		mask[d] = clip.mask[nearest * dims + d];
		const left = clip.features[a * dims + d],
			right = clip.features[b * dims + d];
		features[d] =
			Number.isFinite(left) && Number.isFinite(right)
				? left + (right - left) * weight
				: clip.features[nearest * dims + d];
	}
	return { features, mask };
}

/** Feature-domain replay of real D1 landmarks, with finite camera sampling at 24 fps.
 * This cannot model detector failures induced by real motion blur or signer anatomy. */
export function attempt(
	template,
	speed,
	variant = "uniform",
	budget = Infinity,
) {
	const source = decodeTemplate(template),
		duration = source.capture.durationMs / speed;
	let budgetStart = 0;
	if (Number.isFinite(budget)) {
		for (let time = 0; time <= duration; time += 1000 / 24) {
			const u = time / duration;
			const phase =
				variant === "fast-start"
					? 1 - (1 - u) ** 1.6
					: variant === "fast-end"
						? u ** 1.6
						: u;
			const row = sample(source, phase);
			if ([0, 1].some((h) => row.mask[h * 63 + 27])) {
				budgetStart = time;
				break;
			}
		}
	}
	const end = Math.min(duration, budgetStart + budget),
		count = Math.max(2, Math.floor((end * 24) / 1000) + 1);
	let samples = [];
	for (let t = 0; t < count; t++) {
		if (variant === "jitter-drop" && t > 0 && t < count - 1 && t % 11 === 5)
			continue;
		const time = (t * end) / (count - 1),
			u = time / duration;
		const phase =
			variant === "fast-start"
				? 1 - (1 - u) ** 1.6
				: variant === "fast-end"
					? u ** 1.6
					: u;
		const row = sample(source, phase);
		if (variant === "jitter-drop")
			for (let d = 0; d < 132; d++)
				if (row.mask[d]) row.features[d] += 0.002 * Math.sin(t * 17 + d * 13);
		samples.push({ ...row, time });
	}
	// Invert weighted local coordinates for segmentation only; matching uses the original features.
	const landmarks = samples.map((row) => ({
		timestampMs: row.time,
		pose: [],
		hands: [0, 1].map((h) => {
			if (!row.mask[126 + h * 2] || !row.mask[h * 63 + 27]) return null;
			return Array.from({ length: 21 }, (_, j) => [
				0.5 +
					(row.features[126 + h * 2] / 0.65) * 0.3 +
					(row.features[h * 63 + j * 3] / 0.15) * 0.05,
				0.5 +
					(row.features[127 + h * 2] / 0.65) * 0.3 +
					(row.features[h * 63 + j * 3 + 1] / 0.15) * 0.05,
				(row.features[h * 63 + j * 3 + 2] / 0.15) * 0.05,
			]);
		}),
	}));
	const span = new ActiveSpan(
		template.motion,
		Math.min(3500, source.capture.durationMs * 0.6),
	);
	for (const frame of landmarks) if (span.push(frame, 1)) break;
	const selected = span.finish();
	if (selected.frames.length >= 2) {
		const first = selected.frames[0].timestampMs,
			last = selected.frames.at(-1).timestampMs;
		samples = samples.filter((row) => row.time >= first && row.time <= last);
		// Like extractClip, crop to the first and last visible hand observations.
		const visible = samples
			.map((row, i) =>
				[0, 1].some((h) => row.mask[126 + h * 2] && row.mask[h * 63 + 27])
					? i
					: -1,
			)
			.filter((i) => i >= 0);
		if (visible.length >= 2)
			samples = samples.slice(visible[0], visible.at(-1) + 1);
	}
	const startTime = samples[0].time,
		queryEnd = samples.at(-1).time,
		queryDuration = queryEnd - startTime;
	const query = {
		...source,
		features: new Float64Array(source.features.length),
		mask: new Uint8Array(source.mask.length),
		timestampsMs: Float64Array.from(
			{ length: source.frames },
			(_, i) => startTime + (i * queryDuration) / (source.frames - 1),
		),
		capture: {
			...source.capture,
			sourceFrames: samples.length,
			durationMs: queryDuration,
			fps: ((samples.length - 1) * 1000) / queryDuration,
			maxHandGapMs: [0, 0],
		},
	};
	query.fps = query.capture.fps;
	// extractClip uses an index grid after capture, so dropped frames shift phase.
	for (let t = 0; t < source.frames; t++) {
		const x = (t * (samples.length - 1)) / (source.frames - 1),
			a = Math.floor(x),
			b = Math.min(a + 1, samples.length - 1);
		const f = x - a,
			nearest = f < 0.5 ? a : b;
		for (let d = 0; d < dims; d++) {
			const k = t * dims + d,
				left = samples[a].features[d],
				right = samples[b].features[d];
			query.mask[k] = samples[a].mask[d] & samples[b].mask[d];
			query.features[k] =
				Number.isFinite(left) && Number.isFinite(right)
					? left + (right - left) * f
					: samples[nearest].features[d];
		}
	}
	for (let h = 0; h < 2; h++) {
		let previous = startTime;
		for (const row of samples)
			if (row.mask[126 + h * 2] && row.mask[h * 63 + 27]) {
				query.capture.maxHandGapMs[h] = Math.max(
					query.capture.maxHandGapMs[h],
					row.time - previous,
				);
				previous = row.time;
			}
		query.capture.maxHandGapMs[h] = Math.max(
			query.capture.maxHandGapMs[h],
			queryEnd - previous,
		);
	}
	return { query, selected, landmarks, cut: end < duration };
}

function cheapDistance(a, b) {
	let sum = 0,
		count = 0;
	for (let t = 0; t < a.frames; t += 4)
		for (let d = 0; d < dims; d++) {
			const i = t * dims + d;
			if (b.mask[i]) {
				const delta = a.mask[i] ? a.features[i] - b.features[i] : 0.5;
				sum += delta * delta;
				count++;
			}
		}
	return count ? sum / count : Infinity;
}

export async function loadCorpus(root, count = 256) {
	const manifestBytes = readFileSync(path.join(root, "manifest.json"));
	const manifest = JSON.parse(manifestBytes),
		media = Object.entries(manifest.media)
			.filter(([, m]) => m.status === "READY")
			.sort(([a], [b]) => a.localeCompare(b));
	const entries = new Map();
	for (const entry of manifest.entries) {
		const list = entries.get(entry.mediaId) ?? [];
		list.push(entry);
		entries.set(entry.mediaId, list);
	}
	const corpus = [];
	for (let i = 0; i < Math.min(count, media.length); i++) {
		const [id, meta] =
			media[Math.floor((i * media.length) / Math.min(count, media.length))];
		const packed = JSON.parse(
			readFileSync(path.join(root, meta.templateFile), "utf8"),
		);
		const template = await adaptD1Template(packed, {
			dominantHand: "right",
			motion: "dynamic",
			reviewed: false,
			policyAllowed: true,
		});
		corpus.push({
			id,
			entries: entries.get(id) ?? [],
			template,
			clip: decodeTemplate(template),
			packed,
		});
	}
	return {
		corpus,
		manifestSha256: createHash("sha256").update(manifestBytes).digest("hex"),
		total: Object.keys(manifest.media).length,
		ready: media.length,
	};
}

export function impostorsFor(corpus, i) {
	const target = corpus[i],
		words = new Set(target.entries.map((e) => e.word)),
		topics = new Set(target.entries.map((e) => e.categoryName));
	const others = corpus.filter(
		(x) => x.id !== target.id && !x.entries.some((e) => words.has(e.word)),
	);
	const sameTopic = others.filter((x) =>
		x.entries.some((e) => topics.has(e.categoryName)),
	);
	const nearest = (sameTopic.length ? sameTopic : others)
		.map((x) => ({ x, distance: cheapDistance(x.clip, target.clip) }))
		.sort((a, b) => a.distance - b.distance)
		.slice(0, 2)
		.map(({ x }) => x);
	const random = others[(i * 71 + 17) % others.length];
	return [...new Set([...nearest, random])];
}

export async function snapshotCorpus(root, output) {
	const { corpus, manifestSha256 } = await loadCorpus(root);
	const targets = [],
		included = new Map();
	for (let i = 0; i < corpus.length; i += 32) {
		const target = corpus[i],
			wrong = impostorsFor(corpus, i);
		targets.push({ id: target.id, impostors: wrong.map((x) => x.id) });
		for (const item of [target, ...wrong])
			included.set(item.id, {
				id: item.id,
				entries: item.entries.map(({ word, categoryName }) => ({
					word,
					categoryName,
				})),
				packed: Object.fromEntries(
					[
						"version",
						"featureSchema",
						"frames",
						"dimensions",
						"fps",
						"timestampsMs",
						"features",
						"mask",
						"observedMask",
						"quality",
						"allowMirror",
					].map((key) => [key, item.packed[key]]),
				),
			});
	}
	writeFileSync(
		output,
		`${JSON.stringify({ manifestSha256, targets, corpus: [...included.values()] })}\n`,
	);
}

export function evaluate(replay, target, options = {}) {
	const { spanMinMs, durationRatio, ...matchOptions } = options;
	const match = matchSign(replay.query, target, matchOptions);
	const spanReasons =
		spanMinMs === undefined
			? replay.selected.reasons
			: [
					...replay.selected.reasons.filter((r) => r !== "TOO_SHORT"),
					...(replay.selected.durationMs < spanMinMs ||
					replay.selected.frames.length < 6
						? ["TOO_SHORT"]
						: []),
				];
	const ratio =
		replay.query.capture.durationMs /
		(target.timestampsMs[target.frames - 1] - target.timestampsMs[0]);
	const ratioOk =
		!durationRatio ||
		(ratio >= durationRatio[0] - 1e-9 && ratio <= durationRatio[1] + 1e-9);
	const scorable =
		spanReasons.length === 0 &&
		ratioOk &&
		match.quality.usable &&
		match.reasons.length === 0;
	return {
		passed: scorable && match.passed(0.5),
		scorable,
		matcherPassed: match.passed(0.5),
		score: match.score,
		distance: match.distance,
		baselinePassed:
			replay.selected.durationMs >= 1000 &&
			replay.selected.frames.length >= 6 &&
			replay.query.capture.durationMs >= 500 &&
			match.quality.usable &&
			match.reasons.length === 0 &&
			Math.exp(-match.distance / 0.2) >= 0.5,
		reasons: [
			...spanReasons.map((r) => `SPAN_${r}`),
			...match.reasons,
			...(!ratioOk ? ["DURATION_RATIO"] : []),
			...(match.score < 0.5 ? ["SCORE"] : []),
		],
	};
}

export async function benchmark(root, count = 256, options = {}) {
	const loaded = await loadCorpus(root, count),
		{ corpus, ...metadata } = loaded;
	const rows = [];
	for (const speed of speeds) {
		const row = {
			speed,
			genuine: 0,
			genuinePass: 0,
			matcherGenuinePass: 0,
			impostors: 0,
			impostorPass: 0,
			matcherImpostorPass: 0,
			beforeGenuinePass: 0,
			beforeImpostorPass: 0,
			roc: scoreScales.map((scoreScale) => ({
				scoreScale,
				genuinePass: 0,
				impostorPass: 0,
			})),
			calibrationRoc: calibrations.map((c) => ({
				...c,
				genuinePass: 0,
				impostorPass: 0,
			})),
			recording: Object.fromEntries(
				["short", "auto", "long"].map((mode) => [
					mode,
					{
						genuine: 0,
						genuinePass: 0,
						beforeGenuinePass: 0,
						impostors: 0,
						impostorPass: 0,
						beforeImpostorPass: 0,
						cut: 0,
					},
				]),
			),
			rejects: {},
			variants: {},
			budgets: Object.fromEntries(
				["short", "auto", "long"].map((mode) => [
					mode,
					{ pass: 0, total: 0, cut: 0 },
				]),
			),
		};
		for (let i = 0; i < corpus.length; i++) {
			const target = corpus[i],
				wrong = impostorsFor(corpus, i);
			const budgets = Object.fromEntries(
				["short", "auto", "long"].map((mode) => [
					mode,
					recordingDurationMs(target.clip.capture.durationMs, mode),
				]),
			);
			for (const variant of variants) {
				const replay = attempt(target.template, speed, variant),
					result = evaluate(replay, target.template, options);
				row.genuine++;
				row.genuinePass += +result.passed;
				row.matcherGenuinePass += +result.matcherPassed;
				row.beforeGenuinePass += +result.baselinePassed;
				for (const [mode, budget] of Object.entries(budgets)) {
					const timed =
						target.clip.capture.durationMs / speed > budget
							? attempt(target.template, speed, variant, budget)
							: replay;
					const measured =
							timed === replay
								? result
								: evaluate(timed, target.template, options),
						r = row.recording[mode];
					r.genuine++;
					r.genuinePass += +measured.passed;
					r.beforeGenuinePass += +measured.baselinePassed;
					r.cut += +timed.cut;
				}
				for (const roc of row.roc)
					roc.genuinePass += +(
						result.scorable &&
						Math.exp(-result.distance / roc.scoreScale) >= 0.5
					);
				for (const c of row.calibrationRoc)
					c.genuinePass += +(
						result.scorable &&
						Math.exp(
							-(
								result.distance +
								(c.tail - 1) * Math.max(0, result.distance - c.knee)
							) / 0.2,
						) >= 0.5
					);
				row.variants[variant] ??= { pass: 0, total: 0 };
				row.variants[variant].total++;
				row.variants[variant].pass += +result.passed;
				if (!result.passed)
					for (const reason of result.reasons)
						row.rejects[reason] = (row.rejects[reason] ?? 0) + 1;
				for (const other of wrong) {
					const replay = attempt(other.template, speed, variant),
						result = evaluate(replay, target.template, options);
					row.impostors++;
					row.impostorPass += +result.passed;
					row.matcherImpostorPass += +result.matcherPassed;
					row.beforeImpostorPass += +result.baselinePassed;
					for (const [mode, budget] of Object.entries(budgets)) {
						const measured =
							other.clip.capture.durationMs / speed > budget
								? evaluate(
										attempt(other.template, speed, variant, budget),
										target.template,
										options,
									)
								: result;
						const r = row.recording[mode];
						r.impostors++;
						r.impostorPass += +measured.passed;
						r.beforeImpostorPass += +measured.baselinePassed;
					}
					for (const roc of row.roc)
						roc.impostorPass += +(
							result.scorable &&
							Math.exp(-result.distance / roc.scoreScale) >= 0.5
						);
					for (const c of row.calibrationRoc)
						c.impostorPass += +(
							result.scorable &&
							Math.exp(
								-(
									result.distance +
									(c.tail - 1) * Math.max(0, result.distance - c.knee)
								) / 0.2,
							) >= 0.5
						);
				}
			}
			for (const mode of ["short", "auto", "long"]) {
				const budget = recordingDurationMs(
						target.clip.capture.durationMs,
						mode,
					),
					b = row.budgets[mode];
				b.total++;
				b.cut += +(target.clip.capture.durationMs / speed > budget);
				b.pass += +evaluate(
					attempt(target.template, speed, "uniform", budget),
					target.template,
					options,
				).passed;
			}
		}
		rows.push(row);
		console.log(
			`V115 ${speed}x genuine ${((100 * row.genuinePass) / row.genuine).toFixed(2)}% impostor ${((100 * row.impostorPass) / row.impostors).toFixed(2)}%`,
			row.rejects,
		);
	}
	assert.ok(rows.every((r) => r.genuine === corpus.length * variants.length));
	const falseAcceptBoundMet = rows.every(
		(r) =>
			r.impostorPass / r.impostors <=
				r.beforeImpostorPass / r.impostors + 0.01 ||
			r.impostorPass / r.impostors < 0.02,
	);
	return {
		...metadata,
		count: corpus.length,
		ids: corpus.map((x) => x.id),
		speeds,
		variants,
		options,
		falseAcceptBoundMet,
		rows,
	};
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const [root, output, n] = process.argv.slice(2);
	assert.ok(
		root && output,
		"Usage: node scripts/V115-speed-benchmark.mjs <template-root> <output.json> [count=256] [options-json]",
	);
	const result = await benchmark(
		root,
		Number(n ?? 256),
		JSON.parse(process.argv[5] ?? "{}"),
	);
	writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
}
