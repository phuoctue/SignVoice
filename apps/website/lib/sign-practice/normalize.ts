import type {
	LandmarkClip,
	NormalizedClip,
	NormalizeOptions,
} from "./types.ts";
import {
	DEFAULT_RESAMPLE_FRAMES,
	FEATURE_DIMENSIONS,
	MAX_FRAMES,
} from "./types.ts";

/** Clip-wide fallback preserves trajectory when the seated user's shoulders are out of frame. */
export function handFrame(frames: LandmarkClip["frames"], aspect: number) {
 const wrists = frames.flatMap(f => f.hands.flatMap(h => h?.length === 21 && h.every(p => p.slice(0, 3).every(Number.isFinite)) ? [[h[0][0] * aspect, h[0][1]]] : []));
 const palms = frames.flatMap(f => f.hands.flatMap(h => h?.length === 21 ? [Math.hypot((h[9][0]-h[0][0])*aspect,h[9][1]-h[0][1],(h[9][2]-h[0][2])*aspect)] : [])).filter(v => Number.isFinite(v) && v > 0).sort((a,b)=>a-b);
 return {anchor: [0,1].map(d => wrists.reduce((sum,p)=>sum+p[d],0)/Math.max(1,wrists.length)), width: Math.max(.001, (palms[Math.floor(palms.length/2)] ?? .07)*5)};
}

const MIN_SHOULDER_WIDTH = 0.08;
const MIN_PALM_SIZE = 0.015;
const MIN_VISIBILITY = 0.4;

