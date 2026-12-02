import { adaptD1Template, decodeTemplate, matchSign } from "../matcher.ts";
import type {
	D1Template,
	MatchOptions,
	MatchQuality,
	SignTemplate,
	TemplateReview,
} from "../types.ts";
import { ActiveSpan } from "./active-span.ts";
import {
	abortError,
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
	score: number;
	quality: MatchQuality;
	reasons: string[];
	durationMs: number;
}
export interface AttemptOptions {
	signal?: AbortSignal;
	/** Required for packed D1 assets: extraction does not imply linguistic review. */
	review?: TemplateReview;
	match?: MatchOptions;
}
export interface CaptureOptions extends CameraSessionOptions {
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

/** UI owns countdown and server persistence. Bind account lifetime signal and call dispose on unmount. */
export function createPracticeCapture(options: CaptureOptions) {
	let running = false;
	let current: AbortController | undefined;
	let camera: CameraSession | undefined;
	let closed = false;
	const cancel = () => {
		current?.abort();
		camera?.stop();
	};
	return {
		cancel,
		dispose() {
			closed = true;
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
			const span = new ActiveSpan();
			let worker: LandmarkWorker | undefined;
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				if (document?.hidden) throw abortError();
				const template = await loadTemplate(input, attempt, controller.signal);
				if (!template.quality.usable) throw new Error("TEMPLATE_UNUSABLE");
				camera = new CameraSession({ ...options, signal: controller.signal });
				await camera.open();
				const cameraSignal = camera.signal;
				if (!cameraSignal || cameraSignal.aborted) throw abortError();
				cameraSignal.addEventListener("abort", cancelAttempt, { once: true });
				worker = new LandmarkWorker({
					signal: controller.signal,
					onProgress: options.onProgress,
				});
				const detector = worker;
				const ready = await detector.initialize();
				options.onDetectorReady?.(ready);
				controller.signal.throwIfAborted();
				const active =
					template.motion === "static" ? new ActiveSpan("static") : span;
				let timedOut = false,
					aspect = 0;
				timer = setTimeout(() => {
					timedOut = true;
					camera?.stop();
				}, 12_000);
				try {
					await camera.record(async (bitmap, timestamp) => {
						const ratio = bitmap.width / bitmap.height;
						if (aspect && Math.abs(ratio - aspect) > 0.001)
							throw new Error("CAMERA_ORIENTATION_CHANGED");
						aspect = ratio;
						const frame = await detector.detect(bitmap, timestamp);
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
					score: result.score,
					quality: result.quality,
					reasons: result.reasons,
					durationMs: selected.durationMs,
				};
			} finally {
				if (timer) clearTimeout(timer);
				worker?.dispose();
				camera?.dispose();
				camera = undefined;
				controller.abort();
				span.clear();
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
