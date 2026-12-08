import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptD1Template, matchSign } from "../lib/sign-practice/matcher.ts";
import {
	attempt,
	evaluate,
	speeds,
	variants,
} from "./V115-speed-benchmark.mjs";

const fixture = JSON.parse(
	readFileSync(
		new URL("./fixtures/V115-speed-corpus.json", import.meta.url),
		"utf8",
	),
);
const templates = new Map(
	await Promise.all(
		fixture.corpus.map(async ({ id, packed }) => [
			id,
			await adaptD1Template(packed, {
				dominantHand: "right",
				motion: "dynamic",
				reviewed: false,
				policyAllowed: true,
			}),
		]),
	),
);

test("V115 deterministic speed benchmark retains numeric feedback and bounds look-alike accepts", () => {
	const rows = [];
	for (const speed of speeds) {
		const row = {
			speed,
			genuine: 0,
			impostors: 0,
			impostorTotal: 0,
			beforeGenuine: 0,
			beforeImpostors: 0,
			scorable: 0,
			total: 0,
		};
		for (const target of fixture.targets)
			for (const variant of variants) {
				const template = templates.get(target.id),
					replay = attempt(template, speed, variant);
				const actual = evaluate(replay, template);
				assert.ok(Number.isFinite(actual.score) && actual.score >= 0 && actual.score <= 1);
				row.genuine += +actual.passed;
				row.scorable += +actual.scorable;
				row.total++;
				row.beforeGenuine += +actual.baselinePassed;
				for (const id of target.impostors) {
					const actual = evaluate(
						attempt(templates.get(id), speed, variant),
						template,
					);
					row.impostors += +actual.passed;
					row.impostorTotal++;
					row.beforeImpostors += +actual.baselinePassed;
				}
				const absent = {
					...replay.query,
					mask: new Uint8Array(replay.query.mask.length),
				};
				assert.equal(matchSign(absent, template).passed(0.5), false);
			}
		rows.push(row);
	}
	assert.ok(
		rows.at(-1).scorable / rows.at(-1).total > .95,
		JSON.stringify(rows),
	);
	// Owner removed the hard cap (bfa03fe3); use the V139 look-alike ceiling, retaining a genuine recall floor.
	for (const row of rows) {
		assert.ok(row.genuine / row.total >= 1 / 3, JSON.stringify(rows));
		assert.ok(row.impostorTotal > 0);
		assert.ok(row.impostors / row.impostorTotal <= .25, JSON.stringify(rows));
	}
});

test("V115 warps shorten evidence without manufacturing observations", () => {
	const template = templates.get(fixture.targets[0].id);
	const normal = attempt(template, 1),
		fast = attempt(template, 2.5);
	assert.ok(
		fast.query.capture.sourceFrames < normal.query.capture.sourceFrames,
	);
	assert.ok(fast.query.capture.durationMs < normal.query.capture.durationMs);
	assert.equal(fast.query.frames, template.frames);
	for (let i = 0; i < fast.query.mask.length; i++)
		if (fast.query.mask[i]) assert.ok(Number.isFinite(fast.query.features[i]));
});

test("V115 recording budget starts with visible hands, including a delayed onset", () => {
	const base = templates.get(fixture.targets[0].id),
		mask = Array.from(base.mask);
	for (let t = 0; t < base.frames; t++)
		for (let d = 0; d < 130; d++) mask[t * 134 + d] = t < 8 ? 0 : 1;
	// Use a fully defined hand shape after onset so missing features cannot affect the timer.
	const template = {
		...base,
		mask,
		features: Array.from(base.features, (v) => v || 1),
		timestampsMs: Array.from({ length: base.frames }, (_, t) => t * 100),
	};
	const timed = attempt(template, 1, "uniform", 500);
	assert.equal(timed.cut, true);
	assert.ok(timed.landmarks.at(-1).timestampMs >= 1200);
	assert.ok(timed.landmarks.at(-1).timestampMs <= 1350);
});
