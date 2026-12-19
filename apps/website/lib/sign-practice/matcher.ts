import { assessQuality, motionEnergy, referenceHandNearFace } from "./quality.ts";
import type {
	D1Template,
	MatchOptions,
	MatchQuality,
	MatchResult,
	NormalizedClip,
	SignTemplate,
	TemplateReview,
} from "./types.ts";
import { FEATURE_DIMENSIONS, FEATURE_SCHEMA, MAX_FRAMES } from "./types.ts";

export const DEFAULT_DTW_BAND = 8;
export const DEFAULT_MAX_RUN = 2;
export const DEFAULT_SCORE_SCALE = 0.24;
export const DEFAULT_MISSING_PENALTY = 0.5;
const DELTA_CLIP = 2;
/** Geometric mean of hand shape and path below this matches neither; the lowest reported real attempts (.31/.43) stay above it. */
const MIN_JOINT_EVIDENCE = .33;
// Confidence knee calibrated against genuine replays and the fixed lookalike panel.
const PRACTICE_JOINT_CONFIDENCE = .69;
/**
 * Dropping the template's rest frames also drops the protection they gave against wrong signs, so cropped comparisons need stronger evidence:
 * a higher shape/path floor, and, when the reference window barely moves (path agreement of two still hands is trivial), a hand shape floor.
 */
const MIN_CROPPED_JOINT_EVIDENCE = .45;
const STILL_WINDOW_MOTION = .15;
const PASSIVE_WRIST_MOTION = .06;
const STILL_WINDOW_MIN_SHAPE = .6;
/**
 * One hand carries all the evidence of a one-handed sign, so it must match well: the lookalike one-handed words of the impostor sets reach
 * hand shape .75 and path .88, a clean genuine attempt .8+ (owner "chào" .82). Likewise the sign is made where the template makes it (shoulder widths).
 */
const ONE_HAND_MIN_SHAPE = .7;
const ONE_HAND_MAX_HEIGHT_OFFSET = .3;
/**
 * A hand resting in view moves like detector jitter (motion energy about .04 on the owner's recording; the owner's genuine "chào" .12).
 * Below ONE_HAND_ACTIVE_MOTION the attempt is a still hand, which resembles many flat-hand templates, so only a near-perfect shape counts
 * (a learner who signs raises the hand, and that motion alone clears the line). A still hand facing a moving template receives a graded motion penalty.
 */
const ONE_HAND_ACTIVE_MOTION = .08;
const ONE_HAND_STILL_SHAPE = .9;
const ONE_HAND_STILL_REF = .05;
/**
 * A static sign (the WHOLE template barely moves: numbers, letters, held shapes; a still phase of a moving sign does not count) has no raise to prove intent. If the pose proves the height (within the usual band),
 * the hold meets the capture minimum and the shape is fair (real learners score .8-.85), that is enough; CAMSF sweep of the 65 static templates:
 * of the 56 static one-handed templates, holds at shape .82 pass 89% (was 53%), wrong static signs 4.4% (4.1% at .90), resting/frozen/lowered hands 0; below .80 a flat hand frozen at forehead height starts to pass.
 */
const ONE_HAND_STATIC_SHAPE = .8;
const ONE_HAND_MIN_MOTION_RATIO = .5;
/** Height needs frames in which the pose model saw the person (elsewhere the extractor anchors the hand to itself and hides how high it is); with too few, only a near-perfect shape may stand in for it. */
const ONE_HAND_MIN_POSE_FRAMES = 3;
/** A single hand has no second hand to corroborate its start and end poses. */
const ONE_HAND_EDGE_TARGET = .9;

/** D1 packs only mask-valid int16s and uses a multiplier scale; the matcher uses a divisor's inverse. */
export async function adaptD1Template(
	packed: D1Template,
	review: TemplateReview,
): Promise<SignTemplate> {
	const count = packed.frames * FEATURE_DIMENSIONS;
	if (
		packed.version !== 1 ||
		packed.featureSchema !== FEATURE_SCHEMA ||
		packed.dimensions !== FEATURE_DIMENSIONS ||
		!Number.isInteger(packed.frames) ||
		packed.frames < 2 ||
		packed.frames > MAX_FRAMES ||
		packed.features.encoding !== "gzip-base64-int16-le" ||
		!Number.isFinite(packed.features.scale) ||
		packed.features.scale <= 0 ||
		!Number.isInteger(packed.features.count) ||
		packed.features.count < 0 ||
		packed.features.count > count
	)
		throw new Error("Invalid D1 envelope");
	const bytes = (data: string) =>
		Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
	const unpackMask = (mask: D1Template["mask"]) => {
		if (
			mask.encoding !== "base64-bitset-lsb0" ||
			mask.count !== count ||
			mask.data.length > Math.ceil(count / 8) * 2
		)
			throw new Error("Invalid D1 mask");
		const data = bytes(mask.data);
		if (data.length !== Math.ceil(count / 8))
			throw new Error("Invalid D1 mask length");
		return Array.from(
			{ length: count },
			(_, i) => (data[i >> 3] >> (i & 7)) & 1,
		);
	};
	const valid = unpackMask(packed.mask),
		observed = unpackMask(packed.observedMask);
	if (
		valid.reduce((a, b) => a + b, 0) !== packed.features.count ||
		observed.some((v, i) => v > valid[i])
	)
		throw new Error("Inconsistent D1 masks");
	if (packed.features.data.length > (count * 2 + 1024) * 2)
		throw new Error("D1 payload too large");
	const compressed = bytes(packed.features.data);
	const stream = new ReadableStream<BufferSource>({
		start(controller) {
			controller.enqueue(compressed);
			controller.close();
		},
	}).pipeThrough(new DecompressionStream("gzip"));
	const reader = stream.getReader(),
		inflated = new Uint8Array(packed.features.count * 2);
	let offset = 0;
	try {
		while (true) {
			const chunk = await reader.read();
			if (chunk.done) break;
			if (offset + chunk.value.length > inflated.length)
				throw new Error("Invalid D1 inflated size");
			inflated.set(chunk.value, offset);
			offset += chunk.value.length;
		}
	} finally {
		await reader.cancel();
		reader.releaseLock();
	}
	if (offset !== inflated.length) throw new Error("Truncated D1 features");
	const view = new DataView(inflated.buffer),
		features = new Int16Array(count);
	let cursor = 0;
	for (let i = 0; i < count; i++)
		if (valid[i]) {
			features[i] = view.getInt16(cursor * 2, true);
			cursor++;
		}
	const template: SignTemplate = {
		version: 1,
		featureSchema: FEATURE_SCHEMA,
		frames: packed.frames,
		dimensions: FEATURE_DIMENSIONS,
		fps: packed.fps,
		scale: 1 / packed.features.scale,
		features,
		mask: observed,
		timestampsMs: packed.timestampsMs,
		mirrored: false,
		dominantHand: review.dominantHand,
		motion: review.motion,
		allowMirror: packed.allowMirror,
		quality: {
			usable:
				(review.reviewed === true || review.policyAllowed === true) &&
				packed.quality.quantizationClippedValues === 0 &&
				packed.quality.qcFlags.every(
					(flag) =>
						flag === "MANUAL_QC_REQUIRED" ||
						flag === "UNCALIBRATED_POLICY" ||
						// Extraction diagnostics are not calibrated learner thresholds.
						(review.policyAllowed === true &&
							[
								"LOW_HAND_COVERAGE",
								"LOW_POSE_COVERAGE",
								"MISSING_ACTIVE_HAND_SAMPLES",
								"MISSING_ACTIVE_POSE_SAMPLES",
								"HAND_NEAR_FRAME_EDGE",
								"INCOMPLETE_VIDEO_DECODE",
							].includes(flag)),
				),
		},
	};
	decodeTemplate(template);
	return template;
}

