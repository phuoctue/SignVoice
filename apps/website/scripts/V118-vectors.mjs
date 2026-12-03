import { readFileSync } from "node:fs";
import {
	adaptD1Template,
	decodeTemplate,
	matchSign,
} from "../lib/sign-practice/matcher.ts";

const vectors = [];
for (const name of ["chao-co", "ban-khoe-khong"]) {
	const packed = JSON.parse(
		readFileSync(
			new URL(
				`../lib/sign-practice/__fixtures__/${name}.json`,
				import.meta.url,
			),
			"utf8",
		),
	);
	const template = await adaptD1Template(packed, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: false,
		policyAllowed: true,
	});
	for (const mode of [
		"clean",
		"face-occluded",
		"no-hands",
		"wrong-shape",
		"missing-finger",
	]) {
		const query = decodeTemplate(template);
		for (let t = 0; t < query.frames; t++) {
			if (mode === "face-occluded" && t >= 9 && t <= 25)
				query.mask.fill(0, t * 134 + 130, t * 134 + 132);
			if (mode === "no-hands") query.mask.fill(0, t * 134, t * 134 + 130);
			if (mode === "missing-finger") query.mask[t * 134 + 4] = 0;
			if (mode === "wrong-shape")
				for (let d = 0; d < 126; d++) query.features[t * 134 + d] += 1;
		}
		const r = matchSign(query, template);
		vectors.push({
			name: `${name}/${mode}`,
			query,
			template,
			result: { score: r.score, reasons: r.reasons, passed: r.passed(0.5) },
		});
	}
}
process.stdout.write(
	JSON.stringify(vectors, (_k, v) =>
		ArrayBuffer.isView(v) ? Array.from(v) : v,
	),
);
