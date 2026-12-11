// Y2 Phase M: offline only. Never import this file into application code.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { activeHandSlot, adaptD1Template, decodeTemplate, matchSign, mirrorClip } from "../lib/sign-practice/matcher.ts";
import { confusionMatrix } from "./camera-lookalike.mjs";
import { loadCorpus } from "./V115-speed-benchmark.mjs";
import { corpus as v139, replay } from "./V139-evaluate.mjs";

const kinds = ["palm", "fingers", "wrist"];
const weights = [0.25, 0.5, 1, 2]; // Predeclared exploratory sweep, not calibrated production weights.
const manifestHash = "289322f48c68bd0f6171ad6580a14b672e8ae6bdddc98bbbdaa957b032ccde7c";
const panelHash = "2271079a124406b42d56e757dbe0eeeb3a8303eb74ba17f09c25d7597c94eb47";
const read = (url) => JSON.parse(readFileSync(url, "utf8"));
const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true };
const norm = (v) => Math.hypot(...v);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.NaN;

function point(clip, t, h, j) {
	const i = t * 134 + h * 63 + j * 3;
	return [0, 1, 2].every((d) => clip.mask[i + d] && Number.isFinite(clip.features[i + d]))
		? Array.from(clip.features.slice(i, i + 3)) : null;
}

/** Palm normal (signed); five tip/MCP extension ratios + five PIP bend cosines;
 * wrist paths centered at first observation, in shoulder units (undo .65 weight).
 * No face coordinates. Missing and degenerate evidence is never filled with zero.
 * shortcut: palm/finger temporal means lose phase, require aligned-window studies before shipping. */
export function featureVector(clip, kind) {
	if (!kinds.includes(kind)) throw new Error("Unknown feature");
	const vector = [];
	for (let h = 0; h < 2; h++) {
		const rows = [];
		for (let t = 0; t < clip.frames; t++) {
			if (kind === "wrist") {
				const i = t * 134 + 126 + h * 2;
				rows.push([0, 1].map((d) => clip.mask[i + d] && Number.isFinite(clip.features[i + d]) ? clip.features[i + d] / 0.65 : Number.NaN));
				continue;
			}
			const wrist = point(clip, t, h, 0);
			if (kind === "palm") {
				const a = point(clip, t, h, 5), b = point(clip, t, h, 17);
				if (!wrist || !a || !b) continue;
				const u = sub(a, wrist), v = sub(b, wrist);
				const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
				const length = norm(cross);
				if (length > 1e-8) rows.push(cross.map((x) => x / length));
			} else {
				rows.push([1, 5, 9, 13, 17].flatMap((j) => {
					const mcp = point(clip, t, h, j), pip = point(clip, t, h, j + 1), tip = point(clip, t, h, j + 3);
					if (!wrist || !mcp || !pip || !tip) return [Number.NaN, Number.NaN];
					const size = norm(sub(mcp, wrist)), u = sub(mcp, pip), v = sub(tip, pip), length = norm(u) * norm(v);
					return [size > 1e-8 ? norm(sub(tip, wrist)) / size : Number.NaN, length > 1e-8 ? dot(u, v) / length : Number.NaN];
				}));
			}
		}
		if (kind === "wrist") {
			const origin = rows.find((row) => row.every(Number.isFinite));
			for (let k = 0; k < 16; k++) {
				const row = rows[Math.round(k * (clip.frames - 1) / 15)];
				vector.push(...[0, 1].map((d) => origin && Number.isFinite(row?.[d]) ? row[d] - origin[d] : Number.NaN));
			}
		} else {
			for (let d = 0; d < (kind === "palm" ? 3 : 10); d++) vector.push(mean(rows.map((r) => r[d]).filter(Number.isFinite)));
		}
	}
	return vector;
}

export function featureDistance(a, b) {
	const squared = a.flatMap((x, i) => Number.isFinite(x) && Number.isFinite(b[i]) ? [(x - b[i]) ** 2] : []);
	// Require at least half the coordinates jointly observed; otherwise leave baseline unchanged.
	return squared.length >= a.length / 2 ? Math.sqrt(mean(squared)) : null;
}

