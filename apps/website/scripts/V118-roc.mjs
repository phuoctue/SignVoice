import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadCorpus, attempt, speeds } from "./V115-speed-benchmark.mjs";
import { negatives, variants } from "./V118-benchmark.mjs";
import { matchSign } from "../lib/sign-practice/matcher.ts";
import { assessQuality } from "../lib/sign-practice/quality.ts";

const [root, output, count = "256", baseline, candidate] =
	process.argv.slice(2);
const oldQuality = baseline
	? (await import(pathToFileURL(baseline))).assessQuality
	: assessQuality;
const newQuality = candidate
	? (await import(pathToFileURL(candidate))).assessQuality
	: assessQuality;
const { corpus, ...metadata } = await loadCorpus(root, Number(count));
const wrong = corpus.map((_, i) => negatives(corpus, i));
const thresholds = [
	0.04, 0.05, 0.06, 0.07, 0.07965735902799727, 0.09, 0.1, 0.12, 0.14, 0.18,
];
const ablations = {
	unchanged: [],
	coverage: ["HAND_COVERAGE"],
	gap: ["HAND_GAP"],
	phase: ["MISSING_PHASE", "REVERSED_PHASE"],
	all: ["HAND_COVERAGE", "HAND_GAP", "MISSING_PHASE", "REVERSED_PHASE"],
};
const rows = [],
	failures = [];
for (const speed of speeds) {
	const captures = new Map();
	const capture = (item, variant) => {
		const key = `${item.id}/${variant}`;
		if (!captures.has(key))
			captures.set(key, attempt(item.template, speed, variant));
		return captures.get(key);
	};
	const row = {
		speed,
		genuine: {
			total: 0,
			before: 0,
			after: 0,
			first: {},
			histogram: Array(10).fill(0),
			scorableHistogram: Array(10).fill(0),
		},
		impostors: {},
		roc: [],
	};
	row.roc = Object.entries(ablations).flatMap(([name, drop]) =>
		thresholds.map((distance) => ({
			name,
			drop,
			distance,
			genuine: 0,
			impostors: {},
		})),
	);
	const measure = (item, target, variant, kind) => {
		const c = capture(item, variant),
			r = matchSign(c.query, target.template);
		const old = oldQuality(c.query, target.clip, target.template);
		const assessment = newQuality(c.query, target.clip, target.template);
		const reasons = [
			...c.selected.reasons.map((s) => `SPAN_${s}`),
			...assessment.reasons,
		];
		const passed =
				!reasons.length && Number.isFinite(r.distance) && r.score >= 0.5,
			before =
				!c.selected.reasons.length && old.quality.usable && r.score >= 0.5;
		if (kind !== "genuine")
			row.impostors[kind] ??= { total: 0, before: 0, after: 0 };
		const stats = kind === "genuine" ? row.genuine : row.impostors[kind];
		stats.total++;
		stats.before += +before;
		stats.after += +passed;
		if (kind === "genuine") {
			const first = reasons[0] ?? (r.score < 0.5 ? "SCORE" : "PASS");
			stats.first[first] = (stats.first[first] ?? 0) + 1;
			const bin = Math.min(9, Math.floor(r.score * 10));
			stats.histogram[bin]++;
			if (!reasons.length) stats.scorableHistogram[bin]++;
			if (speed === 1 && !passed)
				failures.push({
					id: target.id,
					variant,
					first,
					reasons,
					score: r.score,
					distance: r.distance,
					capture: c.query.capture,
				});
		}
		for (const roc of row.roc) {
			const accepts =
				reasons.every((s) => roc.drop.includes(s)) &&
				r.distance <= roc.distance;
			if (kind === "genuine") roc.genuine += +accepts;
			else roc.impostors[kind] = (roc.impostors[kind] ?? 0) + +accepts;
		}
	};
	for (let i = 0; i < corpus.length; i++)
		for (const variant of variants) {
			measure(corpus[i], corpus[i], variant, "genuine");
			for (const { item, kind } of wrong[i])
				measure(item, corpus[i], variant, kind);
		}
	rows.push(row);
	console.log(JSON.stringify({ ...row, roc: undefined }));
}
writeFileSync(
	output,
	JSON.stringify(
		{
			metadata,
			model: "V115 unchanged replay; gate ablations are diagnostic only",
			rows,
			failures,
		},
		null,
		2,
	),
);