interface DtwOptions {
	visibleHandsOnly?: boolean;
	frames?: number;
	dimensions?: number;
	band?: number;
	/** Omitted for the Python parity kernel; matchSign always supplies a finite limit. */
	maxRun?: number;
	missingPenalty?: number;
	queryMask?: ArrayLike<number>;
	referenceMask?: ArrayLike<number>;
	/** Reference resample indices; applied only to missing query face observations in each DTW pair. */
	referenceFaceOptional?: readonly boolean[];
}

/** Weighted features are already normalized. This kernel has no DOM or Node dependencies. */
export function dtwDistance(
	query: ArrayLike<number>,
	reference: ArrayLike<number>,
	options: DtwOptions = {},
): number {
	const n = options.frames ?? 32,
		dims = options.dimensions ?? FEATURE_DIMENSIONS;
	const band = options.band ?? DEFAULT_DTW_BAND,
		run = options.maxRun;
	const penalty = options.missingPenalty ?? DEFAULT_MISSING_PENALTY;
	if (
		!Number.isInteger(n) ||
		n < 2 ||
		n > MAX_FRAMES ||
		dims !== FEATURE_DIMENSIONS ||
		query.length !== n * dims ||
		reference.length !== query.length ||
		!Number.isInteger(band) ||
		band < 0 ||
		band > MAX_FRAMES ||
		!Number.isFinite(penalty) ||
		penalty <= 0 ||
		(run !== undefined &&
			(!Number.isInteger(run) || run < 1 || run > MAX_FRAMES))
	)
		return Infinity;
	if (options.referenceFaceOptional && options.referenceFaceOptional.length !== n) return Infinity;
	const qm = options.queryMask,
		rm = options.referenceMask;
	for (const [data, mask] of [
		[query, qm],
		[reference, rm],
	] as const) {
		if (mask && mask.length !== data.length) return Infinity;
		for (let k = 0; k < data.length; k++)
			if (
				(mask && mask[k] !== 0 && mask[k] !== 1) ||
				((!mask || mask[k]) && !Number.isFinite(data[k]))
			)
				return Infinity;
	}
	const states = run === undefined ? 1 : 1 + 2 * run,
		width = (n + 1) * states;
	// Each DTW row revisits the same reference mask, often just four wrist coordinates.
	const required = new Uint8Array(n * dims);
	const lengths = new Uint8Array(n);
	for (let j = 0; j < n; j++)
		for (let d = 0; d < dims; d++)
			if (!rm || rm[j * dims + d]) required[j * dims + lengths[j]++] = d;
	let previous = new Float64Array(width).fill(Infinity);
	previous[0] = 0;
	const minimum = (
		row: Float64Array,
		column: number,
		from = 0,
		to = states,
	) => {
		let result = Infinity;
		for (let s = from; s < to; s++)
			result = Math.min(result, row[column * states + s]);
		return result;
	};
	for (let i = 0; i < n; i++) {
		const current = new Float64Array(width).fill(Infinity);
		for (let j = Math.max(0, i - band); j <= Math.min(n - 1, i + band); j++) {
			let sum = 0,
				count = 0;
			for (let k = 0; k < lengths[j]; k++) {
				const d = required[j * dims + k];
				const a = i * dims + d,
					b = j * dims + d;
				if (qm && !qm[a]) {
					if (d < 130 && options.visibleHandsOnly) continue;
					if ((d === 130 || d === 131) && options.referenceFaceOptional?.[j]) continue;
					sum += penalty * penalty;
				} else {
					const delta = Math.min(Math.abs(query[a] - reference[b]), DELTA_CLIP);
					sum += delta * delta;
				}
				count++;
			}
			const cost = count ? Math.sqrt(sum / count) : Infinity,
				cell = (j + 1) * states;
			if (run === undefined)
				current[cell] =
					cost + Math.min(previous[j + 1], current[j], previous[j]);
			else {
				current[cell] = cost + minimum(previous, j);
				current[cell + 1] =
					cost + Math.min(previous[cell], minimum(previous, j + 1, 1 + run));
				current[cell + 1 + run] =
					cost + Math.min(current[j * states], minimum(current, j, 1, 1 + run));
				for (let k = 2; k <= run; k++) {
					current[cell + k] = cost + previous[cell + k - 1];
					current[cell + run + k] = cost + current[j * states + run + k - 1];
				}
			}
		}
		previous = current;
	}
	return minimum(previous, n) / n;
}

export function decodeTemplate(template: SignTemplate): NormalizedClip {
	if (
		template.version !== 1 ||
		template.featureSchema !== FEATURE_SCHEMA ||
		template.dimensions !== FEATURE_DIMENSIONS ||
		!Number.isInteger(template.frames) ||
		template.frames < 2 ||
		template.frames > MAX_FRAMES ||
		!Number.isFinite(template.scale) ||
		template.scale <= 0 ||
		!Number.isFinite(template.fps) ||
		template.fps <= 0 ||
		template.features.length !== template.frames * FEATURE_DIMENSIONS ||
		template.mask.length !== template.features.length ||
		template.timestampsMs.length !== template.frames ||
		typeof template.mirrored !== "boolean" ||
		typeof template.allowMirror !== "boolean" ||
		!["left", "right"].includes(template.dominantHand) ||
		!["static", "dynamic"].includes(template.motion) ||
		typeof template.quality?.usable !== "boolean"
	)
		throw new Error("Invalid template schema");
	const features = new Float64Array(template.features.length),
		mask = new Uint8Array(template.mask.length);
	for (let i = 0; i < features.length; i++) {
		const v = template.features[i],
			bit = template.mask[i];
		if (
			!Number.isInteger(v) ||
			v < -32768 ||
			v > 32767 ||
			(bit !== 0 && bit !== 1) ||
			!Number.isFinite(v * template.scale)
		)
			throw new Error("Invalid quantized feature");
		mask[i] = bit;
		features[i] = bit ? v * template.scale : NaN;
	}
	const timestampsMs = Float64Array.from(template.timestampsMs);
	for (let i = 0; i < timestampsMs.length; i++)
		if (
			!Number.isFinite(timestampsMs[i]) ||
			(i > 0 && timestampsMs[i] <= timestampsMs[i - 1])
		)
			throw new Error("Invalid template timestamps");
	const durationMs = timestampsMs[template.frames - 1] - timestampsMs[0];
	return {
		frames: template.frames,
		dimensions: FEATURE_DIMENSIONS,
		fps: template.fps,
		features,
		mask,
		timestampsMs,
		mirrored: template.mirrored,
		dominantHand: template.dominantHand,
		dominantHandAdapted: false,
		capture: {
			invalid: false,
			sourceFrames: template.frames,
			durationMs,
			fps: template.fps,
			poseCoverage: 1,
			maxHandGapMs: [0, 0],
		},
	};
}

/**
 * Templates are often whole standing-person clips: hands hang at the hips before, between and after
 * repeated signs. A seated webcam never frames those poses, so they must not be required evidence.
 * Wrist y is shoulder-line relative (x0.65 shoulder widths); beyond this the hand is below a seated frame.
 */
export const REST_WRIST_Y = 0.75;
/** Wrist y (x0.65 shoulder widths) below which a hand is in signing space; one-handed signs treat anything lower as rest. */
export const SIGNING_SPACE_Y = 0.65;
/** A one-handed template that starts or ends with the wrist at least this low (x0.65 shoulder widths) begins/ends with the hand hanging. */
const HANGING_WRIST_Y = 0.6;
/** Non-signing frames needed (at ~4.6 fps, about 0.9 s) before two excursions count as separate repetitions. */
const MIN_REST_GAP = 4;

/** True when at least a tenth of the frames show a wrist below the seated frame (hands hanging at rest). */
export function hasRestPose(clip: NormalizedClip, restY = REST_WRIST_Y): boolean {
 let rest = 0;
 for (let t = 0; t < clip.frames; t++)
  for (const h of [0, 1]) {
   const i = t * 134 + 126 + h * 2 + 1;
   if (clip.mask[i] && clip.features[i] >= restY) { rest++; break; }
  }
 return rest >= clip.frames * .1;
}

