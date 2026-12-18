import assert from "node:assert/strict";
import { test } from "node:test";
import { adaptD1Template } from "../lib/sign-practice/matcher.ts";
import { readFileSync } from "node:fs";
import * as harness from "./camera-lookalike.mjs";

test("matrix counts aliases separately from impostors and ranks tied candidates deterministically", async () => {
	assert.equal(typeof harness.confusionMatrix, "function");
	const fixture = (name) => JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}.json`, import.meta.url), "utf8"));
	const review = { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true };
	const chao = await adaptD1Template(fixture("chao"), review);
	const ban = await adaptD1Template(fixture("ban-khoe-khong"), review);
	const items = [
		{ id: "a", words: ["salute"], template: chao },
		{ id: "b", words: ["salute", "hello"], template: chao },
		{ id: "c", words: ["how are you"], template: ban },
	];
	const report = harness.confusionMatrix(items);
	assert.equal(report.rows.length, 3);
	assert.deepEqual(report.rows.map((r) => r.source), ["a", "b", "c"]);
	assert.equal(report.metrics.genuineReplay.total, 3);
	assert.equal(report.metrics.alias.total, 2);
	assert.equal(report.metrics.impostor.total, 4);
	assert.deepEqual(report.rows[0].topK.slice(0, 2).map((r) => r.id), ["a", "b"]);
	assert.deepEqual(report.rows[0].accepted.filter((i) => i < 2), [0, 1]);
	const shard = harness.confusionMatrix(items, { rowStart: 1, rowCount: 1 });
	assert.deepEqual(shard.rows, report.rows.slice(1, 2));
	assert.equal(shard.metrics.genuineReplay.total, 1);
	assert.throws(() => harness.confusionMatrix(items, { rowStart: -1 }), /rowStart/);
	assert.throws(() => harness.confusionMatrix(items, { rowStart: 3 }), /empty/);
	assert.throws(() => harness.confusionMatrix(items, { replayVariants: ["typo"] }), /variant/);
	assert.throws(() => harness.confusionMatrix([]), /empty/);
	assert.throws(() => harness.confusionMatrix([items[0], items[0]]), /duplicate/);
});

test("fixed camera corpus keeps false accepts within measured ceilings", async () => {
	const report = await harness.evaluateFixedCorpus();
	const { ownerLookalike, ...metrics } = report.summary;
	console.log(JSON.stringify({ ...metrics, ownerLookalike: ownerLookalike.map(({ source, accepted, total }) => ({ source, accepted, total })), matrix: report.matrix.metrics }));
	assert.equal(report.matrix.targets.length, 45);
	assert.equal(report.matrix.metrics.impostor.total, 1978);
	assert.equal(report.summary.V115.impostor.total, 672);
	assert.equal(report.summary.V139.impostor.total, 110);
	assert.equal(report.summary.ownerNoise.total, 80);
	assert.equal(report.summary.genuineRecall.status, "BLOCKED_DATA");
	assert.ok(report.summary.ownerLookalike[1].topK.every((r) => !r.words.includes("bạn khỏe không")));
	// CAMEASY owner budget: easier practice with at most 200 fixed-panel wrong accepts.
	assert.ok(report.summary.V115.impostor.accepted <= 100);
	assert.ok(report.summary.V139.impostor.accepted <= 16);
	assert.ok(report.matrix.metrics.impostor.accepted <= 200);
	assert.ok(report.matrix.metrics.genuineReplay.accepted >= 24);
	assert.ok(report.summary.V115.genuineReplay.accepted >= 126);
	assert.ok(report.summary.V139.genuineReplay.accepted >= 90);
	for (const [i, row] of ownerLookalike.entries()) assert.ok(row.accepted <= [5, 2][i], row.source);
	assert.equal(report.summary.ownerGenuine.accepted, 2);
	assert.equal(report.summary.X2.genuineReplay.accepted, 19);
	assert.equal(report.summary.ownerNoise.accepted, 80);
	assert.equal(report.summary.ownerResting.accepted, 0);
});
