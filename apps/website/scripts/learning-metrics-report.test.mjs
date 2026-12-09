import assert from "node:assert/strict";
import test from "node:test";
import {
	readLearningSamples,
	summarizeLearningMetrics,
} from "../../../scripts/learning-metrics-report.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("reports completion and retries with explicit denominators and null for no starts", () => {
	const row = (events, retry = false, error = "none") => ({
		version: 1,
		platform: "web",
		flow: "word",
		events,
		retry,
		error,
	});
	const report = summarizeLearningMetrics([
		row(["learning_started", "request_failed"], false, "unavailable"),
		row(["lesson_completed"], true),
		row(["learning_started"]),
	]);
	assert.deepEqual(report.retryRate, {
		numerator: 1,
		denominator: 3,
		rate: 1 / 3,
	});
	assert.deepEqual(report.flows.word.completionRate, {
		numerator: 1,
		denominator: 2,
		rate: 0.5,
	});
	assert.equal(summarizeLearningMetrics([]).retryRate.rate, null);
});
test("rejects unknown properties and enums instead of echoing private data", () => {
	const row = {
		version: 1,
		platform: "flutter",
		flow: "review",
		events: [],
		retry: false,
		error: "none",
	};
	for (const bad of [
		{ ...row, email: "secret" },
		{ ...row, events: ["secret"] },
		{ ...row, error: "private URL" },
		{ ...row, flow: "private URL" },
	]) {
		assert.throws(
			() => summarizeLearningMetrics([bad]),
			/Invalid learning sample/,
		);
	}
});

test("CLI reads mixed local logs, emits a report and rejects private fields without echo", (t) => {
	const directory = mkdtempSync(join(tmpdir(), "learning-metrics-"));
	const path = join(directory, "local.log");
	t.after(() => {unlinkSync(path); rmdirSync(directory);});
	const row = {
		version: 1,
		platform: "flutter",
		flow: "sentence_review",
		events: ["learning_started", "review_completed"],
		error: "none",
		retry: false,
	};
	writeFileSync(
		path,
		`unrelated native output\nI/flutter (123): SIGNVOICE_LEARNING ${JSON.stringify(row)}\n`,
	);
	assert.deepEqual(readLearningSamples(`[${JSON.stringify(row)}]`), [row]);
	const script = fileURLToPath(
		new URL("../../../scripts/learning-metrics-report.mjs", import.meta.url),
	);
	let result = spawnSync(process.execPath, [script, path], {
		encoding: "utf8",
	});
	assert.equal(result.status, 0);
	assert.deepEqual(
		JSON.parse(result.stdout).flows.sentence_review.completionRate,
		{ numerator: 1, denominator: 1, rate: 1 },
	);
	writeFileSync(
		path,
		JSON.stringify([{ ...row, email: "private@example.invalid" }]),
	);
	result = spawnSync(process.execPath, [script, path], { encoding: "utf8" });
	assert.equal(result.status, 1);
	assert.equal(
		`${result.stdout}${result.stderr}`.includes("private@example.invalid"),
		false,
	);
});