/** Inclusive frame windows of the reference in which the hands are in signing space; null when it needs no cropping. */
export function signingWindows(reference: NormalizedClip, restY = REST_WRIST_Y): [number, number][] | null {
 const n = reference.frames;
 const state = Array.from({ length: n }, (_, t) => {
  let seen = false;
  for (const h of [0, 1]) {
   const i = t * 134 + 126 + h * 2 + 1;
   if (reference.mask[i]) { if (reference.features[i] < restY) return "view"; seen = true; }
  }
  return seen ? "rest" : "unknown";
 });
 const view = state.indexOf("view"), viewLast = state.lastIndexOf("view");
 if (view < 0) return null;
 // Only observed rest poses justify trimming; frames where the detector simply lost the hand stay in the template.
 const restIn = (a: number, b: number) => state.slice(a, b).filter(x => x === "rest").length;
 const first = restIn(0, view) >= 2 ? view : 0, last = restIn(viewLast + 1, n) >= 2 ? viewLast : n - 1;
 const excursions: [number, number][] = [];
 let start = first, gap = 0, rest = 0;
 for (let t = first + 1; t <= last; t++) {
  if (state[t] === "view") {
   if (gap >= MIN_REST_GAP && rest >= 2) { excursions.push([start, t - gap - 1]); start = t; }
   gap = rest = 0;
  } else { gap++; if (state[t] === "rest") rest++; }
 }
 excursions.push([start, last]);
 const pad = (w: [number, number]): [number, number] => [Math.max(0, w[0] - 1), Math.min(n - 1, w[1] + 1)];
 const whole = pad([first, last]);
 const longest = Math.max(...excursions.map(([a, b]) => b - a + 1));
 const parts = excursions.length > 1 ? excursions.filter(([a, b]) => b - a + 1 >= Math.max(5, .4 * longest)).map(pad) : [];
 const windows = [whole, ...parts].filter(([a, b], k, all) => b - a >= 4 && all.findIndex(w => w[0] === a && w[1] === b) === k);
 // Trimming under a tenth of the clip is jitter, not a rest pose: keep the template as extracted.
 return windows.length === 1 && windows[0][1] - windows[0][0] + 1 > .9 * n ? null : windows;
}

/** Spread (RMS standard deviation) of the observed wrist coordinates in frames a..b, in the template's shoulder-relative units. */
export function windowMotion(clip: NormalizedClip, a: number, b: number): number {
 let sum = 0, count = 0;
 for (const h of [0, 1]) for (const d of [0, 1]) {
  const values: number[] = [];
  for (let t = a; t <= b; t++) { const i = t * 134 + 126 + h * 2 + d; if (clip.mask[i]) values.push(clip.features[i]); }
  if (values.length < 3) continue;
  const mean = values.reduce((x, y) => x + y, 0) / values.length;
  sum += values.reduce((x, y) => x + (y - mean) ** 2, 0) / values.length; count++;
 }
 return count ? Math.sqrt(sum / count) : 0;
}

/** Resample one reference window back to the full frame count; observations are never invented. */
export function cropReference(reference: NormalizedClip, [a, b]: [number, number]): NormalizedClip {
 const n = reference.frames, dims = reference.dimensions;
 const features = new Float64Array(n * dims).fill(NaN), mask = new Uint8Array(n * dims), timestampsMs = new Float64Array(n);
 for (let t = 0; t < n; t++) {
  const index = a + t * (b - a) / (n - 1), lo = Math.min(n - 2, Math.floor(index)), fraction = index - lo;
  timestampsMs[t] = reference.timestampsMs[lo] + fraction * (reference.timestampsMs[lo + 1] - reference.timestampsMs[lo]);
  for (let d = 0; d < dims; d++) {
   const x = lo * dims + d, y = x + dims, target = t * dims + d;
   if (d >= 132) { const near = fraction < .5 ? x : y; features[target] = reference.features[near]; mask[target] = reference.mask[near]; }
   else if (reference.mask[x] && reference.mask[y]) { features[target] = reference.features[x] + (reference.features[y] - reference.features[x]) * fraction; mask[target] = 1; }
  }
 }
 const durationMs = timestampsMs[n - 1] - timestampsMs[0];
 return { ...reference, features, mask, timestampsMs, fps: (n - 1) * 1000 / durationMs, capture: { ...reference.capture, durationMs, fps: (n - 1) * 1000 / durationMs } };
}

/** A hand seen in signing space for at most this many frames (of 32) is incidental, never evidence. */
const MAX_INCIDENTAL_FRAMES = 1;
/** The kept hand must be seen in at least this many frames, and the unseen edge at least this long, before the attempt is trimmed to it. */
const MIN_TRIMMED_FRAMES = 8;
const MIN_TRIM = 2;
/** Longest template dropout (frames of 32) interpolated across for a one-handed sign. */
const MAX_FILLED_GAP = 8;

/**
 * Slot (0 = left, 1 = right) of the only hand that signs, or null when the sign needs both hands (or the template is ambiguous).
 * The other hand must never enter signing space in the template: resting, hanging, undetected or passing by.
 */
export function activeHandSlot(reference: NormalizedClip): 0 | 1 | null {
 const n = reference.frames;
 const raised = [0, 1].map(h => signingFrames(reference, h));
 const most = Math.max(raised[0], raised[1]), least = Math.min(raised[0], raised[1]);
 if (most < Math.max(3, n / 10) || least > MAX_INCIDENTAL_FRAMES * Math.max(1, Math.floor(n / 32))) return null;
 return raised[1] > raised[0] ? 1 : 0;
}

/** Copy of the clip with every coordinate of the other hand (shape, wrist) marked unobserved; the presence flags follow the shape mask. */
export function keepHand(clip: NormalizedClip, hand: 0 | 1): NormalizedClip {
 const mask = clip.mask.slice(), other = 1 - hand;
 for (let t = 0; t < clip.frames; t++) {
  const o = t * 134;
  mask.fill(0, o + other * 63, o + other * 63 + 63);
  mask[o + 126 + other * 2] = mask[o + 127 + other * 2] = 0;
 }
 const maxHandGapMs: [number, number] = [...clip.capture.maxHandGapMs];
 maxHandGapMs[other] = 0;
 return { ...clip, mask, capture: { ...clip.capture, maxHandGapMs } };
}

/** The same performance seen in a mirror: left and right hands swap and every horizontal coordinate flips. */
export function mirrorClip(clip: NormalizedClip): NormalizedClip {
 const features = new Float64Array(clip.features.length), mask = new Uint8Array(clip.mask.length);
 for (let t = 0; t < clip.frames; t++) {
  const o = t * 134;
  for (let d = 0; d < 134; d++) {
   let source = d, flip = false;
   if (d < 126) { source = (d < 63 ? 63 : 0) + d % 63; flip = d % 3 === 0; }
   else if (d < 130) { source = 126 + (d < 128 ? 2 : 0) + (d - 126) % 2; flip = d % 2 === 0; }
   else if (d === 130) flip = true;
   else if (d > 131) source = d === 132 ? 133 : 132;
   features[o + d] = flip ? -clip.features[o + source] : clip.features[o + source];
   mask[o + d] = clip.mask[o + source];
  }
 }
 const maxHandGapMs: [number, number] = [clip.capture.maxHandGapMs[1], clip.capture.maxHandGapMs[0]];
 return { ...clip, features, mask, capture: { ...clip.capture, maxHandGapMs } };
}

