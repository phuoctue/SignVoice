// Offline evaluation only; never imported by the application matcher.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { activeHandSlot, adaptD1Template, decodeTemplate, matchSign } from "../lib/sign-practice/matcher.ts";
import { attempt, evaluate, loadCorpus, speeds, variants } from "./V115-speed-benchmark.mjs";
import { cases, corpus as v139, replay } from "./V139-evaluate.mjs";
import { scoringCases } from "./X1-vectors.mjs";
import { x2Cases } from "./X2-vectors.mjs";

const website = fileURLToPath(new URL("../", import.meta.url));
const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true };
const read = (url) => JSON.parse(readFileSync(url, "utf8"));
const counter = () => ({ accepted: 0, total: 0, rate: null });
function count(metric, passed) {
	metric.total++;
	metric.accepted += Number(passed);
	metric.rate = metric.accepted / metric.total;
}
const aliases = (a, b) => a.words.some((word) => b.words.includes(word));
function result(query, template) {
	const r = matchSign(query, template);
	if (!Number.isFinite(r.score)) throw new Error("Matcher returned a nonfinite score");
	return { score: r.score, passed: r.passed(0.5) };
}

/** Rows are source replays; columns are target templates. Acceptance always uses passed(.5). */
export function confusionMatrix(items, { rowStart = 0, rowCount = items.length, replayVariants = ["normal"], progress = () => {} } = {}) {
	if (!items.length) throw new Error("Cannot evaluate an empty corpus");
	if (new Set(items.map((x) => x.id)).size !== items.length) throw new Error("Corpus contains duplicate ids");
	for (const [key, value] of Object.entries({ rowStart, rowCount }))
		if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${key} must be a nonnegative integer`);
	if (rowStart >= items.length || rowCount === 0) throw new Error("Row range is empty");
	if (!replayVariants.length || replayVariants.some((v) => !cases.includes(v))) throw new Error("Unknown replay variant");
	const metrics = { genuineReplay: counter(), alias: counter(), impostor: counter(), top1: counter(), top5: counter() };
	const rows = [];
	for (const source of items.slice(rowStart, rowStart + rowCount)) {
		for (const variant of replayVariants) {
			const query = replay(source.template, variant).query;
			const cells = items.map((target) => result(query, target.template));
			const ranked = items.map((target, i) => ({ id: target.id, ...cells[i], correct: source.id === target.id || aliases(source, target) }))
				.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, "en"));
			const rank = ranked.findIndex((x) => x.correct) + 1;
			for (const [i, target] of items.entries()) count(
				source.id === target.id ? metrics.genuineReplay : aliases(source, target) ? metrics.alias : metrics.impostor,
				cells[i].passed,
			);
			count(metrics.top1, rank === 1);
			count(metrics.top5, rank <= 5);
			rows.push({ source: source.id, variant, scores: cells.map((x) => x.score), accepted: cells.flatMap((x, i) => x.passed ? [i] : []), rank, topK: ranked.slice(0, 5) });
		}
		progress(rows.length);
	}
	return { targets: items.map(({ id, words }) => ({ id, words })), rowStart, rowCount: Math.min(rowCount, items.length - rowStart), variants: replayVariants, metrics, rows };
}

// Generate fresh inputs with the existing web/Flutter parity exporter; never reuse its saved expected scores.
function cameraVectors() {
	const data = JSON.parse(execFileSync(process.execPath, [
		fileURLToPath(new URL("../../../test/camera_practice/export_camscore_vectors.mjs", import.meta.url)), website,
	], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
	for (const query of Object.values(data.queries)) {
		query.features = Float64Array.from(query.features, (x) => x === null ? Number.NaN : x);
		query.mask = Uint8Array.from(query.mask);
		if (query.observedMask) query.observedMask = Uint8Array.from(query.observedMask);
	}
	return data;
}

const fingerprint = (template) => JSON.stringify(template);
function ownerPanel(items, data) {
	const rows = [];
	const metrics = { lookalike: counter(), restingOneHand: counter() };
	for (const [source, correct, word] of [["chaoLeft", "chao", "chào"], ["owner", "correct", "bạn khỏe không"]]) {
		const expected = data.templates[correct];
		const expectedKey = fingerprint(expected);
		const candidates = items.filter((item) => !item.words.includes(word) && fingerprint(item.template) !== expectedKey);
		const ranked = candidates.map((item) => ({ id: item.id, words: item.words, ...result(data.queries[source], item.template) }))
			.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, "en"));
		const metric = counter();
		for (const r of ranked) { count(metric, r.passed); count(metrics.lookalike, r.passed); }
		rows.push({ source, ...metric, acceptedIds: ranked.filter((r) => r.passed).map((r) => r.id), topK: ranked.slice(0, 5) });
	}
	for (const item of items) if (activeHandSlot(decodeTemplate(item.template)) !== null)
		for (const source of ["chaoRestingOnly", "chaoRestingOnlyMirrored", "chaoRestingHalfShoulders", "chaoFrozen"])
			count(metrics.restingOneHand, result(data.queries[source], item.template).passed);
	return { ...metrics, rows };
}

export async function evaluateFixedCorpus() {
	const data = cameraVectors();
	const speed = read(new URL("./fixtures/V115-speed-corpus.json", import.meta.url));
	const templates = new Map(await Promise.all(speed.corpus.map(async ({ id, packed }) => [id, await adaptD1Template(packed, review)])));
	const items = [];
	const fingerprints = new Map();
	function add(id, words, template) {
		const key = fingerprint(template);
		const duplicate = fingerprints.get(key);
		if (duplicate) duplicate.words = [...new Set([...duplicate.words, ...words])];
		else { const item = { id, words, template }; items.push(item); fingerprints.set(key, item); }
	}
	for (const item of speed.corpus) add(`V115/${item.id}`, item.entries.map((e) => e.word), templates.get(item.id));
	for (const [i, item] of v139.entries()) add(`V139/${i}`, [item.word], item.template);
	for (const file of ["V139-additional-templates.json", "V104-occlusion-templates.json"])
		for (const [i, item] of read(new URL(`../lib/sign-practice/__fixtures__/${file}`, import.meta.url)).entries())
			add(`${file}/${i}`, item.words, await adaptD1Template(item.packed, review));
	for (const [id, word] of [["chao", "chào"], ["correct", "bạn khỏe không"]]) add(`CAMSCORE/${id}`, [word], data.templates[id]);
	add("CAMSCORE/chao-co", ["chào cô"], await adaptD1Template(read(new URL("../lib/sign-practice/__fixtures__/chao-co.json", import.meta.url)), review));
	const summary = {
		V115: { genuineReplay: counter(), impostor: counter() },
		V139: { genuineReplay: counter(), impostor: counter() },
		X1: { genuineReplay: counter(), impostor: counter(), negative: counter() },
		X2: { genuineReplay: counter(), impostor: counter(), negative: counter() },
		ownerGenuine: counter(), ownerNoise: counter(), ownerNoiseBySign: {},
		genuineRecall: { status: "BLOCKED_DATA", reason: "Two owner recordings only; replays and injected noise do not measure independent learners or static-sign recall." },
	};
	for (const target of speed.targets) for (const rate of speeds) for (const variant of variants) {
		const template = templates.get(target.id);
		count(summary.V115.genuineReplay, evaluate(attempt(template, rate, variant), template).passed);
		for (const id of target.impostors) count(summary.V115.impostor, evaluate(attempt(templates.get(id), rate, variant), template).passed);
	}
	for (const target of v139) {
		for (const variant of cases.filter((x) => x !== "second-missing")) count(summary.V139.genuineReplay, evaluate(replay(target.template, variant), target.template).passed);
		for (const other of v139) if (other !== target) count(summary.V139.impostor, evaluate(replay(other.template, "normal"), target.template).passed);
	}
	for (const [key, rows] of [["X1", scoringCases()], ["X2", x2Cases()]]) for (const row of rows)
		count(summary[key][row.kind === "negative" ? "negative" : row.kind === "wrong-sign" ? "impostor" : "genuineReplay"], result(row.query, row.template).passed);
	for (const [source, target] of [["chaoLeft", "chao"], ["owner", "correct"]]) {
		const query = data.queries[source];
		count(summary.ownerGenuine, result(query, data.templates[target]).passed);
		let seed = 7;
		const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
		const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
		const metric = counter();
		for (let k = 0; k < 40; k++) {
			const features = Float64Array.from(query.features);
			for (let i = 0; i < features.length; i++) if (query.mask[i] && i % 134 < 130) features[i] += 0.06 * gauss();
			const passed = result({ ...query, features }, data.templates[target]).passed;
			count(metric, passed); count(summary.ownerNoise, passed);
		}
		summary.ownerNoiseBySign[source] = metric;
	}
	const owner = ownerPanel(items, data);
	summary.ownerLookalike = owner.rows;
	summary.ownerResting = owner.restingOneHand;
	return { schemaVersion: 1, scorerCommit: data.sourceCommit, threshold: 0.5, corpus: { kind: "committed-panel", sha256: createHash("sha256").update(JSON.stringify(items)).digest("hex") }, summary, matrix: confusionMatrix(items) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
	const { values } = parseArgs({ options: {
		manifest: { type: "string" }, count: { type: "string" }, output: { type: "string" },
		"row-start": { type: "string" }, "row-count": { type: "string" },
		variants: { type: "string", default: "normal" }, "owner-only": { type: "boolean", default: false },
	} });
	let report;
	if (values.manifest) {
		const count = values.count === undefined ? Infinity : Number(values.count);
		if (count !== Infinity && (!Number.isSafeInteger(count) || count < 1)) throw new Error("count must be a positive integer");
		const loaded = await loadCorpus(values.manifest, count);
		const items = loaded.corpus.map((x) => ({ id: x.id, words: x.entries.map((e) => e.word), template: x.template }));
		const data = cameraVectors();
		report = { schemaVersion: 1, scorerCommit: data.sourceCommit, threshold: 0.5,
			corpus: { kind: "manifest", manifestSha256: loaded.manifestSha256, ready: loaded.ready, selected: items.length, selection: "V115 loadCorpus evenly spaced READY ids sorted by localeCompare" },
			genuineRecall: { status: "BLOCKED_DATA", reason: "Template replays are not real learner recall." }, owner: ownerPanel(items, data),
			matrix: values["owner-only"] ? null : confusionMatrix(items, {
				rowStart: Number(values["row-start"] ?? 0), rowCount: Number(values["row-count"] ?? items.length), replayVariants: values.variants.split(","),
				progress: (n) => { if (n % 25 === 0) process.stderr.write(`Completed ${n} matrix rows\n`); },
			}),
		};
	} else report = await evaluateFixedCorpus();
	const json = `${JSON.stringify(report)}\n`;
	if (values.output) writeFileSync(values.output, json); else process.stdout.write(json);
}
