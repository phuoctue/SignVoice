import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("collection review quiz result renders per-item camera recovery links without top-level topicId", () => {
	const result = spawnSync(
		process.execPath,
		[
			fileURLToPath(
				new URL("./fixtures/review-quiz-result-probe.mjs", import.meta.url),
			),
		],
		{ encoding: "utf8", timeout: 30000 },
	);
	assert.equal(
		result.status,
		0,
		result.stderr || result.stdout || String(result.error),
	);
	const output = JSON.parse(result.stdout);
	assert.equal(output.ok, true);
	assert.equal(output.hrefs.length, 2);
});