/** Interior detector dropouts in the template (hand over the face, motion blur) are not part of the sign: interpolate short ones so a learner who shows the hand is not penalised for them. */
export function fillHandGaps(clip: NormalizedClip, hand: 0 | 1): NormalizedClip {
 const n = clip.frames, features = clip.features.slice(), mask = clip.mask.slice();
 const seen = (t: number) => mask[t * 134 + 126 + hand * 2] === 1 && mask[t * 134 + 127 + hand * 2] === 1 && mask[t * 134 + hand * 63 + 27] === 1;
 let previous = -1;
 for (let t = 0; t < n; t++) {
  if (!seen(t)) continue;
  if (previous >= 0 && t - previous > 1 && t - previous - 1 <= MAX_FILLED_GAP)
   for (let k = previous + 1; k < t; k++) {
    const weight = (k - previous) / (t - previous);
    for (const d of [...Array.from({ length: 63 }, (_, j) => hand * 63 + j), 126 + hand * 2, 127 + hand * 2]) {
     const a = previous * 134 + d, b = t * 134 + d;
     if (!clip.mask[a] || !clip.mask[b]) continue;
     features[k * 134 + d] = features[a] + (features[b] - features[a]) * weight;
     mask[k * 134 + d] = 1;
    }
   }
  previous = t;
 }
 return { ...clip, features, mask };
}

/** Only frames in which the kept hand is seen are evidence of the sign: drop the leading and trailing frames before it enters or after it leaves. */
export function trimToHand(clip: NormalizedClip, hand: 0 | 1): NormalizedClip {
 const n = clip.frames, seen = (t: number) => clip.mask[t * 134 + 126 + hand * 2] === 1 && clip.mask[t * 134 + 127 + hand * 2] === 1;
 let first = 0, last = n - 1;
 while (first < n && !seen(first)) first++;
 while (last > first && !seen(last)) last--;
 if (last - first + 1 < MIN_TRIMMED_FRAMES || (first < MIN_TRIM && n - 1 - last < MIN_TRIM)) return clip;
 const cropped = cropReference(clip, [first, last]);
 // Leading and trailing absence is gone; what remains of the hand's longest gap is the longest unseen run between sightings.
 let run = 0, longest = 0;
 for (let t = first; t <= last; t++) { run = seen(t) ? 0 : run + 1; longest = Math.max(longest, run); }
 const spacing = (clip.timestampsMs[last] - clip.timestampsMs[first]) / Math.max(1, last - first);
 const maxHandGapMs: [number, number] = [...clip.capture.maxHandGapMs];
 maxHandGapMs[hand] = Math.min(maxHandGapMs[hand], longest * spacing);
 return { ...cropped, fps: clip.fps, capture: { ...clip.capture, maxHandGapMs, durationMs: cropped.capture.durationMs, sourceFrames: Math.max(0, Math.round(clip.capture.sourceFrames * (last - first) / (n - 1))) } };
}

/**
 * Signing windows of a one-handed reference. Frames before the hand is first seen and after it is last seen carry no evidence.
 * With `trimRest`, a hand that hangs at the start or end of the template is also trimmed up to the halfway height between that
 * hand's own apex and the signing-space line, so the raise and lowering a seated learner never frames are not required.
 */
export function handWindows(reference: NormalizedClip, trimRest: boolean): [number, number][] | null {
 const n = reference.frames, ys: number[] = [], index: number[] = [];
 for (let t = 0; t < n; t++)
  for (const h of [0, 1]) {
   const i = t * 134 + 126 + h * 2 + 1;
   if (reference.mask[i]) { ys.push(reference.features[i]); index.push(t); break; }
  }
 if (!ys.length) return null;
 const lo = index[0], hi = index[index.length - 1];
 const apex = Math.min(...ys);
 const rest = trimRest && apex < SIGNING_SPACE_Y ? signingWindows(reference, apex + (SIGNING_SPACE_Y - apex) / 2) : null;
 const windows: [number, number][] = rest?.length ? rest.map(w => [...w] as [number, number]) : [[0, n - 1]];
 const [a, b] = windows[0];
 windows[0] = [!rest || ys[0] < HANGING_WRIST_Y ? lo : Math.max(a, lo), !rest || ys[ys.length - 1] < HANGING_WRIST_Y ? hi : Math.min(b, hi)];
 const whole = windows.length === 1 && windows[0][1] - windows[0][0] + 1 > .9 * n;
 return whole || windows[0][1] - windows[0][0] < 4 ? null : windows;
}

function result(
	distance: number,
	quality: MatchQuality,
	reasons: string[],
	scale: number,
	fastShortSpan = false,
): MatchResult {
	// Fast subsecond spans need stronger geometry evidence; normal-tempo scores stay stable.
	const shortSpan = fastShortSpan;
	const calibrated = distance + (shortSpan ? 7 : 3) * Math.max(0, distance - (shortSpan ? 0.04 : 0.06));
	const score = Number.isFinite(distance) ? Math.min(quality.scoreCap ?? 1, Math.exp(-calibrated / scale) * (0.95 + 0.05 * Math.min(1, quality.coverage))) : 0;
	return {
		score,
		distance,
		quality,
		reasons,
		passed: (threshold) =>
			quality.usable &&
			reasons.length === 0 &&
			Number.isFinite(distance) &&
			Number.isFinite(score) &&
			Number.isFinite(threshold) &&
			threshold >= 0 &&
			threshold <= 1 &&
			score >= threshold,
	};
}


/** Wider distance tolerance and partial credit; capture/identity penalties are applied separately. */
export function componentScore(
 components: {handShape: number; pathShape: number; tempo: number; visibility: number; scoringVisibility?: number},
 scale = DEFAULT_SCORE_SCALE,
): number {
 const {handShape, pathShape, tempo} = components;
 const visibility = components.scoringVisibility ?? components.visibility;
 if (![handShape, pathShape, tempo, visibility, scale].every(Number.isFinite) ||
  scale <= 0 || [handShape, pathShape, tempo, visibility].some(v => v < 0 || v > 1)) return 0;
 const exponent = .5 * DEFAULT_SCORE_SCALE / scale;
 return (.4 * Math.pow(handShape, exponent) + .4 * Math.pow(pathShape, exponent) + .2 * tempo) * (.9 + .1 * visibility);
}

/** Center each observed coordinate so consistent motion survives anatomy/framing offsets. */
function motionAgreement(q: NormalizedClip, r: NormalizedClip, minAmplitude = 0, reverse = false, lag?: number): number {
 let dot = 0, qnorm = 0, rnorm = 0;
 const offset = lag ?? 0;
 const start = Math.max(0, -offset), end = Math.min(q.frames, q.frames - offset);
 for (let d = 0; d < 130; d++) {
  let qa = 0, ra = 0, count = 0;
  for (let t = start; t < end; t++) {
   const i = t * 134 + d;
   const j = reverse ? (r.frames - 1 - t) * 134 + d : i + offset * 134;
   if (q.mask[i] && r.mask[j]) { qa += q.features[i]; ra += r.features[j]; count++; }
  }
  // Chance correlations grow as shared observations disappear.
  if (lag !== undefined && count < 3) continue;
  qa /= Math.max(1, count); ra /= Math.max(1, count);
  const weight = lag === undefined ? 1 : Math.min(1, Math.sqrt(count / 20));
  for (let t = start; t < end; t++) {
   const i = t * 134 + d;
   const j = reverse ? (r.frames - 1 - t) * 134 + d : i + offset * 134;
   if (q.mask[i] && r.mask[j]) {
    const a = q.features[i] - qa, b = r.features[j] - ra;
    dot += a * b * weight; qnorm += a * a; rnorm += b * b;
   }
  }
 }
 return qnorm > 1e-20 && rnorm > 1e-20 && qnorm / rnorm >= minAmplitude ** 2 ? dot / Math.sqrt(qnorm * rnorm) : 0;
}

function repairHandGaps(query: NormalizedClip): NormalizedClip {
 const features = query.features.slice(), mask = query.mask.slice();
 const limit = Math.max(600, query.capture.durationMs * .3);
 for (let d = 0; d < 130; d++) {
  let left = -1;
  for (let t = 0; t <= query.frames; t++) {
   if (t < query.frames && !query.mask[t * 134 + d]) continue;
   const right = t < query.frames ? t : -1;
   const start = left + 1, end = t - 1;
   const a = left >= 0 ? left : right, b = right >= 0 ? right : left;
   if (a >= 0 && end >= start && query.timestampsMs[end] - query.timestampsMs[start] + query.capture.durationMs / (query.frames - 1) <= limit) {
    for (let k = start; k <= end; k++) {
     const weight = a === b ? 0 : (k - a) / (b - a);
     features[k * 134 + d] = features[a * 134 + d] * (1 - weight) + features[b * 134 + d] * weight;
     mask[k * 134 + d] = 1;
    }
   }
   left = t;
  }
 }
 return { ...query, features, mask };
}

