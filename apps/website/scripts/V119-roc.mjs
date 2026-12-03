import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { attempt, loadCorpus, speeds } from "./V115-speed-benchmark.mjs";
import { negatives, replay, variants } from "./V118-benchmark.mjs";
import { acceptsSoft, tierEvidence } from "./V119-tier.mjs";

export const policies = [.8, .85, .9, .95, .975, .99].flatMap(high =>
	[.9, .95, .975, .99].flatMap(observed =>
		[.5, .6, .7, .8].flatMap(coverage =>
			[1.25, 1.5, 2].map(gap => ({ high, observed, coverage, gap })))));

export async function benchmark(corpus, speedList = speeds, signerVariation = true) {
	const wrong = corpus.map((_, i) => negatives(corpus, i));
	const rows = [];
	for (const speed of speedList) {
		const cache = new Map(), records = [];
		const capture = (item, variant) => {
			const key = `${item.id}/${variant}`;
			if (!cache.has(key)) cache.set(key, attempt(item.template, speed, variant));
			return cache.get(key);
		};
		const measure = (c, target, kind) => {
			const e = c.query ? tierEvidence(c.query, target.template) : { strict: false, eligible: false };
			if (c.selected.reasons.length) { e.strict = false; e.eligible = false; }
			records.push({ ...e, kind });
		};
		for (let i = 0; i < corpus.length; i++) {
			const target = corpus[i];
			for (const variant of variants) {
				measure(capture(target, variant), target, "genuine");
				for (const { item, kind } of wrong[i]) measure(capture(item, variant), target, kind);
			}
			if (signerVariation) for (const scale of [.8, 1.25]) {
				// Sensitivity proxy only: reconstructed image landmarks, not a new signer recording.
				measure(replay(target, speed, "jitter-drop", { scale, tx: .04, ty: -.03, angle: .035 }), target, "signer-proxy");
			}
		}
		const totals = {}, before = {};
		for (const e of records) {
			totals[e.kind] = (totals[e.kind] ?? 0) + 1;
			before[e.kind] = (before[e.kind] ?? 0) + +e.strict;
		}
		const roc = policies.map(policy => {
			const after = { ...before }, added = {};
			for (const e of records) if (!e.strict && acceptsSoft(e, policy)) {
				after[e.kind]++;
				added[e.kind] = (added[e.kind] ?? 0) + 1;
			}
			const safe = Object.keys(totals).filter(k => k !== "genuine" && k !== "signer-proxy")
				.every(k => after[k] / totals[k] <= .03);
			return { policy, after, added, safe };
		});
		const row = { speed, totals, before, roc };
		rows.push(row);
		console.log(JSON.stringify({ speed, totals, before, safe: roc.filter(x => x.safe).length }));
	}
	const globallySafe = policies.filter((_, index) => rows.every(r => r.roc[index].safe));
	return { model: "V118 frozen V115 replay plus reconstructed signer sensitivity; no real learner calibration", policies, globallySafe, rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [root, output, count = "256"] = process.argv.slice(2);
	const { corpus, ...metadata } = await loadCorpus(root, Number(count));
	writeFileSync(output, JSON.stringify({ metadata, ...(await benchmark(corpus)) }, null, 2));
}
