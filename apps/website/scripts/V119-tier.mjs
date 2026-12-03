// Experimental only: no production caller; enable only after every ROC class meets the cap.
import { decodeTemplate, matchSign } from "../lib/sign-practice/matcher.ts";

export const candidatePolicy = { high: .9, observed: .95, coverage: .5, gap: 2 };
const similarity = (d) => Math.exp(-(d + 3 * Math.max(0, d - .06)) / .2);

// Same band/run constraint as production, but each cell uses only observed hand coordinates.
export function observedDistance(q, r) {
	const n = q.frames, states = 5;
	let previous = new Float64Array((n + 1) * states).fill(Infinity);
	previous[0] = 0;
	let observedFrames = 0;
	for (let i = 0; i < n; i++) {
		if (q.mask.subarray(i * 134, i * 134 + 130).some(Boolean)) observedFrames++;
		const current = new Float64Array(previous.length).fill(Infinity);
		const minimum = (row, col, from = 0, to = 5) => {
			let v = Infinity;
			for (let s = from; s < to; s++) v = Math.min(v, row[col * states + s]);
			return v;
		};
		for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) {
			let sum = 0, count = 0;
			for (let d = 0; d < 130; d++) {
				const a = i * 134 + d, b = j * 134 + d;
				if (!q.mask[a] || !r.mask[b]) continue;
				const delta = Math.min(2, Math.abs(q.features[a] - r.features[b]));
				sum += delta * delta;
				count++;
			}
			const cost = count ? Math.sqrt(sum / count) : 0, c = (j + 1) * states;
			current[c] = cost + minimum(previous, j);
			current[c + 1] = cost + Math.min(previous[c], minimum(previous, j + 1, 3));
			current[c + 3] = cost + Math.min(current[j * states], minimum(current, j, 1, 3));
			current[c + 2] = cost + previous[c + 1];
			current[c + 4] = cost + current[j * states + 3];
		}
		previous = current;
	}
	return observedFrames ? Math.min(...previous.subarray(n * states)) / observedFrames : Infinity;
}

export function tierEvidence(query, template, strict = matchSign(query, template)) {
	const reference = decodeTemplate(template);
	let coverage = 1, gap = 0;
	for (let h = 0; h < 2; h++) {
		let required = 0, present = 0, refGap = 0, prev = reference.timestampsMs[0];
		for (let t = 0; t < reference.frames; t++) {
			const i = t * 134;
			if (reference.mask[i + 126 + h * 2] && reference.mask[i + h * 63 + 27] && reference.features[i + 132 + h] > .2) {
				required++;
				refGap = Math.max(refGap, reference.timestampsMs[t] - prev);
				prev = reference.timestampsMs[t];
			}
			if (query.mask[i + 126 + h * 2] && query.mask[i + h * 63 + 27]) present++;
		}
		if (!required) continue;
		coverage = Math.min(coverage, present / required);
		// Every required anatomical coordinate must have evidence, even if masks drift in time.
		for (const d of [...Array.from({ length: 63 }, (_, k) => h * 63 + k), 126 + h * 2, 127 + h * 2]) {
			let need = 0, have = 0;
			for (let t = 0; t < reference.frames; t++) {
				need += reference.mask[t * 134 + d];
				have += query.mask[t * 134 + d];
			}
			if (need) coverage = Math.min(coverage, have / need);
		}
		refGap = Math.max(refGap, reference.timestampsMs[reference.frames - 1] - prev);
		const limit = Math.max(250, 2000 / query.capture.fps, refGap * query.capture.durationMs / reference.capture.durationMs + 1000 / query.capture.fps);
		gap = Math.max(gap, query.capture.maxHandGapMs[h] / limit);
	}
	const eligible = strict.reasons.length > 0 && strict.reasons.every((s) => s === "HAND_COVERAGE" || s === "HAND_GAP");
	return { score: strict.score, strict: strict.passed(.5), eligible, coverage, gap,
		observed: eligible ? similarity(observedDistance(query, reference)) : 0 };
}

export function acceptsSoft(e, p) {
	return e.eligible && e.score >= p.high && e.observed >= p.observed && e.coverage >= p.coverage && e.gap <= p.gap;
}

export function evaluateTier(query, template, policy = candidatePolicy) {
	const e = tierEvidence(query, template), soft = acceptsSoft(e, policy);
	return { ...e, passed: e.strict || soft, soft,
		tips: soft ? ["Cố gắng giữ tay trong khung để chấm chính xác hơn"] : [] };
}