export function normalizeClip(
	clip: LandmarkClip,
	options: NormalizeOptions = {},
): NormalizedClip {
	const count = options.frames ?? DEFAULT_RESAMPLE_FRAMES;
	if (
		!Number.isInteger(count) ||
		count < 2 ||
		count > MAX_FRAMES ||
		clip.frames.length < 2 ||
		clip.frames.length > 1000
	)
		throw new Error("Invalid frame count");
	const swap =
		options.targetDominantHand !== undefined &&
		options.targetDominantHand !== clip.dominantHand;
	if (swap && (!options.adaptDominantHand || !options.allowMirror))
		throw new Error("Dominant-hand adaptation requires explicit permission");
	const reflect = (clip.mirrored && !!options.correctMirror) !== swap;
	const size = clip.frames.length,
		dims = FEATURE_DIMENSIONS;
	const values = new Float64Array(size * dims).fill(NaN),
		mask = new Uint8Array(size * dims);
	const fallback = handFrame(clip.frames, clip.aspect);
	const shoulders: number[] = [];
	const handValid: boolean[][] = [],
		poseValid: boolean[] = [];
	let invalid =
		!Number.isFinite(clip.aspect) ||
		clip.aspect <= 0 ||
		!Number.isFinite(clip.fps) ||
		clip.fps <= 0 ||
		!["left", "right"].includes(clip.dominantHand) ||
		typeof clip.mirrored !== "boolean";
	const point = (p: number[] | undefined) =>
		p && p.length >= 3 && p.slice(0, 3).every(Number.isFinite);
	const xy = (p: number[]) => [(reflect ? 1 - p[0] : p[0]) * clip.aspect, p[1]];
	for (let t = 0; t < size; t++) {
		const frame = clip.frames[t],
			offset = t * dims;
		if (
			!Number.isFinite(frame.timestampMs) ||
			(t > 0 && frame.timestampMs <= clip.frames[t - 1].timestampMs)
		)
			invalid = true;
		if (frame.hands.length !== 2 || frame.pose.length !== 33) invalid = true;
		for (const p of frame.pose)
			if (p.slice(0, 3).some(v => !Number.isFinite(v)) && p[3] > MIN_VISIBILITY) invalid = true;
		const a = frame.pose[11],
			b = frame.pose[12],
			nose = frame.pose[0];
		const ax = a && xy(a),
			bx = b && xy(b);
		const width = ax && bx ? Math.hypot(ax[0] - bx[0], ax[1] - bx[1]) : NaN;
		const goodPose = !!(
			point(a) &&
			point(b) &&
			a[3] > MIN_VISIBILITY &&
			b[3] > MIN_VISIBILITY &&
			width > MIN_SHOULDER_WIDTH
		);
		poseValid.push(goodPose);
		if (goodPose) shoulders.push(width);
		const anchor =
			goodPose && ax && bx ? [(ax[0] + bx[0]) / 2, (ax[1] + bx[1]) / 2] : [reflect ? clip.aspect - fallback.anchor[0] : fallback.anchor[0], fallback.anchor[1]];
		const put = (d: number, v: number) => {
			values[offset + d] = v;
			mask[offset + d] = Number.isFinite(v) ? 1 : 0;
		};
		handValid.push([]);
		for (let s = 0; s < 2; s++) {
			const hand = frame.hands[swap ? 1 - s : s];
			if (hand && (hand.length !== 21 || !hand.every((p) => point(p))))
				invalid = true;
			const goodHand =
				!!hand && hand.length === 21 && hand.every((p) => point(p));
			handValid[t][s] = goodHand;
			put(132 + s, goodHand ? 0.4 : 0);
			if (!goodHand || !hand) continue;
			const wrist = xy(hand[0]);
			const local = hand.map((p) => {
				const q = xy(p);
				return [
					q[0] - wrist[0],
					q[1] - wrist[1],
					(p[2] - hand[0][2]) * clip.aspect,
				];
			});
			const palm = Math.max(Math.hypot(...local[9]), MIN_PALM_SIZE);
			for (let j = 0; j < 21; j++)
				for (let d = 0; d < 3; d++)
					put(s * 63 + j * 3 + d, (local[j][d] / palm) * 0.15);
			for (let d = 0; d < 2; d++)
					put(126 + s * 2 + d, ((wrist[d] - anchor[d]) / (goodPose ? width : fallback.width)) * 0.65);
		}
		if (goodPose && point(nose) && nose[3] > MIN_VISIBILITY) {
			const n = xy(nose);
			for (let d = 0; d < 2; d++)
				put(130 + d, ((n[d] - anchor[d]) / width) * 0.2);
		}
	}
	const features = new Float64Array(count * dims).fill(NaN),
		sampledMask = new Uint8Array(count * dims);
	const timestampsMs = new Float64Array(count);
	const first = clip.frames[0].timestampMs,
		durationMs = clip.frames[size - 1].timestampMs - first;
	for (let t = 0; t < count; t++) {
        // D1 templates use an index grid; time-grid interpolation erased observations at sparse detector gaps.
        const index = t * (size - 1) / (count - 1);
        const left = Math.min(size - 2, Math.floor(index)), fraction = index - left;
        timestampsMs[t] = clip.frames[left].timestampMs + fraction * (clip.frames[left+1].timestampMs - clip.frames[left].timestampMs);
		for (let d = 0; d < dims; d++) {
			const a = left * dims + d,
				b = a + dims,
				target = t * dims + d;
			if (fraction === 0 && mask[a]) {
				features[target] = values[a];
				sampledMask[target] = 1;
			} else if (fraction === 1 && mask[b]) {
				features[target] = values[b];
				sampledMask[target] = 1;
			} else if (mask[a] && mask[b]) {
				features[target] = values[a] + (values[b] - values[a]) * fraction;
				sampledMask[target] = 1;
			}
		}
	}
	const maxHandGapMs: [number, number] = [0, 0];
	for (let s = 0; s < 2; s++) {
		let previous = first;
		for (let t = 0; t < size; t++)
			if (handValid[t][s]) {
				maxHandGapMs[s] = Math.max(
					maxHandGapMs[s],
					clip.frames[t].timestampMs - previous,
				);
				previous = clip.frames[t].timestampMs;
			}
		maxHandGapMs[s] = Math.max(maxHandGapMs[s], first + durationMs - previous);
	}
	return {
		frames: count,
		wristPalm: .13 * fallback.width / (shoulders.sort((a, b) => a - b)[shoulders.length >> 1] ?? fallback.width),
		dimensions: dims,
		fps: ((size - 1) * 1000) / durationMs,
		features,
		mask: sampledMask,
		timestampsMs,
		mirrored: clip.mirrored && !options.correctMirror,
		dominantHand: options.targetDominantHand ?? clip.dominantHand,
		dominantHandAdapted: swap,
		capture: {
			invalid,
			sourceFrames: size,
			durationMs,
			fps: ((size - 1) * 1000) / durationMs,
			poseCoverage: poseValid.filter(Boolean).length / size,
			maxHandGapMs,
		},
	};
}
