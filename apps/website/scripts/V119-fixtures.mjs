import { decodeTemplate } from "../lib/sign-practice/matcher.ts";
export function fixture(mode = "gap") {
	const template = {
		version: 1, featureSchema: "signvoice-hands-pose-134-v1", frames: 32,
		dimensions: 134, fps: 24, scale: .001,
		features: Int16Array.from({ length: 32 * 134 }, (_, i) => i % 134 >= 132 ? 400 : Math.floor(i / 134) * 5),
		mask: new Uint8Array(32 * 134).fill(1),
		timestampsMs: Array.from({ length: 32 }, (_, t) => t * 100),
		mirrored: false, dominantHand: "right", allowMirror: false,
		motion: "dynamic", quality: { usable: true },
	};
	const query = decodeTemplate(template);
	if (mode === "sparse-coverage") for (let t = 0; t < 32; t++) {
		template.mask[t * 134 + 4] = +(t >= 10 && t < 14);
		query.mask[t * 134 + 4] = +(t < 2);
	}
	query.capture.maxHandGapMs = [400, 0];
	if (mode === "clean") query.capture.maxHandGapMs = [0, 0];
	for (let t = 0; t < 32; t++) {
		const i = t * 134;
		if (mode === "no-hands") query.mask.fill(0, i, i + 130);
		if (mode === "one-hand") { query.mask.fill(0, i, i + 63); query.mask.fill(0, i + 126, i + 128); }
		if (mode === "wrong-partial") for (let d = 63; d < 126; d++) query.features[i + d] += .8;
		if (mode === "reversed") for (let d = 0; d < 130; d++) query.features[i + d] = (31 - t) * .005;
		if (mode === "coverage" && t >= 10 && t < 12) query.mask.fill(0, i, i + 130);
	}
	if (mode === "too-short") query.capture.sourceFrames = 3;
	if (mode === "wrong-handed") query.dominantHand = "left";
	return { query, template };
}
