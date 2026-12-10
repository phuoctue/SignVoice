import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
for (const mode of [
	"start",
	"submit",
	"same-start",
	"same-submit",
	"keyboard",
	"review",
	"review-context",
	"notebook-exact",
	"notebook-stale",
	"notebook-removed",
	"notebook-race",
])
	test(`sentence production view: ${mode}`, () => {
		const result = spawnSync(
			process.execPath,
			[
				fileURLToPath(
					new URL("./fixtures/sentence-view-probe.mjs", import.meta.url),
				),
				mode,
			],
			{ encoding: "utf8", timeout: 30000 },
		);
		assert.equal(
			result.status,
			0,
			result.stderr || result.stdout || String(result.error),
		);
	});
