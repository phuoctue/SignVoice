import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { loadCorpus, impostorsFor, speeds } from "./V115-speed-benchmark.mjs";
import {
	decodeTemplate,
	matchSign,
	adaptD1Template,
} from "../lib/sign-practice/matcher.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { ActiveSpan } from "../lib/sign-practice/capture/active-span.ts";
import { normalizeClip } from "../lib/sign-practice/normalize.ts";

export const variants = ["uniform", "fast-start", "fast-end", "jitter-drop"];
const dims = 134;
export const review = {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: false,
	policyAllowed: true,
};
const phaseAt = (u, variant) =>
	variant === "fast-start"
		? 1 - (1 - u) ** 1.6
		: variant === "fast-end"
			? u ** 1.6
			: u;

/** Reconstruct a latent feature path, retaining observed masks separately. D1 filled values
 * are not a second observation; missing raw hand samples remain null at the detector boundary. */
export function replay(item, speed, variant = "uniform", transform = {}) {
	const source = item.clip ?? decodeTemplate(item.template),
		n = source.frames;
	const duration = source.capture.durationMs / speed,
		fps = 24;
	const count = Math.max(2, Math.floor((duration * fps) / 1000) + 1);
	const valid = item.packed
		? Buffer.from(item.packed.mask.data, "base64")
		: null;
	const latent = (t, d) =>
		valid && (valid[(t * dims + d) >> 3] >> ((t * dims + d) & 7)) & 1
			? item.template.features[t * dims + d] * item.template.scale
			: source.features[t * dims + d];
	const frames = [];
	for (let t = 0; t < count; t++) {
		if (variant === "jitter-drop" && t > 0 && t < count - 1 && t % 11 === 5)
			continue;
		const time = (t * duration) / (count - 1),
			x = phaseAt(time / duration, variant) * (n - 1);
		const a = Math.floor(x),
			b = Math.min(n - 1, a + 1),
			f = x - a,
			nearest = f < 0.5 ? a : b;
		const feature = (d) => {
			const left = latent(a, d),
				right = latent(b, d);
			return Number.isFinite(left) && Number.isFinite(right)
				? left + (right - left) * f
				: latent(nearest, d);
		};
		const pose = Array.from({ length: 33 }, () => [0.5, 0.5, 0, 1]);
		pose[11] = [0.35, 0.5, 0, 1];
		pose[12] = [0.65, 0.5, 0, 1];
		pose[0] = [
			0.5 + (feature(130) / 0.2) * 0.3,
			0.5 + (feature(131) / 0.2) * 0.3,
			0,
			1,
		];
		const hands = [0, 1].map((h) => {
			if (
				!source.mask[nearest * dims + 126 + h * 2] ||
				!source.mask[nearest * dims + h * 63 + 27]
			)
				return null;
			const wrist = [
				0.5 + (feature(126 + h * 2) / 0.65) * 0.3,
				0.5 + (feature(127 + h * 2) / 0.65) * 0.3,
				0,
			];
			return Array.from({ length: 21 }, (_, j) =>
				Array.from(
					{ length: 3 },
					(_, d) => wrist[d] + (feature(h * 63 + j * 3 + d) / 0.15) * 0.05,
				),
			);
		});
		const scale = transform.scale ?? 1,
			angle = transform.angle ?? 0,
			c = Math.cos(angle),
			s = Math.sin(angle);
		const point = (p, index) => {
			const noise =
				variant === "jitter-drop" ? 0.0003 * Math.sin(t * 17 + index * 13) : 0;
			const x = (p[0] - 0.5) * scale,
				y = (p[1] - 0.5) * scale;
			return [
				0.5 + x * c - y * s + (transform.tx ?? 0) + noise,
				0.5 + x * s + y * c + (transform.ty ?? 0) + noise,
				p[2] * scale,
				...p.slice(3),
			];
		};
		frames.push({
			timestampMs: time,
			hands: hands.map((h) => h?.map(point) ?? null),
			pose: pose.map(point),
		});
	}
	const span = new ActiveSpan(
		item.template.motion,
		Math.min(3500, source.capture.durationMs * 0.6),
	);
	for (const frame of frames) if (span.push(frame, 1)) break;
	const selected = span.finish();
	let query, error;
	try {
		const clip = extractClip(selected.frames, 1, item.template.dominantHand, n);
		query = { ...clip, mask: clip.observedMask };
	} catch (e) {
		error = e.message;
	}
	return { query, selected, error, frames };
}

function measured(capture, template, matcher = matchSign, options = {}) {
	if (!capture.query)
		return {
			passed: false,
			score: 0,
			distance: Infinity,
			first: capture.selected.reasons[0] ?? capture.error,
			reasons: capture.selected.reasons,
		};
	const r = matcher(capture.query, template, options),
		reasons = [...capture.selected.reasons, ...r.reasons];
	return {
		passed: !reasons.length && r.passed(0.5),
		score: r.score,
		distance: r.distance,
		first: reasons[0] ?? (r.score < 0.5 ? "SCORE" : "PASS"),
		reasons,
	};
}

