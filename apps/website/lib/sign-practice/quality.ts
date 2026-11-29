import type {
	MatchQuality,
	NormalizedClip,
	QualityPolicy,
	SignTemplate,
} from "./types.ts";

/** Pilot defaults only; every limit may be overridden by the caller's versioned policy. */
export const DEFAULT_QUALITY_POLICY: Readonly<QualityPolicy> = Object.freeze({
	minCoverage: 0.8,
	minPoseCoverage: 0.8,
	minFps: 8,
	minDurationMs: 500,
	minSourceFrames: 6,
	maxGapMs: 250,
	minMotion: 0.001,
	minMotionRatio: 0.2,
	minDirectionCosine: -0.2,
	minPhaseCoverage: 0.6,
});
const FROZEN_EPSILON = 1e-10;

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
): { quality: MatchQuality; reasons: string[] } {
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
		query.capture.sourceFrames < policy.minSourceFrames ||
		query.capture.durationMs < policy.minDurationMs
	)
		reasons.push("TOO_SHORT");
	if (query.capture.fps < policy.minFps) reasons.push("LOW_FPS");
	if (query.capture.poseCoverage < policy.minPoseCoverage)
		reasons.push("POSE_COVERAGE");
	let coverage = 1,
		requiredHands = 0;
	for (let hand = 0; hand < 2; hand++) {
		let required = 0,
			present = 0,
			requiredFeatures = 0,
			presentFeatures = 0,
			gapStart: number | undefined;
		for (let t = 0; t < reference.frames; t++) {
			const i = t * reference.dimensions,
				wrist = i + 126 + hand * 2;
			const needed =
				reference.mask[wrist] === 1 &&
				reference.mask[i + hand * 63 + 27] === 1 &&
				reference.features[i + 132 + hand] > 0.2;
			if (needed) {
				required++;
				for (let d = hand * 63; d < (hand + 1) * 63; d++)
					if (reference.mask[i + d]) {
						requiredFeatures++;
						if (query.mask[i + d]) presentFeatures++;
					}
				if (query.mask[wrist] && query.mask[i + hand * 63 + 27]) {
					present++;
					gapStart = undefined;
				} else {
					gapStart ??= query.timestampsMs[Math.max(0, t - 1)];
					if (query.timestampsMs[t] - gapStart > policy.maxGapMs)
						reasons.push("HAND_GAP");
				}
			} else gapStart = undefined;
		}
		if (required) {
			requiredHands++;
			coverage = Math.min(
				coverage,
				present / required,
				requiredFeatures ? presentFeatures / requiredFeatures : 0,
			);
			if (
				required === reference.frames &&
				query.capture.maxHandGapMs[hand] > policy.maxGapMs
			)
				reasons.push("HAND_GAP");
		}
	}
	if (!requiredHands) reasons.push("TEMPLATE_MISSING_HANDS");
	if (coverage < policy.minCoverage) reasons.push("HAND_COVERAGE");
	let faceRequired = 0,
		facePresent = 0;
	for (let t = 0; t < reference.frames; t++)
		for (const d of [130, 131]) {
			const i = t * reference.dimensions + d;
			if (reference.mask[i]) {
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
	const unique = [...new Set(reasons)];
	return {
		quality: {
			usable: unique.length === 0,
			coverage,
			poseCoverage: query.capture.poseCoverage,
			fps: query.capture.fps,
			durationMs: query.capture.durationMs,
			motion,
			referenceMotion,
		},
		reasons: unique,
	};
}
