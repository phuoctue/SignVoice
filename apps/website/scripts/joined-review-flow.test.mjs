import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const probe = fileURLToPath(
	new URL("./fixtures/joined-review-probe.mjs", import.meta.url),
);

for (const scenario of [
	"words-only-format-memory",
	"sentences-only",
	"mixed-over-30",
	"word-completion-to-sentences",
	"sentence-reload-no-double-submit-and-cap",
	"sentence-wrong-soft-goal",
]) {
	test(`N4 joined review flow probe: ${scenario}`, () => {
		const result = spawnSync(process.execPath, [probe, scenario], {
			encoding: "utf8",
			timeout: 30000,
		});
		assert.equal(
			result.status,
			0,
			result.stderr || result.stdout || String(result.error),
		);
		const output = JSON.parse(result.stdout);
		assert.equal(output.ok, true);
	});
}
