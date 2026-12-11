import { adaptD1Template, decodeTemplate, matchSign } from "../matcher.ts";
import type {
	D1Template,
	LandmarkFrame,
	MatchOptions,
	MatchQuality,
	SignTemplate,
	TemplateReview,
} from "../types.ts";
import { recordingDurationMs, type RecordingPreference } from "./duration.ts";
import { ActiveSpan } from "./active-span.ts";
import {
	abortError,
	createInferenceBitmap,
	CameraSession,
	LandmarkWorker,
	type CameraSessionOptions,
} from "./camera-session.ts";
import { extractClip } from "./extractor.ts";
import type { DetectorReady, LoadProgress } from "./landmark-worker.ts";

export { ActiveSpan } from "./active-span.ts";
export { CameraSession } from "./camera-session.ts";
export type { CameraState } from "./camera-session.ts";
export { extractClip, toLandmarkFrame } from "./extractor.ts";
export type { ExtractedClip } from "./extractor.ts";
export type { DetectorReady, LoadProgress } from "./landmark-worker.ts";

export interface AttemptResult {
 components?: import("../types.ts").AttemptComponents;
 previousComponents?: import("../types.ts").AttemptComponents;
 adviceVariant?: number;
	score: number;
	quality: MatchQuality;
	reasons: string[];
	durationMs: number;
}
export interface AttemptOptions {
	signal?: AbortSignal;
	previewSession?: CameraSession;
	durationPreference?: RecordingPreference;
	customDurationMs?: number;
	/** Required for packed D1 assets: extraction does not imply linguistic review. */
	review?: TemplateReview;
	match?: MatchOptions;
}
export interface CaptureOptions extends CameraSessionOptions {
	onRecordingStart?: () => void;
	/** Every detected frame while recording; for UI feedback only. */
	onLiveFrame?: (frame: LandmarkFrame) => void;
	onProgress?: (progress: LoadProgress) => void;
	onDetectorReady?: (ready: DetectorReady) => void;
}
export type AttemptTemplate = string | SignTemplate | D1Template;

function unscorable(reasons: string[], durationMs: number): AttemptResult {
	return {
		score: 0,
		quality: {
			usable: false,
			coverage: 0,
			poseCoverage: 0,
			fps: 0,
			durationMs,
			motion: 0,
			referenceMotion: 0,
		},
		reasons,
		durationMs,
	};
}

export async function loadTemplate(
	input: AttemptTemplate,
	options: AttemptOptions,
	signal: AbortSignal,
): Promise<SignTemplate> {
	let value: SignTemplate | D1Template;
	if (typeof input === "string") {
		const url = new URL(input, window.location.origin);
		if (url.origin !== window.location.origin || url.username || url.password)
			throw new Error("TEMPLATE_SAME_ORIGIN_REQUIRED");
		let response: Response;
		try {
			response = await fetch(url, {
				signal,
				credentials: "same-origin",
				redirect: "error",
				cache: "force-cache",
			});
		} catch (cause) {
			signal.throwIfAborted();
			throw new Error("TEMPLATE_FETCH_FAILED", { cause });
		}
		if (!response.ok || !response.body) throw new Error("TEMPLATE_UNAVAILABLE");
		const reader = response.body.getReader();
		let length = 0;
		const chunks: Uint8Array[] = [];
		try {
			for (;;) {
				const chunk = await reader.read();
				if (chunk.done) break;
				length += chunk.value.length;
				if (length > 256 * 1024) throw new Error("TEMPLATE_TOO_LARGE");
				chunks.push(chunk.value);
			}
		} catch (cause) {
			signal.throwIfAborted();
			if (cause instanceof Error && cause.message === "TEMPLATE_TOO_LARGE")
				throw cause;
			throw new Error("TEMPLATE_FETCH_FAILED", { cause });
		} finally {
			await reader.cancel().catch(() => {});
			reader.releaseLock();
		}
		const bytes = new Uint8Array(length);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.length;
		}
		try {
			value = JSON.parse(new TextDecoder().decode(bytes));
		} catch (cause) {
			throw new Error("TEMPLATE_PARSE_FAILED", { cause });
		}
	} else value = input;
	try {
		if (
			value &&
			typeof value.features === "object" &&
			value.features !== null &&
			"encoding" in value.features
		) {
			if (!options.review) throw new Error("TEMPLATE_REVIEW_REQUIRED");
			const template = await adaptD1Template(
				value as D1Template,
				options.review,
			);
			signal.throwIfAborted();
			return template;
		}
		decodeTemplate(value as SignTemplate);
		signal.throwIfAborted();
		return value as SignTemplate;
	} catch (cause) {
		signal.throwIfAborted();
		if (cause instanceof Error && cause.message === "TEMPLATE_REVIEW_REQUIRED")
			throw cause;
		throw new Error("TEMPLATE_PARSE_FAILED", { cause });
	}
}

