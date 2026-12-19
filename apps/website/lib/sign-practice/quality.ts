import type {
	MatchQuality,
	NormalizedClip,
	QualityPolicy,
	SignTemplate,
} from "./types.ts";

/** Pilot defaults only; every limit may be overridden by the caller's versioned policy. */
export const DEFAULT_QUALITY_POLICY: Readonly<QualityPolicy> = Object.freeze({
	minCoverage: 0.5,
	minPoseCoverage: 0,
	minFps: 4,
	minDurationMs: 250,
	minSourceFrames: 4,
	maxGapMs: 250,
	minMotion: 0.001,
	minMotionRatio: 0.2,
	minDirectionCosine: -0.2,
	minPhaseCoverage: 0.6,
});
const FROZEN_EPSILON = 1e-10;

/** D1 wrist and nose coordinates use different weights; compare in shoulder-width units. */
export function referenceHandNearFace(reference: NormalizedClip, t: number): boolean {
	const i = t * reference.dimensions;
	if (!reference.mask[i + 130] || !reference.mask[i + 131]) return false;
	for (const wrist of [126, 128]) {
		if (reference.mask[i + wrist] && reference.mask[i + wrist + 1] &&
			Math.hypot(reference.features[i + wrist] / .65 - reference.features[i + 130] / .2,
				reference.features[i + wrist + 1] / .65 - reference.features[i + 131] / .2) <= .75) return true;
	}
	return false;
}

export function motionEnergy(clip: NormalizedClip): number {
	let sum = 0,
		count = 0;
	// Total variation is independent of the chosen resampling frame count.
	for (let d = 0; d < 130; d++) {
		let variation = 0,
			observed = false;
		for (let t = 1; t < clip.frames; t++) {
			const i = t * clip.dimensions + d,
				j = i - clip.dimensions;
			if (clip.mask[i] && clip.mask[j]) {
				variation += Math.abs(clip.features[i] - clip.features[j]);
				observed = true;
			}
		}
		if (observed) {
			sum += variation ** 2;
			count++;
		}
	}
	return count ? Math.sqrt(sum / count) : 0;
}