export const penalizedScore = (base, distance, weight) => distance === null ? base : base * Math.exp(-weight * distance);

function descriptors(clip) {
	return Object.fromEntries(kinds.map((kind) => [kind, featureVector(clip, kind)]));
}

async function fixedItems(data) {
	const items = [], seen = new Map();
	function add(id, words, template) {
		const key = JSON.stringify(template), previous = seen.get(key);
		if (previous) previous.words = [...new Set([...previous.words, ...words])];
		else { const item = { id, words, template }; items.push(item); seen.set(key, item); }
	}
	for (const x of read(new URL("./fixtures/V115-speed-corpus.json", import.meta.url)).corpus)
		add(`V115/${x.id}`, x.entries.map((e) => e.word), await adaptD1Template(x.packed, review));
	for (const [i, x] of v139.entries()) add(`V139/${i}`, [x.word], x.template);
	for (const file of ["V139-additional-templates.json", "V104-occlusion-templates.json"])
		for (const [i, x] of read(new URL(`../lib/sign-practice/__fixtures__/${file}`, import.meta.url)).entries()) add(`${file}/${i}`, x.words, await adaptD1Template(x.packed, review));
	for (const [id, word] of [["chao", "chào"], ["correct", "bạn khỏe không"]]) add(`CAMSCORE/${id}`, [word], data.templates[id]);
	add("CAMSCORE/chao-co", ["chào cô"], await adaptD1Template(read(new URL("../lib/sign-practice/__fixtures__/chao-co.json", import.meta.url)), review));
	assert.equal(createHash("sha256").update(JSON.stringify(items)).digest("hex"), panelHash, "X2 panel changed");
	return items;
}

function cameraVectors() {
	const website = fileURLToPath(new URL("../", import.meta.url));
	const data = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL("../../../test/camera_practice/export_camscore_vectors.mjs", import.meta.url)), website], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
	for (const query of Object.values(data.queries)) {
		query.features = Float64Array.from(query.features, (x) => x === null ? Number.NaN : x);
		query.mask = Uint8Array.from(query.mask);
		if (query.observedMask) query.observedMask = Uint8Array.from(query.observedMask);
	}
	return data;
}

