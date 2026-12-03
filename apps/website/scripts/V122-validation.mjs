// Offline feature replay only. Template corpus and reviewer module are read-only inputs.
import assert from "node:assert/strict";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { matchSign } from "../lib/sign-practice/matcher.ts";
import { recordingDurationMs } from "../lib/sign-practice/capture/duration.ts";
import {
	loadCorpus,
	impostorsFor,
	attempt,
	variants,
	speeds,
} from "./V115-speed-benchmark.mjs";

const [root, reviewerModule, baselineModule, output] = process.argv.slice(2);
assert.ok(
	output,
	"Usage: node V122-validation.mjs corpus reviewer-module baseline-matcher output",
);
process.env.V121_LIBRARY = "1";
const review = await import(pathToFileURL(reviewerModule).href);
const baseline = await import(pathToFileURL(baselineModule).href);
const rows = [];
for (const sample of ["reviewer", "v115"]) {
	const corpus =
		sample === "reviewer" ? review.corpus : (await loadCorpus(root)).corpus;
	for (const speed of speeds) {
		const groups = Object.fromEntries(
			["unlimited", "short", "auto", "long"].map((mode) => [
				mode,
				Object.fromEntries(
					["genuine", "hard", "random"].map((cls) => [
						cls,
						{ n: 0, before: 0, v115: 0, after: 0, floorOnly: 0 },
					]),
				),
			]),
		);
		for (let i = 0; i < corpus.length; i++) {
			const target = corpus[i];
			const wrong =
				sample === "reviewer"
					? review.negatives[i]
					: (() => {
							const items = impostorsFor(corpus, i);
							return { hard: items.slice(0, 2), random: items.slice(2) };
						})();
			for (const variant of sample === "reviewer" ? [false, true] : variants) {
				for (const cls of ["genuine", "hard", "random"])
					for (const source of cls === "genuine" ? [target] : wrong[cls]) {
						const cache = new Map();
						for (const mode of Object.keys(groups)) {
							const limit =
								mode === "unlimited"
									? Infinity
									: recordingDurationMs(target.clip.capture.durationMs, mode);
							const key =
								source.clip.capture.durationMs / speed <= limit
									? Infinity
									: limit;
							if (!cache.has(key)) {
								const r =
									sample === "reviewer"
										? review.replay(source, speed, variant, key)
										: attempt(source.template, speed, variant, key);
								const query = r.q ?? r.query;
								const span = r.spans?.[1] ?? r.selected;
								const oldSpan = r.spans?.[0] ?? {
									reasons:
										span.durationMs < 1000 || span.frames.length < 6
											? ["TOO_SHORT"]
											: span.reasons,
								};
								const now = matchSign(query, target.template),
									old = baseline.matchSign(query, target.template);
								const valid =
									!span.reasons.length &&
									now.quality.usable &&
									!now.reasons.length;
								const priorScore = Math.exp(
									-(now.distance + 3 * Math.max(0, now.distance - 0.06)) / 0.2,
								);
								cache.set(key, {
									before: !oldSpan.reasons.length && old.passed(0.5),
									v115: valid && priorScore >= 0.5,
									after: !span.reasons.length && now.passed(0.5),
									floorOnly: valid && Math.exp(-now.distance / 0.2) >= 0.5,
								});
							}
							const counts = groups[mode][cls],
								result = cache.get(key);
							counts.n++;
							for (const metric of ["before", "v115", "after", "floorOnly"])
								counts[metric] += +result[metric];
						}
					}
			}
		}
		for (const [mode, classes] of Object.entries(groups)) {
			rows.push({ sample, speed, mode, ...classes });
			for (const cls of ["hard", "random"]) {
				const r = classes[cls];
				assert.ok(
					!r.n || (r.after - r.before) / r.n <= 0.008 + 1e-12,
					JSON.stringify(rows.at(-1)),
				);
			}
		}
		fs.writeFileSync(output, JSON.stringify({ rows }, null, 2));
		console.log(sample, speed, JSON.stringify(groups.unlimited));
	}
}
