import { writeFileSync } from "node:fs";
import {
	loadCorpus,
	attempt,
	evaluate,
	variants,
} from "./V115-speed-benchmark.mjs";
import { matchSign } from "../lib/sign-practice/matcher.ts";

const { corpus, ...metadata } = await loadCorpus(
	process.argv[2],
	Number(process.argv[4] ?? 256),
);
const groups = {};
for (const variant of ["identity", ...variants]) {
	const rows = corpus.map(({ id, clip, template }) => {
		const r =
			variant === "identity"
				? matchSign(clip, template)
				: evaluate(attempt(template, 1, variant), template);
		return {
			id,
			capture:
				variant === "identity"
					? clip.capture
					: attempt(template, 1, variant).query.capture,
			score: r.score,
			distance: r.distance,
			reasons: r.reasons,
			first: r.reasons[0] ?? (r.score < 0.5 ? "SCORE" : "PASS"),
		};
	});
	groups[variant] = { first: {}, histogram: Array(10).fill(0), rows };
	for (const r of rows) {
		groups[variant].first[r.first] = (groups[variant].first[r.first] ?? 0) + 1;
		groups[variant].histogram[Math.min(9, Math.floor(r.score * 10))]++;
	}
	console.log(variant, groups[variant].first, groups[variant].histogram);
}
writeFileSync(process.argv[3], JSON.stringify({ metadata, groups }, null, 2));
for (const [name, quality] of Object.entries({
	coverage: { minCoverage: 0 },
	gap: { maxGapMs: 100000 },
	phase: { minPhaseCoverage: 0, minDirectionCosine: -1 },
	all: {
		minCoverage: 0,
		maxGapMs: 100000,
		minPhaseCoverage: 0,
		minDirectionCosine: -1,
	},
})) {
	let pass = 0;
	for (const { template } of corpus)
		for (const variant of variants)
			pass += +evaluate(attempt(template, 1, variant), template, { quality })
				.passed;
	console.log(name, pass, "/", corpus.length * 4);
}
