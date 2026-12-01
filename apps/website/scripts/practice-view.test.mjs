import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
for (const mode of [
	"skip",
	"skip-empty",
	"sentence-stage2",
	"skip-then-quiz",
	"skip-receipt",
	"skip-receipt-exhausted",
	"skip-new-session",
	"composite",
	"legacy",
	"gate-off",
	"unlock",
])
	test(`practice production view: ${mode}`, () => {
		const result = spawnSync(
			process.execPath,
			[
				fileURLToPath(
					new URL("./fixtures/practice-view-probe.mjs", import.meta.url),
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
		assert.equal(JSON.parse(result.stdout).mode, mode);
	});
