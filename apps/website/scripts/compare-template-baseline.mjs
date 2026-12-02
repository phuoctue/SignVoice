import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const root = mkdtempSync(join(tmpdir(), "v49-baseline-"));
for (const file of ["matcher.ts", "quality.ts", "types.ts"])
	writeFileSync(
		join(root, file),
		execFileSync("git", [
			"show",
			`5f85876d:apps/website/lib/sign-practice/${file}`,
		]),
	);
const { adaptD1Template } = await import(
	pathToFileURL(join(root, "matcher.ts")).href
);
const fixture = JSON.parse(readFileSync(process.argv[2], "utf8"));
const ref = await adaptD1Template(fixture, {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: true,
});
console.log(
	JSON.stringify({
		commit: "5f85876d",
		fixture: fixture.mediaId,
		quality: ref.quality,
		error: ref.quality.usable ? null : "TEMPLATE_UNUSABLE",
	}),
);