// Keep one warmed detector for this document across words; sessions release camera streams after each attempt.
let sharedDetector:
	| { worker: LandmarkWorker; ready: Promise<DetectorReady> }
	| undefined;
function retainDetector(onProgress?: (progress: LoadProgress) => void) {
	if (!sharedDetector) {
		const worker = new LandmarkWorker({ onProgress });
		const ready = worker.initialize().catch((error) => {
			worker.dispose();
			if (sharedDetector?.worker === worker) sharedDetector = undefined;
			throw error;
		});
		sharedDetector = { worker, ready };
	}
	sharedDetector.worker.setProgress(onProgress);
	return sharedDetector;
}
export function clearPracticeModelCache() {
	sharedDetector?.worker.dispose();
	sharedDetector = undefined;
}
/** UI owns countdown and server persistence. Bind account lifetime signal and call dispose on unmount. */
export function createPracticeCapture(options: CaptureOptions) {
	let running = false;
	let current: AbortController | undefined;
	let camera: CameraSession | undefined;
	let closed = false;
	const preparationAbort = new AbortController();
	let warming: Promise<void> | undefined;
	let prepared:
		| { input: AttemptTemplate; promise: Promise<SignTemplate> }
		| undefined;
	const prepare = (input: AttemptTemplate, attempt: AttemptOptions = {}) => {
		if (closed || options.signal?.aborted) return Promise.reject(abortError());
		if (prepared?.input === input) return prepared.promise;
		const promise = loadTemplate(
			input,
			attempt,
			AbortSignal.any([
				preparationAbort.signal,
				...(attempt.signal ? [attempt.signal] : []),
				...(options.signal ? [options.signal] : []),
			]),
		).then(async (template) => {
			if (!template.quality.usable) throw new Error("TEMPLATE_UNUSABLE");
			if (closed || options.signal?.aborted) throw abortError();
			const detector = retainDetector(options.onProgress);
			const ready = await detector.ready;
			if (closed || options.signal?.aborted) throw abortError();
			options.onDetectorReady?.(ready);
			return template;
		});
		prepared = { input, promise };
		return promise;
	};
	const warmPreview = () => {
		if (warming) return warming;
		warming = (async () => {
			if (closed || options.signal?.aborted) throw abortError();
			const detector = retainDetector(options.onProgress);
			await detector.ready;
			await detector.worker.whenIdle();
			if (closed || options.signal?.aborted) throw abortError();
			const bitmap = await (options.createBitmap ?? createInferenceBitmap)(
				options.video,
			);
			try {
				await detector.worker
					.detect(bitmap, performance.now())
					.catch((error) => {
						clearPracticeModelCache();
						throw error;
					});
			} finally {
				bitmap.close();
			}
		})().finally(() => {
			warming = undefined;
		});
		return warming;
	};
	const cancel = () => {
		current?.abort();
		camera?.stop();
	};
	return {
		cancel,
		prepare,
		warmPreview,
		dispose() {
			closed = true;
			preparationAbort.abort();
			sharedDetector?.worker.setProgress(undefined);
			cancel();
			camera?.dispose();
		},
		async startAttempt(
			input: AttemptTemplate,
			attempt: AttemptOptions = {},
		): Promise<AttemptResult> {
			if (closed || options.signal?.aborted || attempt.signal?.aborted)
				throw abortError();
			if (running) throw new Error("ATTEMPT_ALREADY_RUNNING");
			running = true;
			current = new AbortController();
			const controller = current;
			const cancelAttempt = () => controller.abort();
			const document = options.document ?? globalThis.document;
			const window = options.window ?? globalThis.window;
			const visibility = () => {
				if (document?.hidden) controller.abort();
			};
			document?.addEventListener("visibilitychange", visibility);
			window?.addEventListener("pagehide", cancelAttempt);
			options.signal?.addEventListener("abort", cancelAttempt, { once: true });
			attempt.signal?.addEventListener("abort", cancelAttempt, { once: true });
			let span: ActiveSpan | undefined;
			let worker: LandmarkWorker | undefined;
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				if (document?.hidden) throw abortError();
				const template = await prepare(input, {
					...attempt,
					signal: controller.signal,
				});
				await warming;
				controller.signal.throwIfAborted();
				if (!template.quality.usable) throw new Error("TEMPLATE_UNUSABLE");
				camera =
					attempt.previewSession ??
					new CameraSession({ ...options, signal: controller.signal });
				if (!attempt.previewSession) await camera.open();
				const session = camera;
				const cameraSignal = session.signal;
				if (!cameraSignal || cameraSignal.aborted) throw abortError();
				cameraSignal.addEventListener("abort", cancelAttempt, { once: true });
				worker = retainDetector(options.onProgress).worker;
				const detector = worker;
				await sharedDetector?.ready;
				controller.signal.throwIfAborted();
				const templateDuration =
					template.timestampsMs[template.frames - 1] - template.timestampsMs[0];
				const active = new ActiveSpan(
					template.motion,
					Math.min(3500, templateDuration * 0.6),
				);
				span = active;
				let started = false,
					timedOut = false,
					aspect = 0;
				const stopAtDeadline = () => {
					timedOut = true;
					session.stop();
				};
				timer = setTimeout(stopAtDeadline, 8000);
				try {
					options.onState?.("recording");
					await session.record(async (bitmap, timestamp) => {
						const ratio = bitmap.width / bitmap.height;
						if (aspect && Math.abs(ratio - aspect) > 0.001)
							throw new Error("CAMERA_ORIENTATION_CHANGED");
						aspect = ratio;
						const frame = await detector
							.detect(bitmap, timestamp)
							.catch((error) => {
								clearPracticeModelCache();
								throw error;
							});
						if (
							timedOut || closed || controller.signal.aborted ||
							cameraSignal.aborted || current !== controller
						) return true;
						if (!started && frame.hands.some((hand) => hand?.length === 21)) {
							started = true;
							clearTimeout(timer);
							timer = setTimeout(
								stopAtDeadline,
								recordingDurationMs(templateDuration, attempt.durationPreference, attempt.customDurationMs),
							);
							options.onRecordingStart?.();
						}
						options.onLiveFrame?.(frame);
						return active.push(frame, aspect);
					});
				} catch (error) {
					if (!timedOut) throw error;
				}
				clearTimeout(timer);
				timer = undefined;
				const selected = active.finish();
				active.clear();
				if (options.signal?.aborted || attempt.signal?.aborted)
					throw abortError();
				if (selected.reasons.length)
					return unscorable(selected.reasons, selected.durationMs);
				let clip: ReturnType<typeof extractClip>;
				try {
					clip = extractClip(
						selected.frames,
						aspect,
						template.dominantHand,
						template.frames,
					);
				} catch (error) {
					if (
						error instanceof Error &&
						["NO_USABLE_POSE", "NO_USABLE_HANDS"].includes(error.message)
					)
						return unscorable([error.message], selected.durationMs);
					throw error;
				}
				// Interpolated coordinates retain parity but cannot count as observed quality evidence.
				const result = matchSign(
					{ ...clip, mask: clip.observedMask },
					template,
					attempt.match,
				);
				return {
					components: result.components,
					score: result.score,
					quality: result.quality,
					reasons: result.reasons,
					durationMs: selected.durationMs,
				};
			} finally {
				if (timer) clearTimeout(timer);
				camera?.dispose();
				camera = undefined;
				controller.abort();
				span?.clear();
				document?.removeEventListener("visibilitychange", visibility);
				window?.removeEventListener("pagehide", cancelAttempt);
				options.signal?.removeEventListener("abort", cancelAttempt);
				attempt.signal?.removeEventListener("abort", cancelAttempt);
				current = undefined;
				running = false;
			}
		},
	};
}

/** Convenience for a single attempt; repeated UI attempts should use createPracticeCapture. */
export async function startAttempt(
	template: AttemptTemplate,
	options: CaptureOptions & AttemptOptions,
): Promise<AttemptResult> {
	const capture = createPracticeCapture(options);
	try {
		return await capture.startAttempt(template, options);
	} finally {
		capture.dispose();
	}
}
