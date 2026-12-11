// Z1: offline evidence only. Never import into application code.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { activeHandSlot, keepHand, matchSign, mirrorClip } from "../lib/sign-practice/matcher.ts";
import { motionEnergy } from "../lib/sign-practice/quality.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { loadCorpus } from "./V115-speed-benchmark.mjs";
import { featureDistance, featureVector, penalizedScore, runExperiments } from "./camera-feature-experiments.mjs";

const manifestHash = "289322f48c68bd0f6171ad6580a14b672e8ae6bdddc98bbbdaa957b032ccde7c";
const read = (url) => JSON.parse(readFileSync(url, "utf8"));

/** Exact REV-CAMHAND2/CAMSF probe: frame 12 held, deterministic XY sinusoid.
 * Historical reports call amplitude sigma; this is NOT Gaussian detector noise. */
export function frozenPose(frames, amplitude) {
	const anchor = frames[12];
	assert.ok(anchor, "Frozen probe needs capture frame 12");
	return frames.map((frame, i) => ({ ...frame,
		hands: anchor.hands.map((hand) => hand?.map(([x, y, z]) => [x + Math.sin(i) * amplitude, y + Math.cos(i * 1.7) * amplitude, z]) ?? null),
		pose: anchor.pose,
	}));
}

function otherHandSeen(clip, active) {
	const other = 1 - active;
	for (let t = 0; t < clip.frames; t++) {
		const offset = t * 134;
		// Match report-one-hand-templates.mjs: observation requires both wrist XY masks.
		if (clip.mask[offset + 126 + other * 2] && clip.mask[offset + 127 + other * 2]) return true;
	}
	return false;
}

export function editorialRows(items) {
	return items.flatMap((item) => {
		const active = activeHandSlot(item.clip);
		return active === null || otherHandSeen(item.clip, active) ? [] : [{ mediaId: item.id,
			words: [...new Set(item.entries.map((e) => e.word))].join(" | "), activeHand: active === 0 ? "left" : "right",
			otherHand: "never-observed", status: "DRAFT_OWNER_REVIEW", expertDecision: "", source: "D1 wrist XY masks; not proof of linguistic hand count" }];
	});
}

export function toCsv(rows) {
	const keys = ["mediaId", "words", "activeHand", "otherHand", "status", "expertDecision", "source"];
	const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
	return `${[keys, ...rows.map((row) => keys.map((key) => row[key]))].map((row) => row.map(quote).join(",")).join("\r\n")}\r\n`;
}

function palmScore(query, templateClip, result) {
	const reference = featureVector(templateClip, "palm");
	const distances = [query, mirrorClip(query)].map((q) => featureDistance(featureVector(q, "palm"), reference)).filter((d) => d !== null);
	const distance = distances.length ? Math.min(...distances) : null;
	return { distance, score: penalizedScore(result.score, distance, .5) };
}

