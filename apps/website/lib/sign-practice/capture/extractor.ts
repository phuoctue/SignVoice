import { handFrame } from "../normalize.ts";
import type { Hand, LandmarkFrame, NormalizedClip } from "../types.ts";

interface Point {
	x: number;
	y: number;
	z: number;
	visibility?: number;
}
export interface HandResult {
	landmarks: Point[][];
	handedness: { categoryName: string }[][];
}
export interface PoseResult {
	landmarks: Point[][];
}
export interface ExtractedClip extends NormalizedClip {
	observedMask: Uint8Array;
}

/** D1 uses nearest visible anatomical pose wrists, then SDK handedness, with no pixel reflection. */
export function toLandmarkFrame(
	hands: HandResult,
	body: PoseResult,
	aspect: number,
	timestampMs: number,
): LandmarkFrame {
	const pose =
		body.landmarks[0]?.map((p) => [p.x, p.y, p.z, p.visibility ?? 0]) ??
		Array.from({ length: 33 }, () => [NaN, NaN, NaN, NaN]);
	const slots: LandmarkFrame["hands"] = [null, null];
	for (const [i, points] of hands.landmarks.entries()) {
		if (points.length !== 21) continue;
		const coords = points.map((p) => [p.x, p.y, p.z]);
		if (!coords.every((p) => p.every(Number.isFinite))) continue;
		let slot = hands.handedness[i]?.[0]?.categoryName === "Left" ? 0 : 1;
		if (
			pose[15]?.[3] > 0.4 &&
			pose[16]?.[3] > 0.4 &&
			[pose[15], pose[16]].every((p) => p.slice(0, 2).every(Number.isFinite))
		) {
			const distance = (p: number[]) =>
				Math.hypot((p[0] - coords[0][0]) * aspect, p[1] - coords[0][1]);
			slot = distance(pose[15]) <= distance(pose[16]) ? 0 : 1;
		}
		if (!slots[slot]) slots[slot] = coords;
	}
	return { timestampMs, hands: slots, pose };
}

function fillGaps(values: number[][], valid: boolean[]) {
	let previous = -1;
	for (let i = 0; i < valid.length; i++)
		if (valid[i]) {
			if (previous >= 0 && i - previous <= 3)
				for (let j = previous + 1; j < i; j++) {
					values[j] = values[previous].map(
						(v, d) =>
							v + ((values[i][d] - v) * (j - previous)) / (i - previous),
					);
				}
			previous = i;
		}
}

