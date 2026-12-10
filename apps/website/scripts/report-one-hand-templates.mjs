// Classifies READY sign templates by the hands that sign (matcher.activeHandSlot): one-handed templates are scored on the
// signing hand alone (either hand may sign); two-handed ones need both hands; "unclear" ones (no hand in signing space) keep the old scoring. Read-only report.
// usage: node scripts/report-one-hand-templates.mjs <sign-templates dir> [out.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { adaptD1Template, decodeTemplate, activeHandSlot, SIGNING_SPACE_Y } from "../lib/sign-practice/matcher.ts";

const [dir, out] = process.argv.slice(2);
if (!dir) throw new Error("usage: report-one-hand-templates.mjs <sign-templates dir> [out.json]");
const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
const words = new Map((manifest.entries ?? []).map((e) => [e.mediaId, e.word]));
const rows = [];
let unreadable = 0;
for (const [mediaId, record] of Object.entries(manifest.media)) {
	if (record.status !== "READY" || !record.processed) continue;
	try {
		const template = await adaptD1Template(JSON.parse(readFileSync(path.join(dir, `${mediaId}.json`), "utf8")), {
			dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true,
		});
		const clip = decodeTemplate(template);
		const slot = activeHandSlot(clip);
		// Frames with an observed wrist in signing space, per hand; "unclear" templates never show a hand there (scored as before).
		const raised = [0, 1].map((h) => Array.from({ length: clip.frames }, (_, t) => t).filter((t) => {
			const i = t * 134 + 126 + h * 2;
			return clip.mask[i] && clip.mask[i + 1] && clip.features[i + 1] < SIGNING_SPACE_Y;
		}).length);
		const unclear = slot === null && Math.max(...raised) < Math.max(3, clip.frames / 10);
		rows.push({ mediaId, word: words.get(mediaId), hands: slot !== null ? "one" : unclear ? "unclear" : "two", activeHand: slot === null ? null : slot ? "right" : "left", signingFrames: raised });
	} catch {
		unreadable++;
	}
}
const count = (pred) => rows.filter(pred).length;
const summary = {
	ready: rows.length,
	unreadable,
	oneHand: count((r) => r.hands === "one"),
	oneHandLeft: count((r) => r.activeHand === "left"),
	oneHandRight: count((r) => r.activeHand === "right"),
	twoHand: count((r) => r.hands === "two"),
	unclear: count((r) => r.hands === "unclear"),
};
console.log(JSON.stringify(summary));
if (out) writeFileSync(out, JSON.stringify({ summary, rows: rows.sort((a, b) => (a.word ?? "").localeCompare(b.word ?? "", "vi")) }, null, 1));