/** Compare legacy D1 and live features in the same frame, without rewriting stored templates. */
export function comparisonFrame(query: NormalizedClip, reference: NormalizedClip) {
 const canonical = (clip: NormalizedClip) => {
  const features = clip.features.slice(), mask = clip.mask.slice();
  const center = [0,0], counts = [0,0];
  for(let t=0;t<clip.frames;t++) for(const h of [0,1]) for(const d of [0,1]) {
   const i=t*134+126+h*2+d;if(mask[i]){center[d]+=features[i];counts[d]++;}
  }
  for(const d of [0,1])center[d]/=Math.max(1,counts[d]);
  let energy=0,count=0;
  for(let t=0;t<clip.frames;t++)for(let d=126;d<130;d++){const i=t*134+d;if(mask[i]){features[i]-=center[d%2];energy+=features[i]**2;count++;}}
  const extent=Math.max(.02,Math.sqrt(energy/Math.max(1,count)));
  for(let t=0;t<clip.frames;t++){
   for(const h of [0,1]) features[t*134+132+h] = mask[t*134+h*63+27] ? (clip.bridgedHands ? clip.features[t*134+132+h] : .4) : 0;
   for(let d=126;d<130;d++)features[t*134+d]=features[t*134+d]/extent*.15;
   mask[t*134+130]=mask[t*134+131]=0;
  }
  return {...clip,features,mask};
 };
 const q=canonical(query),r=canonical(reference);
 let dot=0,cross=0;
 for(let t=0;t<q.frames;t++)for(const h of [0,1])for(let j=1;j<21;j++){
  const i=t*134+h*63+j*3;
  if(q.mask[i]&&q.mask[i+1]&&r.mask[i]&&r.mask[i+1]){dot+=q.features[i]*r.features[i]+q.features[i+1]*r.features[i+1];cross+=q.features[i]*r.features[i+1]-q.features[i+1]*r.features[i];}
 }
 const angle=Math.max(-Math.PI/12,Math.min(Math.PI/12,Math.atan2(cross,dot))),c=Math.cos(angle),sn=Math.sin(angle);
 for(let t=0;t<q.frames;t++)for(let d=0;d<130;d+=d<126?3:2){
  const i=t*134+d;
  const x=q.features[i],y=q.features[i+1];q.features[i]=x*c-y*sn;q.features[i+1]=x*sn+y*c;
 }
 return {query:q,reference:r};
}

export function measureComponents(query: NormalizedClip, reference: NormalizedClip, oneHand = false, observedOnly = false, pair = comparisonFrame(query,reference)) {
 const q=pair.query,r=pair.reference;
 const distance=(start:number,end:number)=>{
  const mask=new Uint8Array(r.mask.length);
  for(let t=0;t<r.frames;t++){
   const offset=t*134;
   for(let d=start;d<end;d++) mask[offset+d]=r.mask[offset+d];
   mask[offset+132]=mask[offset+133]=1;
  }
  return dtwDistance(q.features,r.features,{visibleHandsOnly: observedOnly, frames:q.frames,maxRun:DEFAULT_MAX_RUN,queryMask:q.mask,referenceMask:mask});
 };
 const handShape=Math.exp(-distance(0,126)/.2), pathShape=Math.exp(-distance(126,130)/.3);
 const speedRatio=query.capture.durationMs/reference.capture.durationMs;
 const tempo=Math.exp(-Math.max(0, Math.abs(Math.log(speedRatio)) - Math.log(2.5)) * .35);
 let totalPresent=0,totalRequired=0;
 const visibility=[0,1].map(h=>{let present=0,required=0;for(let t=0;t<q.frames;t++){if(r.mask[t*134+h*63+27]){required++;if(q.mask[t*134+h*63+27])present++;}}totalPresent+=present;totalRequired+=required;return required?present/required:1;});
 const edge=(t:number)=>{let sum=0,n=0;for(let d=0;d<130;d++){const i=t*134+d;if(q.mask[i]&&r.mask[i]){sum+=(q.features[i]-r.features[i])**2;n++;}}return n?Math.exp(-Math.sqrt(sum/n)/DEFAULT_SCORE_SCALE):0;};
 // One-handed: height is read from the frames whose nose was seen (pose visible), or from all frames when only the face is occluded and the shoulders are seen.
 let height=0,size=0,n=0,posed=0;for(let t=0;t<query.frames;t++)posed+=query.mask[t*134+130];
 const poseOnly=oneHand&&query.capture.poseCoverage<.8&&posed>=ONE_HAND_MIN_POSE_FRAMES,minPose=oneHand&&poseOnly?0:.8,minN=oneHand?ONE_HAND_MIN_POSE_FRAMES:1;
 for(let t=0;t<query.frames;t++)for(const h of [0,1]){const i=t*134+126+h*2;if(query.mask[i]&&reference.mask[i]&&(!poseOnly||query.mask[t*134+130])){height+=query.features[i+1]-reference.features[i+1];size+=Math.hypot(query.features[i],query.features[i+1])-Math.hypot(reference.features[i],reference.features[i+1]);n++;}}
 return {handShape:Number.isFinite(handShape)?handShape:0,pathShape:Number.isFinite(pathShape)?pathShape:0,tempo,speedRatio,visibility:Math.min(...visibility),scoringVisibility:totalRequired?totalPresent/totalRequired:0,missingHand:visibility[0]<.5?"left" as const:visibility[1]<.5?"right" as const:undefined,start:edge(0),end:edge(q.frames-1),heightOffset:n>=minN&&query.capture.poseCoverage>=minPose?height/n/.65:undefined,sizeOffset:n>=minN&&query.capture.poseCoverage>=minPose?size/n/.65:undefined};
}

