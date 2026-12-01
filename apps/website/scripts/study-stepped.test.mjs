import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("topic study stepped flow: watch -> camera -> back -> pass -> exempt skip", () => {
	const result = spawnSync(
		process.execPath,
		[
			fileURLToPath(
				new URL("./fixtures/study-stepped-probe.mjs", import.meta.url),
			),
		],
		{ encoding: "utf8", timeout: 30000 },
	);
	assert.equal(
		result.status,
		0,
		result.stderr || result.stdout || String(result.error),
	);
	assert.equal(JSON.parse(result.stdout).ok, true);
});
