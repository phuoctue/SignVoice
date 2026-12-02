import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { loadTemplate } from "../lib/sign-practice/capture/index.ts";
const root = process.argv[2];
if (!root)
	throw new Error(
		"Usage: node scripts/audit-templates.mjs <deploy/sign-templates> [output.json]",
	);
// Matches the camera hook default exactly, before policy authorization is applied.
const review = {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: !process.argv.includes("--policy-allowed"),
	policyAllowed: process.argv.includes("--policy-allowed"),
};
const manifest = JSON.parse(
	readFileSync(path.join(root, "manifest.json"), "utf8"),
);
const histogram = {},
	flags = {},
	statuses = {},
	examples = {};
let total = 0;
for (const file of readdirSync(root).filter((name) =>
	/^[a-f0-9]{64}\.json$/.test(name),
)) {
	total++;
	const packed = JSON.parse(readFileSync(path.join(root, file), "utf8"));
	const status = manifest.media[file.slice(0, -5)]?.status ?? "UNKNOWN";
	statuses[status] = (statuses[status] ?? 0) + 1;
	for (const flag of packed.quality.qcFlags)
		flags[flag] = (flags[flag] ?? 0) + 1;
	let code = "OK";
	try {
		const template = await loadTemplate(
			packed,
			{ review },
			new AbortController().signal,
		);
		if (!template.quality.usable) throw new Error("TEMPLATE_UNUSABLE");
	} catch (error) {
		code = error.message;
	}
	histogram[code] = (histogram[code] ?? 0) + 1;
	examples[code] ??= file;
}
const result = { total, histogram, flags, statuses, examples };
assert.equal(
	Object.values(histogram).reduce((a, b) => a + b, 0),
	total,
);
if (process.argv[3] && !process.argv[3].startsWith("--"))
	writeFileSync(process.argv[3], JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
