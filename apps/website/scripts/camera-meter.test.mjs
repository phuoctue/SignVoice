import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
test("camera meter preserves policy thresholds 0, 50, 100 and panel omits alternative lane UI", () => {
	const result = spawnSync(
		process.execPath,
		[
			fileURLToPath(
				new URL("./fixtures/camera-meter-probe.mjs", import.meta.url),
			),
		],
		{ encoding: "utf8", timeout: 30000 },
	);
	assert.equal(
		result.status,
		0,
		result.stderr || result.stdout || String(result.error),
	);
});