export async function runAudit(manifest) {
	const loaded = await loadCorpus(manifest, Infinity);
	assert.equal(loaded.manifestSha256, manifestHash, "Z1 requires the pinned X2 manifest");
	assert.equal(loaded.ready, 3592);
	const all = [...loaded.corpus].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	const oneHand = all.filter((x) => activeHandSlot(x.clip) !== null);
	assert.equal(oneHand.length, 1227);
	const editorial = editorialRows(all);
	assert.equal(editorial.length, 721, "Editorial template set changed");
	const sampled = all.filter((_, i) => i % 3 === 0);
	const twoHand = sampled.filter((x) => activeHandSlot(x.clip) === null);
	assert.equal(sampled.length, 1198);
	assert.equal(twoHand.length, 785);
	const windowStatic = [], wholeStatic = [], raiseThenHold = [];
	for (const item of oneHand) {
		const result = matchSign(item.clip, item.template);
		const wholeMotion = motionEnergy(keepHand(item.clip, activeHandSlot(item.clip)));
		const row = { mediaId: item.id, words: item.entries.map((e) => e.word), windowMotion: result.quality.referenceMotion, wholeMotion };
		if (wholeMotion < .08) wholeStatic.push(row);
		if (result.quality.referenceMotion < .08) {
			windowStatic.push(row);
			if (wholeMotion >= .08) raiseThenHold.push(row);
		}
	}
	assert.equal(windowStatic.length, 65);
	assert.equal(wholeStatic.length, 56);
	assert.equal(raiseThenHold.length, 9);
	const owner = read(new URL("../lib/sign-practice/__fixtures__/owner-chao-landmarks.json", import.meta.url));
	const sweep = [];
	for (const amplitude of [.002, .005, .01]) {
		const frames = frozenPose(owner.frames, amplitude), hits = [], palmHits = [];
		for (const item of twoHand) {
			const clip = extractClip(frames, owner.aspect, "right", item.template.frames);
			const query = { ...clip, mask: clip.observedMask };
			const result = matchSign(query, item.template);
			if (!result.passed(.5)) continue;
			const palm = palmScore(query, item.clip, result);
			const row = { mediaId: item.id, words: item.entries.map((e) => e.word), score: result.score,
				palmScore: palm.score, palmDistance: palm.distance, components: result.components, quality: result.quality };
			hits.push(row);
			if (palm.score >= .5) palmHits.push(row.mediaId);
		}
		sweep.push({ amplitude, noise: "sin(i), cos(1.7*i); XY only; frame 12 pose held", total: twoHand.length,
			baselineAccepted: hits.length, palmStatic80Accepted: palmHits.length, hits, palmHits });
		console.log(`Frozen amplitude ${amplitude}: ${hits.length}/${twoHand.length}; palm .5 + static .80: ${palmHits.length}/${twoHand.length}`);
	}
	assert.equal(sweep[1].baselineAccepted, 30, "REV-CAMHAND2 frozen .005 baseline changed");
	console.log("Replaying Y2 fixed panel, full owner sweeps, noise and rest/frozen controls");
	// Current v2 already contains CAMSF's whole-template .80 rule. Do not count it twice
	// or present Y2 palm .5 and palm+.80 as independent experiments.
	const features = await runExperiments(manifest);
	for (const [group, expected] of Object.entries({ matrixImpostor: [74, 1978], "lookalikeFull:chaoLeft": [259, 3591],
		"lookalikeFull:owner": [136, 3591], restFrozen: [0, 4908], "ownerOriginal:chaoLeft": [1, 1], "ownerOriginal:owner": [1, 1],
		"ownerNoise:chaoLeft": [40, 40], "ownerNoise:owner": [40, 40] })) {
		const actual = features.metrics["palm:0.5"][group];
		assert.deepEqual([actual.accepted, actual.total], expected, `Y2 palm .5 + static .80 mismatch: ${group}`);
	}
	assert.equal(createHash("sha256").update(readFileSync(resolve(manifest, "manifest.json"))).digest("hex"), manifestHash);
	return { schemaVersion: 1, manifestHash, panelHash: features.panelHash, scorerCommit: features.scorerCommit,
		protocol: "v2 baseline includes static .80; candidate adds palm .5 penalty with baseline passed(.5) required; frozen amplitudes follow historical sinusoidal probe, not Gaussian sigma",
		sourceHashes: Object.fromEntries(["../lib/sign-practice/matcher.ts", "../lib/sign-practice/quality.ts", "../lib/sign-practice/capture/extractor.ts", "./camera-feature-experiments.mjs"].map((file) =>
			[file, createHash("sha256").update(readFileSync(new URL(file, import.meta.url))).digest("hex")])),
		counts: { ready: loaded.ready, oneHand: oneHand.length, editorial: editorial.length, sampled: sampled.length, twoHandOrUnclear: twoHand.length },
		sampledIds: sampled.map((x) => x.id), twoHandIds: twoHand.map((x) => x.id), sweep,
		staticGroups: { windowStatic, wholeStatic, raiseThenHold }, editorial,
		features, genuineRecall: "BLOCKED_DATA", wristDecision: "DEFER_INSUFFICIENT_OWNER_WRIST_EVIDENCE" };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
	const { values } = parseArgs({ options: { manifest: { type: "string" }, output: { type: "string" }, csv: { type: "string" } } });
	if (!values.manifest || !values.output || !values.csv) throw new Error("Usage: --manifest PINNED_DIRECTORY --output REPORT.json --csv EDITOR.csv");
	// Never overwrite manifest inputs with generated reports.
	for (const file of [values.output, values.csv]) {
		const output = resolve(file).toLowerCase(), input = resolve(values.manifest).toLowerCase();
		assert.ok(!output.startsWith(`${input}/`) && !output.startsWith(`${input}\\`) && output !== input, "Output must be outside manifest directory");
	}
	assert.notEqual(resolve(values.output).toLowerCase(), resolve(values.csv).toLowerCase());
	const result = await runAudit(values.manifest);
	writeFileSync(values.output, `${JSON.stringify(result)}\n`);
	writeFileSync(values.csv, toCsv(result.editorial));
}