export function assessQuality(
	query: NormalizedClip,
	reference: NormalizedClip,
	template: SignTemplate,
	overrides: Partial<QualityPolicy> = {},
	coherentGapMs?: number,
	coherentPhase = false,
): { quality: MatchQuality; reasons: string[]; gapCredit: number } {
	const policy = { ...DEFAULT_QUALITY_POLICY, ...overrides },
		reasons: string[] = [];
	if (
		Object.values(policy).some((x) => !Number.isFinite(x)) ||
		policy.minCoverage < 0 ||
		policy.minCoverage > 1 ||
		policy.minPoseCoverage < 0 ||
		policy.minPoseCoverage > 1 ||
		policy.minFps <= 0 ||
		policy.minDurationMs < 0 ||
		policy.minSourceFrames < 2 ||
		policy.maxGapMs <= 0 ||
		policy.minMotion < 0 ||
		policy.minMotionRatio < 0 ||
		policy.minPhaseCoverage < 0 ||
		policy.minPhaseCoverage > 1 ||
		policy.minDirectionCosine < -1 ||
		policy.minDirectionCosine > 1
	)
		reasons.push("INVALID_POLICY");
	if (query.capture.invalid) reasons.push("INVALID_INPUT");
	if (!template.quality.usable) reasons.push("TEMPLATE_UNUSABLE");
	if (query.dominantHandAdapted && !template.allowMirror)
		reasons.push("DOMINANT_HAND_NOT_ALLOWED");
	if (
		query.mirrored !== template.mirrored ||
		query.dominantHand !== template.dominantHand
	)
		reasons.push("REFERENCE_FRAME_MISMATCH");
	if (
		query.capture.durationMs < policy.minDurationMs
	)
		reasons.push("TOO_SHORT");
	// Slow capture lowers confidence without hiding numeric feedback.
	const fpsFloor =
		policy.minFps;
	if (query.capture.fps < fpsFloor) reasons.push("LOW_FPS");
	if (query.capture.poseCoverage < policy.minPoseCoverage)
		reasons.push("POSE_COVERAGE");
	let alignedCoverage = 1, anatomyCoverage = 1, gapCredit = 1;
	let coverage = 1,
		requiredHands = 0;
	let missingAnatomy = false, incompleteAnatomy = false;
	for (let hand = 0; hand < 2; hand++) {
		let required = 0,
			present = 0, alignedPresent = 0;
		const requiredFeatures = new Uint32Array(63),
			presentFeatures = new Uint32Array(63);
		let previousReference = reference.timestampsMs[0],
			referenceGap = 0;
		for (let t = 0; t < reference.frames; t++) {
			const i = t * reference.dimensions;
			const needed =
				reference.mask[i + hand * 63 + 27] === 1 &&
				reference.features[i + 132 + hand] > 0.2;
			const observed =
				query.mask[i + hand * 63 + 27] === 1;
			if (needed) {
				required++;
				referenceGap = Math.max(
					referenceGap,
					reference.timestampsMs[t] - previousReference,
				);
				previousReference = reference.timestampsMs[t];
			}
			if (observed) present++;
			if (needed && observed) alignedPresent++;
			for (let d = hand * 63; d < (hand + 1) * 63; d++) {
				if (needed && reference.mask[i + d]) {
					requiredFeatures[d - hand * 63]++;
					if (observed && query.mask[i + d]) presentFeatures[d - hand * 63]++;
				}
			}
		}
		if (required) {
			requiredHands++;
			alignedCoverage = Math.min(alignedCoverage, alignedPresent / required);
			// Independent detector misses need not land on identical resampling indices; DTW still penalizes them.
			coverage = Math.min(coverage, present / required);
			for (let d = 0; d < 63; d++) {
				if (!requiredFeatures[d]) continue;
				if (presentFeatures[d] < .8 * Math.min(requiredFeatures[d], alignedPresent)) incompleteAnatomy = true;
				// Whole-hand gaps stay soft; an observed palm cannot hide absent anatomy.
				if (present > 0 && !presentFeatures[d]) {
					let t = 0;
					while (t < query.frames && !query.mask[t * query.dimensions + hand * 63 + d]) t++;
					if (t === query.frames) missingAnatomy = true;
				}
				// Sparse independent detections tolerate timing drift, never permanently missing anatomy.
				const featureFloor = Math.max(
					0.5,
					0.8 * requiredFeatures[d] / reference.frames,
				);
				if (presentFeatures[d] / requiredFeatures[d] < featureFloor)
					reasons.push("HAND_COVERAGE");
			}
			if (alignedPresent > 0) {
				const expected = requiredFeatures.reduce((sum, n) => sum + Math.min(n, alignedPresent), 0);
				anatomyCoverage = Math.min(anatomyCoverage, presentFeatures.reduce((sum, n) => sum + n, 0) / Math.max(1, expected));
			}
			referenceGap = Math.max(
				referenceGap,
				reference.timestampsMs[reference.frames - 1] - previousReference,
			);
			const referenceDuration =
				reference.timestampsMs[reference.frames - 1] -
				reference.timestampsMs[0];
			const timeRatio = query.capture.durationMs / referenceDuration;
			const gapLimit =
				overrides.maxGapMs ??
				coherentGapMs ??
				Math.max(
					policy.maxGapMs,
					2000 / query.capture.fps,
					referenceGap * timeRatio + 1000 / query.capture.fps,
				);
			const gap = query.capture.maxHandGapMs[hand];
			if (gap > gapLimit) {
				reasons.push("HAND_GAP");
				gapCredit = overrides.maxGapMs === undefined ? Math.min(gapCredit, gapLimit / gap) : 0;
			}
		}
	}
	if (!requiredHands) reasons.push("TEMPLATE_MISSING_HANDS");
	if (coverage < policy.minCoverage) reasons.push("HAND_COVERAGE");
	let faceRequired = 0,
		facePresent = 0;
	for (let t = 0; t < reference.frames; t++)
		for (const d of [130, 131]) {
			const i = t * reference.dimensions + d;
			if (reference.mask[i] && !referenceHandNearFace(reference, t)) {
				faceRequired++;
				if (query.mask[i]) facePresent++;
			}
		}
	if (faceRequired && facePresent / faceRequired < policy.minPoseCoverage)
		reasons.push("FACE_COVERAGE");
	const motion = motionEnergy(query),
		referenceMotion = motionEnergy(reference);
	if (motion <= FROZEN_EPSILON) reasons.push("FROZEN_INPUT");
	if (template.motion === "dynamic") {
		if (referenceMotion < policy.minMotion) reasons.push("TEMPLATE_MOTION");
		if (
			motion <
			Math.max(policy.minMotion, referenceMotion * policy.minMotionRatio)
		)
			reasons.push("INSUFFICIENT_MOTION");
		// A directional phase cannot be recovered by stretching a reversed trajectory in DTW.
		let dot = 0,
			qnorm = 0,
			rnorm = 0;
		for (let d = 0; d < 130; d++) {
			const end = (query.frames - 1) * query.dimensions + d;
			if (
				query.mask[d] &&
				query.mask[end] &&
				reference.mask[d] &&
				reference.mask[end]
			) {
				const q = query.features[end] - query.features[d],
					r = reference.features[end] - reference.features[d];
				dot += q * r;
				qnorm += q * q;
				rnorm += r * r;
			}
		}
		if (
			rnorm > policy.minMotion ** 2 &&
			qnorm > 0 &&
			dot / Math.sqrt(qnorm * rnorm) < policy.minDirectionCosine
		)
			reasons.push("REVERSED_PHASE");
		if (rnorm > policy.minMotion ** 2 && dot / rnorm < policy.minPhaseCoverage)
			reasons.push("MISSING_PHASE");
	}
	// V139: gaps and partial phases lower confidence; geometry still determines the score.
	const visible = [0, 1].map(hand => {
		let count = 0;
		for (let t = 0; t < query.frames; t++)
			if (query.mask[t * query.dimensions + hand * 63 + 27]) count++;
		let required = 0;
		for (let t = 0; t < reference.frames; t++)
			if (reference.mask[t * reference.dimensions + hand * 63 + 27]) required++;
		return required ? Math.min(1, count / required) : 0;
	});
	const strictCoverage = coverage;
	coverage = Math.max(...visible);
	const hard = new Set(["INVALID_POLICY", "INVALID_INPUT", "TEMPLATE_UNUSABLE", "DOMINANT_HAND_NOT_ALLOWED", "REFERENCE_FRAME_MISMATCH", "TOO_SHORT", "TEMPLATE_MISSING_HANDS", "FROZEN_INPUT"]);
	const unique = [...new Set(reasons)].filter(reason => hard.has(reason));
	const penalties = [...new Set(reasons.filter(reason => !hard.has(reason) && !(coherentPhase && ["MISSING_PHASE", "REVERSED_PHASE"].includes(reason)) &&
			(reason !== "HAND_COVERAGE" || strictCoverage < policy.minCoverage || missingAnatomy || incompleteAnatomy || alignedCoverage < policy.minCoverage)))];
	let penaltyFactor = anatomyCoverage ** 2;
	if (anatomyCoverage < 1) penalties.push("ANATOMY");
	if (penalties.includes("HAND_COVERAGE")) penaltyFactor *= .65 + .35 * Math.min(1, strictCoverage);
	if (penalties.includes("HAND_GAP")) penaltyFactor *= overrides.maxGapMs === undefined ? Math.max(.9, gapCredit) : Math.min(1, overrides.maxGapMs / Math.max(...query.capture.maxHandGapMs));
	if (penalties.includes("LOW_FPS")) penaltyFactor *= Math.min(1, query.capture.fps / fpsFloor) ** 2;
	if (penalties.includes("MISSING_PHASE") || penalties.includes("REVERSED_PHASE")) penaltyFactor *= .85;
	if (query.capture.sourceFrames < 6) {
		penalties.push("SOURCE_FRAMES");
		penaltyFactor *= .8 + .2 * query.capture.sourceFrames / 6;
	}
	return {
		quality: {
			usable: unique.length === 0,
			scoreCap: unique.length ? 0 : 1,
			penaltyFactor, penalties,
			coverage,
			poseCoverage: query.capture.poseCoverage,
			fps: query.capture.fps,
			durationMs: query.capture.durationMs,
			motion,
			referenceMotion,
		},
		reasons: unique,
		gapCredit,
	};
}