export function matchSign(
	query: NormalizedClip,
	template: SignTemplate,
	options: MatchOptions = {},
): MatchResult {
	const unusable: MatchQuality = {
		usable: false,
		coverage: 0,
		poseCoverage: 0,
		fps: 0,
		durationMs: 0,
		motion: 0,
		referenceMotion: 0,
	};
	let reference: NormalizedClip;
	try {
		reference = decodeTemplate(template);
	} catch {
		return result(
			Infinity,
			unusable,
			["INVALID_TEMPLATE"],
			DEFAULT_SCORE_SCALE,
		);
	}
	const scale = options.scoreScale ?? DEFAULT_SCORE_SCALE,
		run = options.maxRun ?? DEFAULT_MAX_RUN;
	if (
		!Number.isFinite(scale) ||
		scale <= 0 ||
		!Number.isInteger(run) ||
		run < 1 ||
		run > MAX_FRAMES
	)
		return result(Infinity, unusable, ["INVALID_POLICY"], DEFAULT_SCORE_SCALE);
	if (
		query.frames !== reference.frames ||
		query.dimensions !== FEATURE_DIMENSIONS ||
		query.features.length !== query.frames * FEATURE_DIMENSIONS ||
		query.mask.length !== query.features.length ||
		query.mask.some((v, i) => (v !== 0 && v !== 1) || (v === 1 && !Number.isFinite(query.features[i]))) ||
		!Number.isFinite(query.fps) ||
		query.fps <= 0 ||
		query.timestampsMs.length !== query.frames ||
		query.timestampsMs.some(
			(v, i) =>
				!Number.isFinite(v) || (i > 0 && v <= query.timestampsMs[i - 1]),
		) ||
		!query.capture ||
		Object.values(query.capture).some(
			(v) => typeof v === "number" && !Number.isFinite(v),
		) ||
		query.capture.maxHandGapMs.some((v) => !Number.isFinite(v))
	)
		return result(Infinity, unusable, ["INVALID_INPUT"], scale);
	if (query.capture.durationMs < 250 || query.capture.durationMs < (options.quality?.minDurationMs ?? 250))
		return result(Infinity, unusable, ["TOO_SHORT"], scale);
	if ((hasPartialPose(query) ? posedMotionEnergy(query) : motionEnergy(query)) <= 1e-10)
		return result(Infinity, unusable, ["FROZEN_INPUT"], scale);

	// Reject a full reversal before either cropping or the other orientation can hide it.
	const mirrored = mirrorClip(query);
	const reverse = Math.max(motionAgreement(query, reference, 0, true), motionAgreement(mirrored, reference, 0, true));
	if (reverse > .98) {
		// A nearly reversed path in one orientation must not override a better forward match.
		const forward = Math.max(motionAgreement(query, reference), motionAgreement(mirrored, reference));
		if ((reverse > 1 - 1e-10 && forward < 1 - 1e-10) || reverse - forward > .03)
			return result(Infinity, unusable, ["REVERSED_PHASE"], scale);
	}
	const span = visibleSpan(reference);
	if (span && reversedSpan(query, mirrored, span)) return result(Infinity, unusable, ["REVERSED_PHASE"], scale);
	const trimmed = trimIdle(query);
	if (trimmed.capture.durationMs < 250) return result(Infinity, unusable, ["TOO_SHORT"], scale);
	const failure = template.motion === "dynamic" ? motionFailure(query, mirrored, reference, span) : null;
	if (failure === "FROZEN_INPUT") {
		const frozen = result(Infinity, unusable, ["FROZEN_INPUT"], scale);
		// Keep actionable feedback when a required hand is entirely out of frame.
		if ((!handFrames(query, 0) || !handFrames(query, 1)) && activeHandSlot(reference) === null && supportHand(reference) === null)
			frozen.components = measureComponents(query, reference, false, true);
		return frozen;
	}
	reference = trimIdle(reference);
	const active = activeHandSlot(reference);
	const support = active === null ? supportHand(reference) : null;
	const observed = active === null ? reference : keepHand(reference, active);
	const kept = active === null ? reference : fillHandGaps(observed, active);
	const oneHandOptions = { ...options, quality: { ...options.quality, minPhaseCoverage: 0, minDirectionCosine: -1 } };
	let best: MatchResult | undefined;
	for (const attempt of [trimmed, trimmed === query ? mirrored : mirrorClip(trimmed)]) {
		const own = active === null ? attempt : keepHand(attempt, active);
		let current = active === null
			? matchOriented(attempt, reference, template, options, scale, run)
			: matchOriented(trimToHand(own, active), kept, template, oneHandOptions, scale, run, active, observed,
				trimToHand(fillHandGaps(own, active), active), motionEnergy(observed) < ONE_HAND_ACTIVE_MOTION);
		if (active === null && support !== null) {
			const primary = support === 0 ? 1 : 0;
			const seen = handFrames(attempt, support) / Math.max(1, handFrames(reference, support));
			if (seen < .8) {
				const main = matchOriented(keepHand(attempt, primary), keepHand(reference, primary), template, oneHandOptions, scale, run, primary);
				const partial = discounted(main, .9 + .1 * seen, "SUPPORT_HAND");
				if (partial.score > current.score) current = partial;
			}
		}
		const direction = motionAgreement(own, observed) - motionAgreement(own, observed, 0, true);
		const scored = discounted(current, Math.max(.1, 1 + 2 * (direction + .3)), "FULL_DIRECTION");
		if (scored.components?.missingHand) {
			const missing = scored.components.missingHand === "left" ? 0 : 1;
			if (active !== null || missing === support || handFrames(reference, missing) <= reference.frames / 2 ||
				handFrames(attempt, missing) >= handFrames(reference, missing) / 2) delete scored.components.missingHand;
			else if (attempt !== trimmed) scored.components.missingHand = scored.components.missingHand === "left" ? "right" : "left";
		}
		if (!best || scored.score > best.score || (scored.score === best.score && scored.quality.usable && !best.quality.usable)) best = scored;
	}
	// A wrong trajectory still deserves shape and path feedback.
	return failure === "DIRECTION" ? discounted(best!, 0, failure) : discounted(best!, query.bridgeCredit ?? 1, "HAND_GAP");
}

function discounted(r: MatchResult, factor: number, reason: string): MatchResult {
	if (factor >= 1) return r;
	return {
		...r, score: r.score * factor,
		quality: {...r.quality, penaltyFactor: (r.quality.penaltyFactor ?? 1) * factor, penalties: [...new Set([...(r.quality.penalties ?? []), reason])]},
		passed: threshold => factor > 0 && r.passed(threshold / factor),
	};
}

function signingFrames(reference: NormalizedClip, h: number) {
	let count = 0;
	for (let t = 0; t < reference.frames; t++) {
		const i = t * 134 + 126 + h * 2;
		if (reference.mask[i] && reference.mask[i + 1] && reference.features[i + 1] < SIGNING_SPACE_Y) count++;
	}
	return count;
}

// Dropouts can hide half a moving hand's path. Only a brief appearance in signing space or a passive wrist is support.
function supportHand(reference: NormalizedClip): 0 | 1 | null {
	const counts = [0, 1].map(h => handFrames(reference, h));
	const motion = ([0, 1] as const).map(h => windowMotion(keepHand(reference, h), 0, reference.frames - 1));
	for (const h of [0, 1] as const) {
		const other = 1 - h;
		if (counts[other] <= reference.frames / 2) continue;
		if (signingFrames(reference, h) <= reference.frames / 8 || (motion[h] < PASSIVE_WRIST_MOTION && motion[h] < .6 * motion[other])) return h;
	}
	return null;
}

function handFrames(clip: NormalizedClip, h: number) {
	let count = 0;
	for (let t = 0; t < clip.frames; t++) count += clip.mask[t * 134 + h * 63 + 27];
	return count;
}

// Only partial pose loss switches wrists between shoulder and hand coordinates.
function hasPartialPose(clip: NormalizedClip): boolean {
	return !clip.shoulderAnchored && clip.capture.poseCoverage > 0 && clip.capture.poseCoverage < 1;
}

function motionPeaks(clip: NormalizedClip) {
	const mixedPose = hasPartialPose(clip);
	let wrist = 0, finger = 0, measured = false;
	// D1 stores wrists in shoulder units (five palms) and each fingertip in its own palm units.
	for (let d = 0; d < 130; d++) {
		// Fingertips are landmarks 4, 8, 12, 16 and 20 in each 63-value hand.
		if (d < 126 && (d % 63 < 12 || d % 63 % 12 > 2)) continue;
		let start = 0, count = 0, smooth = -1, sparse = 0;
		for (let t = 0; t <= clip.frames; t++) {
			const i = t * 134 + d;
			if (t < clip.frames && clip.mask[i] && !(d >= 126 && mixedPose && !clip.mask[t * 134 + 130])) {
				count++;
				continue;
			}
			// Split only at unfilled gaps. Short strokes use up to half the run per average.
			const width = Math.min(4, Math.floor((t - start) / 2));
			let sum = 0, low = Infinity, high = -Infinity;
			for (let k = start; width && k < t; k++) {
				sum += clip.features[k * 134 + d];
				if (k - start >= width) sum -= clip.features[(k - width) * 134 + d];
				if (k - start + 1 < width) continue;
				low = Math.min(low, sum);
				high = Math.max(high, sum);
			}
			if (width) {
				const peak = (high - low) / width;
				if (width > 1) smooth = Math.max(smooth, peak);
				else sparse = Math.max(sparse, peak);
			}
			start = t + 1;
		}
		// Use unsmoothed pairs only when no run supports averaging.
		const peak = smooth >= 0 ? smooth : sparse;
		if (d >= 126) wrist = Math.max(wrist, peak / (clip.wristPalm ?? .13));
		else finger = Math.max(finger, peak / .15);
		if (count >= 3) measured = true;
	}
	return {wrist, finger, measured};
}

