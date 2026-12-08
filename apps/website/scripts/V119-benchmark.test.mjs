import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { performance } from "node:perf_hooks";
import { adaptD1Template, decodeTemplate } from "../lib/sign-practice/matcher.ts";
import { review } from "./V118-benchmark.mjs";
import { benchmark, policies } from "./V119-roc.mjs";

test("V119 deterministic tier ROC subset uses under 30 CPU seconds and never hides baseline false accepts", async (t) => {
	const started = performance.now();
	const cpuStarted = process.cpuUsage();
	const fixture = JSON.parse(readFileSync(new URL("./fixtures/V115-speed-corpus.json", import.meta.url), "utf8"));
	const ids = new Set(fixture.targets.slice(0, 2).flatMap(t => [t.id, ...t.impostors]));
	const corpus = await Promise.all(fixture.corpus.filter(x => ids.has(x.id)).map(async x => {
		const template = await adaptD1Template(x.packed, review);
		return { ...x, template, clip: decodeTemplate(template) };
	}));
	const result = await benchmark(corpus);
	assert.equal(result.rows.length, 7);
	for (const row of result.rows) {
		assert.equal(row.totals.genuine, corpus.length * 4);
		assert.equal(row.totals["signer-proxy"], corpus.length * 2);
		assert.equal(row.roc.length, policies.length);
		for (const roc of row.roc) {
			for (const kind of Object.keys(row.totals)) assert.ok(roc.after[kind] >= row.before[kind]);
			if (roc.safe) for (const kind of ["same-topic-neighbour", "shared-handshape", "random", "global-neighbour"]) {
				if (row.totals[kind]) assert.ok(roc.after[kind] / row.totals[kind] <= .03);
			}
		}
	}
	const cpu = process.cpuUsage(cpuStarted), cpuMs = (cpu.user + cpu.system) / 1000;
	const wallMs = performance.now() - started;
	t.diagnostic(`V119 CPU ${cpuMs.toFixed(0)}ms, wall ${wallMs.toFixed(0)}ms`);
	// Concurrent test files compete for CPU; retain the compute budget and a bounded wall-clock watchdog.
	assert.ok(cpuMs < 30000, `CPU ${cpuMs}ms`);
	assert.ok(wallMs < 120000, `wall ${wallMs}ms`);
});