function shapeDistance(a, b) {
	let sum = 0,
		count = 0;
	for (let t = 0; t < a.frames; t += 4)
		for (let d = 0; d < 126; d++) {
			const i = t * dims + d;
			if (a.mask[i] && b.mask[i]) {
				sum += (a.features[i] - b.features[i]) ** 2;
				count++;
			}
		}
	return count ? sum / count : Infinity;
}
export function negatives(corpus, i) {
	const target = corpus[i],
		words = new Set(target.entries.map((e) => e.word));
	const topics = new Set(target.entries.map((e) => e.categoryName));
	const other = corpus.filter(
		(x) => x.id !== target.id && !x.entries.some((e) => words.has(e.word)),
	);
	return [
		...impostorsFor(corpus, i)
			.slice(0, 2)
			.map((x) => ({
				item: x,
				kind: x.entries.some((e) => topics.has(e.categoryName))
					? "same-topic-neighbour"
					: "global-neighbour",
			})),
		{ item: other[(i * 71 + 17) % other.length], kind: "random" },
		...other
			.map((x) => ({ item: x, d: shapeDistance(x.clip, target.clip) }))
			.sort((a, b) => a.d - b.d)
			.slice(0, 2)
			.map(({ item }) => ({ item, kind: "shared-handshape" })),
	];
}

export async function fixtureCalibration() {
	const load = (name) =>
		JSON.parse(
			readFileSync(
				new URL(
					`../lib/sign-practice/__fixtures__/${name}.json`,
					import.meta.url,
				),
				"utf8",
			),
		);
	const pixel = load("reference-pixel-replay"),
		packed = load("ban-khoe-khong");
	const template = await adaptD1Template(packed, review),
		clip = extractClip(pixel.source, pixel.aspect, "right");
	const r = matchSign({ ...clip, mask: clip.observedMask }, template);
	return {
		timestampNormalizer: (() => {
			const r = matchSign(
				normalizeClip(
					{
						frames: pixel.source,
						aspect: pixel.aspect,
						fps: clip.fps,
						mirrored: false,
						dominantHand: "right",
					},
					{ frames: 32 },
				),
				template,
			);
			return {
				score: r.score,
				reasons: r.reasons,
				coverage: r.quality.coverage,
			};
		})(),
		pixel: {
			sourceFrames: pixel.source.length,
			capture: clip.capture,
			perHandCoverage: [0, 1].map(
				(h) =>
					pixel.source.filter((f) => f.hands[h]).length / pixel.source.length,
			),
			score: r.score,
			reasons: r.reasons,
		},
		templates: Object.fromEntries(
			["ban-khoe-khong", "chao-co"].map((name) => {
				const p = load(name);
				return [name, { fps: p.fps, quality: p.quality }];
			}),
		),
	};
}

export async function benchmark(corpus, before = matchSign, options = {}) {
	const identicalMatcher = before === matchSign && Object.keys(options).length === 0;
	const rows = [],
		attempts = [],
		thresholds = [0.04, 0.05, 0.06, 0.07, 0.079657359, 0.09, 0.1, 0.12, 0.14];
	for (const speed of speeds) {
		const captures = new Map();
		const captureFor = (item, variant) => {
			const key = `${item.id}/${variant}`;
			if (!captures.has(key)) {
				const i = corpus.indexOf(item);
				const transform =
					variant === "jitter-drop"
						? {
								scale: 0.8 + (i % 10) * 0.05,
								tx: 0.04,
								ty: -0.03,
								angle: ((i % 3) - 1) * 0.035,
							}
						: {};
				captures.set(key, replay(item, speed, variant, transform));
			}
			return captures.get(key);
		};
		const row = {
			speed,
			genuine: {
				total: 0,
				before: 0,
				after: 0,
				first: {},
				histogram: Array(10).fill(0),
			},
			impostors: {},
			roc: thresholds.map((distance) => ({
				distance,
				genuine: 0,
				impostors: {},
			})),
		};
		for (let i = 0; i < corpus.length; i++) {
			const target = corpus[i],
				wrong = negatives(corpus, i);
			for (const variant of variants) {
				const capture = captureFor(target, variant),
					after = measured(capture, target.template, matchSign, options),
					old = identicalMatcher ? after : measured(capture, target.template, before);
				const g = row.genuine;
				g.total++;
				g.before += +old.passed;
				g.after += +after.passed;
				g.first[after.first] = (g.first[after.first] ?? 0) + 1;
				g.histogram[Math.min(9, Math.floor(after.score * 10))]++;
				for (const roc of row.roc)
					roc.genuine += +(after.first === "PASS" || after.first === "SCORE"
						? after.distance <= roc.distance
						: false);
				if (speed === 1)
					attempts.push({
						target: target.id,
						variant,
						kind: "genuine",
						before: old,
						after,
					});
				for (const { item, kind } of wrong) {
					const capture = captureFor(item, variant),
						after = measured(capture, target.template, matchSign, options),
						old = identicalMatcher ? after : measured(capture, target.template, before);
					row.impostors[kind] ??= {
						total: 0,
						before: 0,
						after: 0,
					};
					const imp = row.impostors[kind];
					imp.total++;
					imp.before += +old.passed;
					imp.after += +after.passed;
					for (const roc of row.roc)
						roc.impostors[kind] =
							(roc.impostors[kind] ?? 0) +
							+(after.first === "PASS" || after.first === "SCORE"
								? after.distance <= roc.distance
								: false);
				}
			}
		}
		rows.push(row);
		console.log(speed, JSON.stringify({ ...row, roc: undefined }));
	}
	return { rows, attempts, fixtures: await fixtureCalibration() };
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const [root, output, count = "64", beforePath] = process.argv.slice(2);
	const { corpus, ...metadata } = await loadCorpus(root, Number(count));
	const before = beforePath
		? (await import(pathToFileURL(beforePath))).matchSign
		: matchSign;
	const result = await benchmark(
		corpus,
		before,
		JSON.parse(process.env.V118_OPTIONS ?? "{}"),
	);
	writeFileSync(output, JSON.stringify({ metadata, ...result }, null, 2));
}