// A noisy finger cannot substitute for a wrist stroke, or vice versa. A quarter
// of the dominant excursion still allows a smaller, single seated repetition.
function motionFailure(query: NormalizedClip, mirrored: NormalizedClip, reference: NormalizedClip, span: NormalizedClip | null) {
	const expected = motionPeaks(reference);
	// With mostly missing shoulder anchors, only local finger motion is reliable.
	const useWrist = expected.wrist >= expected.finger && !(hasPartialPose(query) && query.capture.poseCoverage < .5);
	const key = useWrist ? "wrist" : "finger";
	if (expected[key] < .25) return null;
	const actual = motionPeaks(query);
	if (!actual.measured) return null;
	if (actual[key] >= .25 * expected[key]) {
		// Correlate signed displacements about each landmark's mean. Allow a
		// small phase offset for segmented captures.
		const lag = Math.round(query.frames / 8);
		const follows = (target: NormalizedClip, shifts: number[], minimum: number) =>
			[query, mirrored].some(q => shifts.some(shift => motionAgreement(q, target, 0, false, shift) >= minimum));
		const near = [0, lag, -lag];
		// A slow capture can stop mid-phase. Require stronger agreement at a quarter-cycle shift.
		if (follows(reference, near, .25) || follows(reference, [2 * lag, -2 * lag], .4)) return null;
		if (span && follows(span, near, .4)) return null;
		// A seated signer may show only the stroke, or one repetition.
		const hand = activeHandSlot(reference);
		const kept = hand === null ? reference : fillHandGaps(keepHand(reference, hand), hand);
		const windows = hand === null ? signingWindows(kept) : handWindows(kept, true);
		return windows?.some(window => follows(cropReference(kept, window), near, .25)) ? null : "DIRECTION";
	}
	// Gaps can hide the peak. Require a real stroke and a quarter of the template
	// amplitude on shared observations, with strong forward agreement.
	return actual[key] < .12 || Math.max(motionAgreement(query, reference, .25), motionAgreement(mirrored, reference, .25)) < .9
		? "FROZEN_INPUT" : null;
}

// Segmentation drops isolated edge detections in both playback directions.
function visibleSpan(reference: NormalizedClip) {
	const seen = (t: number) => reference.mask[t * 134 + 126] || reference.mask[t * 134 + 128];
	let a = 0, b = reference.frames - 1;
	while (a < b && !(seen(a) && seen(a + 1))) a++;
	while (b > a && !(seen(b) && seen(b - 1))) b--;
	if (b - a + 1 < MIN_TRIMMED_FRAMES || (a === 0 && b === reference.frames - 1)) return null;
	return cropReference(reference, [a, b]);
}

function reversedSpan(query: NormalizedClip, mirrored: NormalizedClip, span: NormalizedClip) {
	const reverse = Math.max(motionAgreement(query, span, 0, true), motionAgreement(mirrored, span, 0, true));
	return reverse > .95 && reverse - Math.max(motionAgreement(query, span), motionAgreement(mirrored, span)) > .03;
}

// Only remove quiet edges, never the hold between movements. Retain the camera cadence.
function trimIdle(clip: NormalizedClip): NormalizedClip {
	const mixedPose = hasPartialPose(clip);
	let first = clip.frames, last = 0;
	for (let t = 1; t < clip.frames; t++) {
		let sum = 0, count = 0;
		const skipWrists = mixedPose && (!clip.mask[t * 134 + 130] || !clip.mask[(t - 1) * 134 + 130]);
		for (let d = 0; d < (skipWrists ? 126 : 130); d++) {
			const i = t * 134 + d;
			if (clip.mask[i] && clip.mask[i - 134]) {
				sum += (clip.features[i] - clip.features[i - 134]) ** 2;
				count++;
			}
		}
		if (!count || sum > count * .0002 ** 2) {
			first = Math.min(first, t - 1);
			last = t;
		}
	}
	if (first >= last || (first < 2 && clip.frames - 1 - last < 2)) return clip;
	const cropped = cropReference(clip, [first, last]);
	return {...cropped, fps: clip.fps, capture: {...clip.capture, durationMs: cropped.capture.durationMs}};
}

export function matchOriented(
	query: NormalizedClip,
	reference: NormalizedClip,
	template: SignTemplate,
	options: MatchOptions,
	scale: number,
	run: number,
	hand: 0 | 1 | null = null,
	observed = reference,
	bridged = query,
	staticSign = false,
): MatchResult {
	const oneHand = hand !== null;
	// Compare like with like: a seated learner never shows the rest poses, so the reference's rest frames are not required.
	// A full capture may still contain just one repetition of a repeated sign.
	// Use trajectory agreement to recognize a complete one-hand demonstration.
	const full = hasRestPose(query, oneHand ? SIGNING_SPACE_Y : REST_WRIST_Y) ||
		(oneHand ? motionAgreement(query, reference) >= .9 : query.capture.durationMs >= .8 * reference.capture.durationMs);
	const windows = oneHand ? handWindows(reference, !full) : signingWindows(reference);
	const repeated = !oneHand && full && windows && windows.length > 1;
	const spans = repeated ? signingWindows(query) : null;
	if (repeated && (spans?.length ?? 0) <= 1) {
		const span = spans?.[0];
		const fill = (clip: NormalizedClip) => fillHandGaps(fillHandGaps(clip, 0), 1);
		const filled = fill(reference);
		const q = span ? cropReference(fill(query), span) : fill(query);
		const single = {...q, fps: query.fps, capture: {...query.capture, durationMs: q.capture.durationMs}};
		let best = scoreAgainst(query, reference, template, options, scale, run);
		for (const window of windows.slice(1)) {
			const current = scoreAgainst(single, cropReference(filled, window), template, options, scale, run, MIN_CROPPED_JOINT_EVIDENCE, .65);
			if (current.score > best.score) best = current;
		}
		return best;
	}
	// Moving through a static target must not bypass its held-shape identity floor.
	const floor = oneHand ? staticSign ? ONE_HAND_STATIC_SHAPE : ONE_HAND_MIN_SHAPE : 0;
	if ((!oneHand && full) || !windows?.length) return scoreAgainst(query, reference, template, options, scale, run, MIN_JOINT_EVIDENCE, floor, observed, hand, bridged, staticSign);
	// One repetition or the whole span: the attempt follows the best-matching one.
	let best: MatchResult | undefined;
	for (const window of windows) {
		const still = windowMotion(reference, window[0], window[1]) < STILL_WINDOW_MOTION;
		const cropped = cropReference(reference, window);
		const current = scoreAgainst(query, cropped, template, options, scale, run, MIN_CROPPED_JOINT_EVIDENCE, Math.max(floor, still ? STILL_WINDOW_MIN_SHAPE : 0), observed === reference ? cropped : cropReference(observed, window), hand, bridged, staticSign);
		if (!best || current.score > best.score) best = current;
	}
	return best!;
}

/**
 * Motion energy of a clip in which the pose is visible in only some frames. Frames without a pose are anchored to the hand itself, so the wrist
 * jumps wherever the anchor switches: a resting hand would look as if it moved. Wrist steps count only between two frames with a visible pose.
 */
export function posedMotionEnergy(clip: NormalizedClip): number {
	let sum = 0, count = 0;
	for (let d = 0; d < 130; d++) {
		let variation = 0, observed = false;
		for (let t = 1; t < clip.frames; t++) {
			const i = t * clip.dimensions + d, j = i - clip.dimensions;
			if (!clip.mask[i] || !clip.mask[j]) continue;
			if (d >= 126 && !(clip.mask[t * clip.dimensions + 130] && clip.mask[(t - 1) * clip.dimensions + 130])) continue;
			variation += Math.abs(clip.features[i] - clip.features[j]);
			observed = true;
		}
		if (observed) { sum += variation ** 2; count++; }
	}
	return count ? Math.sqrt(sum / count) : 0;
}

