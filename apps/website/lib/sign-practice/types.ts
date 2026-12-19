export const FEATURE_SCHEMA = "signvoice-hands-pose-134-v1";
export const FEATURE_DIMENSIONS = 134;
export const DEFAULT_RESAMPLE_FRAMES = 48;
export const MAX_FRAMES = 128;

export type Hand = "left" | "right";
export interface LandmarkFrame {
	timestampMs: number;
	/** Anatomical left/right slots, never image-left/image-right. XYZ image coordinates. */
	hands: (number[][] | null)[];
	/** MediaPipe pose XYZ + visibility; image z is not mixed with hand z. */
	pose: number[][];
}
export interface LandmarkClip {
	frames: LandmarkFrame[];
	fps: number;
	aspect: number;
	/** Pixel coordinates are reflected; CSS preview reflection does not set this. */
	mirrored: boolean;
	dominantHand: Hand;
}
export interface NormalizeOptions {
	frames?: number;
	correctMirror?: boolean;
	targetDominantHand?: Hand;
	adaptDominantHand?: boolean;
	allowMirror?: boolean;
}
export interface CaptureQuality {
	invalid: boolean;
	sourceFrames: number;
	durationMs: number;
	fps: number;
	poseCoverage: number;
	maxHandGapMs: [number, number];
}
export interface NormalizedClip {
	/** Median palm length in wrist coordinates, when available from capture. */
	wristPalm?: number;
	/** All wrists share shoulder coordinates, including short pose dropouts. */
	shoulderAnchored?: boolean;
	/** Hand coordinates include short bridges. Channels 132 and 133 retain detector presence. */
	bridgedHands?: boolean;
	bridgeCredit?: number;
	frames: number;
	dimensions: number;
	fps: number;
	features: Float64Array;
	/** One bit per feature. Missing coordinates remain NaN and never become zero observations. */
	mask: Uint8Array;
	timestampsMs: Float64Array;
	mirrored: boolean;
	dominantHand: Hand;
	dominantHandAdapted: boolean;
	capture: CaptureQuality;
}
/** JSON envelope; features are signed int16 values, dequantized as value * scale. */
export interface SignTemplate {
	version: 1;
	featureSchema: typeof FEATURE_SCHEMA;
	frames: number;
	dimensions: 134;
	fps: number;
	scale: number;
	features: ArrayLike<number>;
	mask: ArrayLike<number>;
	timestampsMs: ArrayLike<number>;
	mirrored: boolean;
	dominantHand: Hand;
	allowMirror: boolean;
	motion: "static" | "dynamic";
	quality: { usable: boolean };
}
export interface D1Template {
	version: 1;
	featureSchema: typeof FEATURE_SCHEMA;
	frames: number;
	dimensions: 134;
	fps: number;
	timestampsMs: number[];
	features: {
		encoding: "gzip-base64-int16-le";
		scale: number;
		count: number;
		data: string;
	};
	mask: { encoding: "base64-bitset-lsb0"; count: number; data: string };
	observedMask: { encoding: "base64-bitset-lsb0"; count: number; data: string };
	quality: { qcFlags: string[]; quantizationClippedValues: number };
	allowMirror: boolean;
}
/** D1 cannot infer these linguistic/review decisions from extraction success. */
export interface TemplateReview {
	dominantHand: Hand;
	motion: "static" | "dynamic";
	reviewed: boolean;
	/** Backend published this template under an allowed status; does not imply manual QC. */
	policyAllowed?: boolean;
}
export interface QualityPolicy {
	minCoverage: number;
	minPoseCoverage: number;
	minFps: number;
	minDurationMs: number;
	minSourceFrames: number;
	maxGapMs: number;
	minMotion: number;
	minMotionRatio: number;
	minPhaseCoverage: number;
	minDirectionCosine: number;
}
export interface MatchQuality {
	scoreCap?: number;
	/** Local diagnostics only; never included in attempt/report payloads. */
	penaltyFactor?: number;
	penalties?: string[];
	usable: boolean;
	coverage: number;
	poseCoverage: number;
	fps: number;
	durationMs: number;
	motion: number;
	referenceMotion: number;
}
export interface MatchOptions {
	band?: number;
	maxRun?: number;
	scoreScale?: number;
	missingPenalty?: number;
	quality?: Partial<QualityPolicy>;
}
export interface AttemptComponents {
 handShape: number; pathShape: number; tempo: number;
 /** Duration of attempt / duration of template; below one means faster. */
 speedRatio: number; visibility: number; missingHand?: Hand;
 /** Reference-duration weighted observations for feedback; weakest-hand visibility still gates passing. */
 scoringVisibility?: number;
 start: number; end: number; heightOffset?: number; sizeOffset?: number;
 lighting?: number;
}
export interface MatchResult {
 components?: AttemptComponents;
	score: number;
	distance: number;
	quality: MatchQuality;
	reasons: string[];
	passed(threshold: number): boolean;
}
