import { assessQuality, referenceHandNearFace } from "./quality.ts";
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
/**
 * Dropping the template's rest frames also drops the protection they gave against wrong signs, so cropped comparisons need stronger evidence:
 * a higher shape/path floor, and, when the reference window barely moves (path agreement of two still hands is trivial), a hand shape floor.
 */
const MIN_CROPPED_JOINT_EVIDENCE = .45;
const STILL_WINDOW_MOTION = .15;
const STILL_WINDOW_MIN_SHAPE = .6;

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
			for (let d = 0; d < dims; d++) {
				const a = i * dims + d,
					b = j * dims + d;
				// Only the template's required observations contribute; absence on both sides is not evidence.
				if (rm && !rm[b]) continue;
				if ((d === 130 || d === 131) && options.referenceFaceOptional?.[j] && qm && !qm[a]) continue;
				if (options.visibleHandsOnly && d < 130 && qm && !qm[a]) continue;
				const delta =
					qm && !qm[a]
						? penalty
						: Math.min(Math.abs(query[a] - reference[b]), DELTA_CLIP);
				sum += delta * delta;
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
/** Non-signing frames needed (at ~4.6 fps, about 0.9 s) before two excursions count as separate repetitions. */
const MIN_REST_GAP = 4;

/** True when at least a tenth of the frames show a wrist below the seated frame (hands hanging at rest). */
export function hasRestPose(clip: NormalizedClip): boolean {
 let rest = 0;
 for (let t = 0; t < clip.frames; t++)
  for (const h of [0, 1]) {
   const i = t * 134 + 126 + h * 2 + 1;
   if (clip.mask[i] && clip.features[i] >= REST_WRIST_Y) { rest++; break; }
  }
 return rest >= clip.frames * .1;
}

/** Inclusive frame windows of the reference in which the hands are in signing space; null when it needs no cropping. */
export function signingWindows(reference: NormalizedClip): [number, number][] | null {
 const n = reference.frames;
 const state = Array.from({ length: n }, (_, t) => {
  let seen = false;
  for (const h of [0, 1]) {
   const i = t * 134 + 126 + h * 2 + 1;
   if (reference.mask[i]) { if (reference.features[i] < REST_WRIST_Y) return "view"; seen = true; }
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


/** Wider distance tolerance and partial credit; capture/identity caps are applied separately. */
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
function motionAgreement(q: NormalizedClip, r: NormalizedClip): number {
 let dot = 0, qnorm = 0, rnorm = 0;
 for (let d = 0; d < 130; d++) {
  let qa = 0, ra = 0, count = 0;
  for (let t = 0; t < q.frames; t++) {
   const i = t * 134 + d;
   if (q.mask[i] && r.mask[i]) { qa += q.features[i]; ra += r.features[i]; count++; }
  }
  qa /= Math.max(1, count); ra /= Math.max(1, count);
  for (let t = 0; t < q.frames; t++) {
   const i = t * 134 + d;
   if (q.mask[i] && r.mask[i]) {
    const a = q.features[i] - qa, b = r.features[i] - ra;
    dot += a * b; qnorm += a * a; rnorm += b * b;
   }
  }
 }
 return qnorm > 1e-20 && rnorm > 1e-20 ? dot / Math.sqrt(qnorm * rnorm) : 0;
}

function repairHandGaps(query: NormalizedClip): NormalizedClip {
 const features = query.features.slice(), mask = query.mask.slice();
 const limit = Math.max(600, query.capture.durationMs * .25);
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
   for(const h of [0,1]) features[t*134+132+h] = mask[t*134+h*63+27] ? .4 : 0;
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
 for(let t=0;t<q.frames;t++)for(const i of [...Array.from({length:42},(_,j)=>t*134+Math.floor(j/21)*63+(j%21)*3),t*134+126,t*134+128]){
  const x=q.features[i],y=q.features[i+1];q.features[i]=x*c-y*sn;q.features[i+1]=x*sn+y*c;
 }
 return {query:q,reference:r};
}

export function measureComponents(query: NormalizedClip, reference: NormalizedClip) {
 const pair=comparisonFrame(query,reference),q=pair.query,r=pair.reference;
 const distance=(start:number,end:number)=>{
  const mask=r.mask.map((v,i)=>i%134>=start&&i%134<end?v:Number(i%134>=132));
  return dtwDistance(q.features,r.features,{frames:q.frames,maxRun:DEFAULT_MAX_RUN,queryMask:q.mask,referenceMask:mask});
 };
 const handShape=Math.exp(-distance(0,126)/.2), pathShape=Math.exp(-distance(126,130)/.3);
 const speedRatio=query.capture.durationMs/reference.capture.durationMs;
 const tempo=Math.exp(-Math.abs(Math.log(speedRatio))*.35);
 let totalPresent=0,totalRequired=0;
 const visibility=[0,1].map(h=>{let present=0,required=0;for(let t=0;t<q.frames;t++){if(r.mask[t*134+h*63+27]){required++;if(q.mask[t*134+h*63+27])present++;}}totalPresent+=present;totalRequired+=required;return required?present/required:1;});
 const edge=(t:number)=>{let sum=0,n=0;for(let d=0;d<130;d++){const i=t*134+d;if(q.mask[i]&&r.mask[i]){sum+=(q.features[i]-r.features[i])**2;n++;}}return n?Math.exp(-Math.sqrt(sum/n)/DEFAULT_SCORE_SCALE):0;};
 let height=0,size=0,n=0;
 for(let t=0;t<query.frames;t++)for(const h of [0,1]){const i=t*134+126+h*2;if(query.mask[i]&&reference.mask[i]){height+=query.features[i+1]-reference.features[i+1];size+=Math.hypot(query.features[i],query.features[i+1])-Math.hypot(reference.features[i],reference.features[i+1]);n++;}}
 return {handShape:Number.isFinite(handShape)?handShape:0,pathShape:Number.isFinite(pathShape)?pathShape:0,tempo,speedRatio,visibility:Math.min(...visibility),scoringVisibility:totalRequired?totalPresent/totalRequired:0,missingHand:visibility[0]<.5?"left" as const:visibility[1]<.5?"right" as const:undefined,start:edge(0),end:edge(q.frames-1),heightOffset:n&&query.capture.poseCoverage>=.8?height/n/.65:undefined,sizeOffset:n&&query.capture.poseCoverage>=.8?size/n/.65:undefined};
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
	// Compare like with like: a seated learner never shows the rest poses, so the reference's rest frames are not required.
	// An attempt that shows rest poses, or is as long as the whole template, keeps the uncropped reference exactly as before.
	const windows = hasRestPose(query) || query.capture.durationMs >= .8 * reference.capture.durationMs ? null : signingWindows(reference);
	if (!windows?.length) return scoreAgainst(query, reference, template, options, scale, run);
	// One repetition or the whole span: the attempt follows the best-matching one.
	let best: MatchResult | undefined;
	for (const window of windows) {
		const still = windowMotion(reference, window[0], window[1]) < STILL_WINDOW_MOTION;
		const current = scoreAgainst(query, cropReference(reference, window), template, options, scale, run, MIN_CROPPED_JOINT_EVIDENCE, still ? STILL_WINDOW_MIN_SHAPE : 0);
		if (!best || current.score > best.score) best = current;
	}
	return best!;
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
): MatchResult {
	const pair = comparisonFrame(query, reference);
	const scoringQuery = pair.query, scoringReference = pair.reference;
	const repaired = repairHandGaps(scoringQuery);
	const rawDistance = dtwDistance(scoringQuery.features, scoringReference.features, {frames: query.frames, band: options.band, maxRun: run, missingPenalty: options.missingPenalty, queryMask: scoringQuery.mask, referenceMask: scoringReference.mask, referenceFaceOptional: Array.from({length: reference.frames}, (_, t) => referenceHandNearFace(reference, t))});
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
	const { quality, reasons } = assessQuality(
		query,
		reference,
		template,
		options.quality,
	);
	// Identity evidence always uses original observations, never repaired coordinates.
	const components = measureComponents(query, reference);
	// Preserve start/end evidence after removing framing offsets: similar fingers alone are insufficient.
	if (Math.min(components.start, components.end) < .75) quality.scoreCap = Math.min(quality.scoreCap ?? 1, .69);
	// Only garbage (almost no hand-shape agreement) is capped; everything else is scored by shape/path/tempo.
	if (components.handShape < .2) quality.scoreCap = Math.min(quality.scoreCap ?? 1, .49);
	// Shape and path must both carry evidence: one strong component cannot lift an attempt that matches neither (stricter against a cropped reference).
	if (components.handShape < shapeFloor) quality.scoreCap = Math.min(quality.scoreCap ?? 1, .49);
	if (Math.sqrt(components.handShape * components.pathShape) < joint) quality.scoreCap = Math.min(quality.scoreCap ?? 1, .49);
	const raw = result(rawDistance, quality, [], scale, query.capture.durationMs < 1000 && query.capture.durationMs < 0.75 * reference.capture.durationMs);
	if (!Number.isFinite(distance)) {
		reasons.push("INVALID_DISTANCE");
		quality.usable = false;
	}
	// Missing whole hands earn feedback, never a pass; visible palms cannot hide absent fingers.
 if (components.visibility < .5) quality.scoreCap = Math.min(quality.scoreCap ?? 1, .49);
 const finalScore = Number.isFinite(distance) && quality.coverage > 0 && !reasons.includes("HAND_COVERAGE")
  ? Math.min(quality.scoreCap ?? 1, componentScore(components, scale)) : 0;
 return {
  score: finalScore, distance: quality.coverage === 0 ? Infinity : distance, quality, reasons, components,
  passed: threshold => quality.usable && reasons.length === 0 && Number.isFinite(distance) &&
   Number.isFinite(threshold) && threshold >= 0 && threshold <= 1 && finalScore >= threshold,
 };
}