function scoreAgainst(
	query: NormalizedClip,
	reference: NormalizedClip,
	template: SignTemplate,
	options: MatchOptions,
	scale: number,
	run: number,
	joint = MIN_JOINT_EVIDENCE,
	shapeFloor = 0,
	observed = reference,
	hand: 0 | 1 | null = null,
	bridged = query,
	staticSign = false,
): MatchResult {
	const oneHand = hand !== null;
	const pair = comparisonFrame(query, reference);
	const scoringQuery = pair.query, scoringReference = pair.reference;
	const repaired = repairHandGaps(scoringQuery);
	const distance = dtwDistance(repaired.features, scoringReference.features, {
		visibleHandsOnly: true,
		frames: query.frames,
		dimensions: query.dimensions,
		band: options.band,
		maxRun: run,
		missingPenalty: options.missingPenalty,
		queryMask: repaired.mask,
		referenceMask: scoringReference.mask,
		referenceFaceOptional: Array.from({ length: reference.frames }, (_, t) => referenceHandNearFace(reference, t)),
	});
	const componentPair = bridged === query ? pair : comparisonFrame(bridged, reference);
	const components = measureComponents(bridged, reference, oneHand, true, componentPair);
	const forwardMotion = motionAgreement(repaired, scoringReference, .45);
	const reverseMotion = motionAgreement(repaired, scoringReference, 0, true);
	// A bounded dropout may earn credit only when the observed sign and repaired motion agree.
	const gapLimit = Math.max(600, query.capture.durationMs * .3);
	const coherentGap = components.visibility >= .7 && query.mask.some((v, i) => !v && i % 134 < 126 && reference.mask[i] === 1) &&
		components.handShape >= .45 && components.pathShape >= .5 &&
		Math.max(...query.capture.maxHandGapMs) <= gapLimit && motionAgreement(repaired, scoringReference) >= .9;
	const { quality, reasons, gapCredit } = assessQuality(
		query,
		observed,
		template,
		options.quality,
		coherentGap ? gapLimit : undefined,
		// Endpoint noise can waive a phase cap only when forward motion beats its reversal.
		components.handShape >= .8 && components.pathShape >= .75 && components.visibility >= .7 &&
			forwardMotion > Math.max(0, reverseMotion),
	);
	const penalties = [...(quality.penalties ?? [])];
	let factor = quality.penaltyFactor ?? 1;
	const penalize = (reason: string, value: number) => {
		if (value < 1) { penalties.push(reason); factor *= Math.max(0, value); }
	};
	const target = oneHand ? ONE_HAND_EDGE_TARGET : .75;
	const start = Math.min(1, components.start / target), end = Math.min(1, components.end / target);
	penalize("DIRECTION", Math.min(1, Math.max(.1, 1 + 5 * (forwardMotion - reverseMotion + .7))));
	penalize("ENDPOINTS", .8 + .2 * Math.min(start, end));
	let posedFrames = 0;
	for (let t = 0; t < query.frames; t++) posedFrames += query.mask[t * 134 + 130];
	const activity = oneHand && query.capture.poseCoverage < .8 && posedFrames >= ONE_HAND_MIN_POSE_FRAMES ? posedMotionEnergy(query) : quality.motion;
	const still = oneHand && activity < ONE_HAND_ACTIVE_MOTION, height = components.heightOffset, blind = oneHand && height === undefined;
	const heldStatic = still && !blind && staticSign;
	const floor = Math.max(.2, heldStatic ? Math.max(shapeFloor, ONE_HAND_STATIC_SHAPE) : still || blind ? Math.max(shapeFloor, ONE_HAND_STILL_SHAPE) : shapeFloor);
	penalize("HAND_SHAPE", Math.min(1, (components.handShape / floor) ** 8));
	if (oneHand && height !== undefined) penalize("HAND_HEIGHT", Math.min(1, (ONE_HAND_MAX_HEIGHT_OFFSET / Math.max(ONE_HAND_MAX_HEIGHT_OFFSET, Math.abs(height))) ** 2));
	// Missing frames suppress adjacent motion even when the observed wrists travel across signing space.
	const needsMotion = activity < ONE_HAND_ACTIVE_MOTION && quality.referenceMotion > ONE_HAND_STILL_REF &&
		activity < ONE_HAND_MIN_MOTION_RATIO * quality.referenceMotion &&
		(oneHand || (template.motion === "dynamic" && windowMotion(query, 0, query.frames - 1) < PASSIVE_WRIST_MOTION));
	if (needsMotion)
		penalize("MOTION", Math.min(1, (activity / (ONE_HAND_MIN_MOTION_RATIO * quality.referenceMotion)) ** 2));
	penalize("JOINT_EVIDENCE", Math.min(1, (Math.sqrt(components.handShape * components.pathShape) / Math.max(joint, PRACTICE_JOINT_CONFIDENCE)) ** 4));
	if ((components.scoringVisibility ?? components.visibility) < 1) penalties.push("TRACKING_VISIBILITY");
	penalize("VISIBILITY", .5 + .5 * Math.min(1, components.visibility / .5));
	if (!Number.isFinite(distance)) { reasons.push("INVALID_DISTANCE"); quality.usable = false; }
	let finalScore = quality.usable && Number.isFinite(distance) && quality.coverage > 0
		? componentScore(components, scale) * factor : 0;
	// Preserve previously sufficient observations while grading weaker evidence continuously.
	// With two orientations, weak paths need corroborating shape or tracking evidence.
	const canPreserve = (oneHand || forwardMotion >= .8 || components.pathShape >= .68 ||
		(components.pathShape >= (query.bridgedHands ? .53 : .57) && (components.handShape >= .5 || components.visibility >= .8)) ||
		// Short captures and detector gaps can be a few samples out of phase with a single stroke.
		(joint === MIN_CROPPED_JOINT_EVIDENCE && (query.capture.sourceFrames <= query.frames || query.bridgedHands) &&
			components.pathShape >= .5 && components.visibility >= .7 &&
			[1, -1].some(sign => motionAgreement(query, reference, .25, false, sign * Math.round(query.frames / 8)) >= .5))) &&
		quality.usable && !quality.penalties?.some(p => p !== "HAND_GAP") && gapCredit > 0 && query.capture.sourceFrames >= 6 &&
		(!oneHand || height === undefined || Math.abs(height) <= ONE_HAND_MAX_HEIGHT_OFFSET) &&
		!needsMotion;
	if (canPreserve) {
		const originalComponents = bridged.mask.some((v, i) => !v && reference.mask[i] && i % 134 < 130) ? measureComponents(bridged, reference, oneHand, false, componentPair) : components;
		const established = originalComponents.handShape >= floor && originalComponents.visibility >= .5 && Math.sqrt(originalComponents.handShape * originalComponents.pathShape) >= joint;
		// Both hands corroborate a cropped stroke, so soften geometry loss after the stricter window checks.
		const endpoints = .85 + .075 * (start + end);
		const base = componentScore(originalComponents, scale) * (.9 + .1 * originalComponents.visibility) * endpoints;
		const evidence = !oneHand && joint === MIN_CROPPED_JOINT_EVIDENCE ? Math.sqrt(base) : base;
		// Raw bridges pay separately for excess duration. Avoid squaring the same loss.
		const establishedScore = gapCredit ** (query.bridgedHands ? .5 : 2) * evidence;
		if (established && establishedScore > finalScore) { finalScore = establishedScore; penalties.push("ESTABLISHED_EVIDENCE"); }
	}
	quality.penalties = [...new Set(penalties)];
	quality.penaltyFactor = componentScore(components, scale) > 0 ? finalScore / componentScore(components, scale) : 0;
 return {
  score: finalScore, distance: quality.coverage === 0 ? Infinity : distance, quality, reasons, components,
  passed: threshold => quality.usable && reasons.length === 0 && Number.isFinite(distance) &&
   Number.isFinite(threshold) && threshold >= 0 && threshold <= 1 && finalScore >= threshold,
 };
}
