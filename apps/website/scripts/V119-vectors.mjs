import { fixture } from "./V119-fixtures.mjs";
import { evaluateTier } from "./V119-tier.mjs";
import { readFileSync } from "node:fs";
import { adaptD1Template, decodeTemplate } from "../lib/sign-practice/matcher.ts";
import { review } from "./V118-benchmark.mjs";
const vectors = ["clean", "gap", "coverage", "sparse-coverage", "no-hands", "one-hand", "wrong-partial", "reversed", "too-short", "wrong-handed"].map(name => {
	const { query, template } = fixture(name);
	return { name, query, template, result: evaluateTier(query, template) };
});
for (const name of ["ban-khoe-khong", "chao-co"]) {
	const packed = JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}.json`, import.meta.url), "utf8"));
	const template = await adaptD1Template(packed, review);
	for (const mode of ["clean", "gap", "face-occluded"]) {
		const query = decodeTemplate(template);
		if (mode === "gap") query.capture.maxHandGapMs = [500, 500];
		if (mode === "face-occluded") for (let t = 9; t <= 25; t++) query.mask.fill(0, t * 134 + 130, t * 134 + 132);
		vectors.push({ name: `${name}/${mode}`, query, template, result: evaluateTier(query, template) });
	}
}
process.stdout.write(JSON.stringify(vectors, (_k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v));