export async function runExperiments(manifest) {
	const data = cameraVectors(), fixed = await fixedItems(data);
	const loaded = await loadCorpus(manifest, Infinity);
	assert.equal(loaded.manifestSha256, manifestHash, "X2 manifest changed");
	assert.equal(loaded.ready, 3592);
	const all = loaded.corpus.map((x) => ({ id: x.id, words: x.entries.map((e) => e.word), template: x.template }));
	const panel300 = await loadCorpus(manifest, 300);
	assert.equal(panel300.manifestSha256, manifestHash);
	const selected300 = new Set(panel300.corpus.map((x) => x.id));
	const cache = new WeakMap();
	const reference = (template) => {
		if (!cache.has(template)) cache.set(template, descriptors(decodeTemplate(template)));
		return cache.get(template);
	};
	const metrics = {};
	const experiments = [{ id: "baseline" }, ...kinds.flatMap((kind) => weights.map((weight) => ({ id: `${kind}:${weight}`, kind, weight })))];
	for (const experiment of experiments) metrics[experiment.id] = {};
	const acceptedPairs = [];
	function measure(group, source, query, target, baseResult) {
		const base = baseResult ?? matchSign(query, target.template);
		const passed = typeof base.passed === "function" ? base.passed(0.5) : base.passed;
		let distances;
		if (passed) {
			const a = descriptors(query), mirror = descriptors(mirrorClip(query)), b = reference(target.template);
			distances = Object.fromEntries(kinds.map((kind) => {
				const ds = [featureDistance(a[kind], b[kind]), featureDistance(mirror[kind], b[kind])].filter((x) => x !== null);
				return [kind, ds.length ? Math.min(...ds) : null];
			}));
			acceptedPairs.push({ group, source, target: target.id, score: base.score, distances });
		}
		for (const experiment of experiments) {
			metrics[experiment.id][group] ??= { accepted: 0, total: 0, missingOnBaselinePass: 0 };
			const m = metrics[experiment.id][group];
			m.total++;
			const distance = experiment.kind && passed ? distances[experiment.kind] : null;
			m.accepted += Number(passed && (!experiment.kind || penalizedScore(base.score, distance, experiment.weight) >= 0.5));
			m.missingOnBaselinePass += Number(Boolean(experiment.kind && passed && distance === null));
		}
	}
	const matrix = confusionMatrix(fixed);
	assert.equal(matrix.metrics.impostor.accepted, 107, "Current matcher is not the X2 baseline");
	for (const [i, source] of fixed.entries()) {
		const query = replay(source.template, "normal").query, row = matrix.rows[i];
		for (const [j, target] of fixed.entries()) {
			const group = source.id === target.id ? "matrixDiagonal" : source.words.some((word) => target.words.includes(word)) ? "matrixAlias" : "matrixImpostor";
			measure(group, source.id, query, target, { score: row.scores[j], passed: row.accepted.includes(j) });
		}
	}
	for (const [source, correct, word] of [["chaoLeft", "chao", "chào"], ["owner", "correct", "bạn khỏe không"]]) {
		const query = data.queries[source], target = { id: correct, template: data.templates[correct] };
		measure(`ownerOriginal:${source}`, source, query, target);
		let seed = 7;
		const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
		const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
		for (let k = 0; k < 40; k++) {
			const features = Float64Array.from(query.features);
			for (let i = 0; i < features.length; i++) if (query.mask[i] && i % 134 < 130) features[i] += 0.06 * gauss();
			measure(`ownerNoise:${source}`, `${source}:${k}`, { ...query, features }, target);
		}
		for (const item of all) {
			if (item.words.includes(word) || JSON.stringify(item.template) === JSON.stringify(target.template)) continue;
			const base = matchSign(query, item.template);
			measure(`lookalikeFull:${source}`, source, query, item, base);
			if (selected300.has(item.id)) measure(`lookalike300:${source}`, source, query, item, base);
		}
	}
	for (const item of all) if (activeHandSlot(decodeTemplate(item.template)) !== null)
		for (const source of ["chaoRestingOnly", "chaoRestingOnlyMirrored", "chaoRestingHalfShoulders", "chaoFrozen"])
			measure("restFrozen", source, data.queries[source], item);
	const baseline = metrics.baseline;
	for (const [group, expected] of Object.entries({ matrixImpostor: [107, 1978], "lookalike300:chaoLeft": [34, 300], "lookalike300:owner": [16, 300], "lookalikeFull:chaoLeft": [322, 3591], "lookalikeFull:owner": [203, 3591], restFrozen: [0, 4908], "ownerNoise:chaoLeft": [40, 40], "ownerNoise:owner": [40, 40] }))
		assert.deepEqual([baseline[group].accepted, baseline[group].total], expected, `X2 baseline mismatch: ${group}`);
	const decisions = experiments.slice(1).map(({ id }) => {
		const m = metrics[id];
		const ownerSafe = ["chaoLeft", "owner"].every((s) => m[`ownerNoise:${s}`].accepted === 40 && m[`ownerOriginal:${s}`].accepted === 1);
		return { id, ownerSafe, restSafe: m.restFrozen.accepted === 0, matrixReduction: baseline.matrixImpostor.accepted - m.matrixImpostor.accepted, status: ownerSafe ? "EXPLORATORY_ONLY_BLOCKED_DATA" : "REJECT_OWNER_REGRESSION" };
	});
	return { schemaVersion: 1, scorerCommit: data.sourceCommit, manifestHash, panelHash, selectedIds300: [...selected300], fullIds: all.map((x) => x.id), threshold: 0.5, weights, protocol: "baseline.passed(.5) AND baseline.score * exp(-weight * descriptorRmsDistance) >= .5; min original/mirrored distance; insufficient evidence neutral", metrics, decisions, acceptedPairs, genuineRecall: "BLOCKED_DATA" };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
	const { values } = parseArgs({ options: { manifest: { type: "string" }, output: { type: "string" } } });
	if (!values.manifest || !values.output) throw new Error("Usage: --manifest X2_DIRECTORY --output REPORT.json");
	writeFileSync(values.output, `${JSON.stringify(await runExperiments(values.manifest))}\n`);
}
