// Lists READY sign templates whose reference hands hang at rest (below a seated webcam frame) or repeat the sign.
// Such templates are scored on their signing windows by matcher.signingWindows; this report is read-only.
// usage: node scripts/report-rest-heavy-templates.mjs <sign-templates dir> [out.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { adaptD1Template, decodeTemplate, signingWindows } from "../lib/sign-practice/matcher.ts";

const [dir, out] = process.argv.slice(2);
if (!dir) throw new Error("usage: report-rest-heavy-templates.mjs <sign-templates dir> [out.json]");
const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
const words = new Map((manifest.entries ?? []).map((e) => [e.mediaId, e.word]));
const rows = [];
for (const [mediaId, record] of Object.entries(manifest.media)) {
	if (record.status !== "READY" || !record.processed) continue;
	try {
		const template = await adaptD1Template(JSON.parse(readFileSync(path.join(dir, `${mediaId}.json`), "utf8")), {
			dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true,
		});
		const windows = signingWindows(decodeTemplate(template));
		if (!windows) continue;
		const [whole] = windows;
		rows.push({
			mediaId, word: words.get(mediaId), frames: template.frames,
			trimmedFrames: template.frames - (whole[1] - whole[0] + 1), repetitions: Math.max(1, windows.length - 1),
		});
	} catch { /* unreadable templates are the template audit's concern */ }
}
const summary = { affected: rows.length, repeated: rows.filter((r) => r.repetitions > 1).length };
console.log(JSON.stringify(summary));
if (out) writeFileSync(out, JSON.stringify({ summary, rows }, null, 1));