/** Port of scripts/extract-sign-templates.py normalize: index-grid resampling and short gaps. */
export function extractClip(
	source: LandmarkFrame[],
	aspect: number,
	dominantHand: Hand,
	count = 32,
): ExtractedClip {
	if (
		source.length < 2 ||
		source.length > 160 ||
		!Number.isFinite(aspect) ||
		aspect <= 0 ||
		!Number.isInteger(count) ||
		count < 2 ||
		count > 128
	)
		throw new Error("INVALID_LANDMARK_SHAPE");
	for (let i = 0; i < source.length; i++) {
		const f = source[i];
		if (
			!Number.isFinite(f.timestampMs) ||
			(i && f.timestampMs <= source[i - 1].timestampMs)
		)
			throw new Error("INVALID_LANDMARK_TIMING");
		if (
			f.hands.length !== 2 ||
			f.pose.length !== 33 ||
			f.pose.some((p) => p.length !== 4) ||
			f.hands.some(
				(h) =>
					h &&
					(h.length !== 21 ||
						h.some((p) => p.length !== 3 || !p.every(Number.isFinite))),
			)
		)
			throw new Error("INVALID_LANDMARK_SHAPE");
	}
	const n = source.length;
	const hands = [0, 1].map((s) =>
		source.map(
			(f) =>
				f.hands[s]?.flatMap((p) => [p[0] * aspect, p[1], p[2] * aspect]) ??
				Array<number>(63).fill(NaN),
		),
	);
	const observedHands = hands.map((hand) =>
		hand.map((h) => h.every(Number.isFinite)),
	);
	const anchors = source.map((f) => [
		((f.pose[11][0] + f.pose[12][0]) * aspect) / 2,
		(f.pose[11][1] + f.pose[12][1]) / 2,
	]);
	const widths = source.map((f) => [
		Math.hypot(
			(f.pose[11][0] - f.pose[12][0]) * aspect,
			f.pose[11][1] - f.pose[12][1],
		),
	]);
	const goodPose = source.map(
		(f, i) =>
			anchors[i].every(Number.isFinite) &&
			widths[i][0] > 0.08 &&
			f.pose[11][3] > 0.4 &&
			f.pose[12][3] > 0.4,
	);
	const fallback = handFrame(source, aspect);
	const shoulders = widths.flatMap(([width], i) => goodPose[i] ? [width] : []).sort((a, b) => a - b);
	// Hold a shoulder frame across short detector gaps without counting it as observed.
	let shoulderAnchored = true;
	for (let i = 0; i < n;) {
		if (goodPose[i]) { i++; continue; }
		const start = i;
		while (i < n && !goodPose[i]) i++;
		const held = start > 0 ? start - 1 : i;
		const bridge = i - start <= 3 && held < n;
		shoulderAnchored &&= bridge;
		for (let j = start; j < i; j++) {
			anchors[j] = bridge ? anchors[held] : fallback.anchor;
			widths[j] = bridge ? widths[held] : [fallback.width];
		}
	}
	for (let s = 0; s < 2; s++) fillGaps(hands[s], observedHands[s]);
	const valid = hands.map((hand) => hand.map((h) => h.every(Number.isFinite)));
	const active = source.flatMap((_, i) =>
		valid[0][i] || valid[1][i] ? [i] : [],
	);
	if (active.length < 2) throw new Error("NO_USABLE_HANDS");
	const values = source.map(() => Array<number>(134).fill(NaN));
	const observed = source.map(() => new Uint8Array(134));
	for (let i = 0; i < n; i++) {
		for (let s = 0; s < 2; s++) {
			const h = hands[s][i];
			const palm = Math.max(
				Math.hypot(h[27] - h[0], h[28] - h[1], h[29] - h[2]),
				0.015,
			);
			for (let d = 0; d < 63; d++) {
				values[i][s * 63 + d] = ((h[d] - h[d % 3]) / palm) * 0.15;
				observed[i][s * 63 + d] = Number(observedHands[s][i]);
			}
			for (let d = 0; d < 2; d++) {
				values[i][126 + s * 2 + d] =
					((h[d] - anchors[i][d]) / widths[i][0]) * 0.65;
				observed[i][126 + s * 2 + d] = Number(
					observedHands[s][i],
				);
			}
			values[i][132 + s] = valid[s][i] ? 0.4 : 0;
			observed[i][132 + s] = 1;
		}
		const nose = source[i].pose[0];
		if (nose[3] > 0.4)
			for (let d = 0; d < 2; d++) {
				values[i][130 + d] =
					((nose[d] * (d === 0 ? aspect : 1) - anchors[i][d]) / widths[i][0]) *
					0.2;
				observed[i][130 + d] = Number(goodPose[i]);
			}
	}
	const first = active[0],
		last = active[active.length - 1];
	const features = new Float64Array(count * 134).fill(NaN),
		mask = new Uint8Array(count * 134),
		observedMask = new Uint8Array(count * 134),
		timestampsMs = new Float64Array(count);
	for (let t = 0; t < count; t++) {
		const index = first + (t * (last - first)) / (count - 1),
			lo = Math.floor(index),
			hi = Math.ceil(index),
			fraction = index - lo;
		timestampsMs[t] =
			Math.round(
				(source[lo].timestampMs +
					(source[hi].timestampMs - source[lo].timestampMs) * fraction) *
					1000,
			) / 1000;
		for (let d = 0; d < 134; d++) {
			const target = t * 134 + d;
			if (Number.isFinite(values[lo][d]) && Number.isFinite(values[hi][d])) {
				features[target] = Math.fround(
					values[lo][d] * (1 - fraction) + values[hi][d] * fraction,
				);
				mask[target] = 1;
				observedMask[target] = observed[lo][d] & observed[hi][d];
			}
		}
	}
	const durationMs = source[last].timestampMs - source[first].timestampMs;
	const fps = ((last - first) * 1000) / durationMs;
	const maxHandGapMs: [number, number] = [0, 0];
	for (let s = 0; s < 2; s++) {
		let previous = source[first].timestampMs;
		for (let i = first; i <= last; i++)
			if (observedHands[s][i]) {
				maxHandGapMs[s] = Math.max(
					maxHandGapMs[s],
					source[i].timestampMs - previous,
				);
				previous = source[i].timestampMs;
			}
		maxHandGapMs[s] = Math.max(
			maxHandGapMs[s],
			source[last].timestampMs - previous,
		);
	}
	return {
		frames: count,
		shoulderAnchored,
		wristPalm: .13 * fallback.width / (shoulders[shoulders.length >> 1] ?? fallback.width),
		dimensions: 134,
		fps,
		features,
		mask,
		observedMask,
		timestampsMs,
		mirrored: false,
		dominantHand,
		dominantHandAdapted: false,
		capture: {
			invalid: false,
			sourceFrames: last - first + 1,
			durationMs,
			fps,
			poseCoverage:
				goodPose.slice(first, last + 1).filter(Boolean).length /
				(last - first + 1),
			maxHandGapMs,
		},
	};
}
