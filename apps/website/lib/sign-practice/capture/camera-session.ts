import { acquireCamera, releaseCamera } from "../../camera-access.ts";
import type { LandmarkFrame } from "../types.ts";
import type {
	DetectorReady,
	LoadProgress,
	WorkerReply as Reply,
	WorkerRequest as Request,
} from "./landmark-worker.ts";
export type CameraState =
	| "idle"
	| "requesting"
	| "denied"
	| "unsupported"
	| "ready"
	| "recording"
	| "error";
export interface CameraSessionOptions {
	video: HTMLVideoElement;
	/** Opt-in capture preferences; existing practice pages keep their defaults. */
	videoConstraints?: MediaTrackConstraints;
	minimizeZoom?: boolean;
	/** Abort when the account expires/logs out; dispose on component unmount. */
	signal?: AbortSignal;
	onState?: (state: CameraState, reason?: string) => void;
	getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
	document?: Pick<
		Document,
		"hidden" | "addEventListener" | "removeEventListener"
	>;
	window?: Pick<Window, "addEventListener" | "removeEventListener">;
	createBitmap?: (video: HTMLVideoElement) => Promise<ImageBitmap>;
}
export function abortError() {
	return new DOMException("Camera attempt cancelled", "AbortError");
}

export function createInferenceBitmap(video: HTMLVideoElement): Promise<ImageBitmap> {
	const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
	return createImageBitmap(video, {
		resizeWidth: Math.round(video.videoWidth * scale),
		resizeHeight: Math.round(video.videoHeight * scale),
		resizeQuality: "low",
	});
}

function cancellable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise((resolve, reject) => {
		const cancel = () => reject(abortError());
		signal.addEventListener("abort", cancel, { once: true });
		if (signal.aborted) cancel();
		promise
			.then(resolve, reject)
			.finally(() => signal.removeEventListener("abort", cancel));
	});
}

export class CameraSession {
	state: CameraState = "idle";
	private options: CameraSessionOptions;
	private stream?: MediaStream;
	private current?: AbortController;
	private closed = false;
	private document?: CameraSessionOptions["document"];
	private window?: CameraSessionOptions["window"];
	private hidden = () => {
		if (this.document?.hidden) this.stop();
	};
	private leave = () => this.stop();
	constructor(options: CameraSessionOptions) {
		this.options = options;
		this.document = options.document ?? globalThis.document;
		this.window = options.window ?? globalThis.window;
		this.document?.addEventListener("visibilitychange", this.hidden);
		this.window?.addEventListener("pagehide", this.leave);
		options.signal?.addEventListener("abort", this.leave);
	}
	private setState(state: CameraState, reason?: string) {
		this.state = state;
		this.options.onState?.(state, reason);
	}
	get signal() {
		return this.current?.signal;
	}
	async open(): Promise<void> {
		this.stop();
		if (this.closed || this.options.signal?.aborted || this.document?.hidden)
			throw abortError();
		const getMedia =
			this.options.getUserMedia ??
			(globalThis.isSecureContext &&
				globalThis.navigator?.mediaDevices?.getUserMedia.bind(
					navigator.mediaDevices,
				));
		if (!getMedia) {
			this.setState("unsupported", "CAMERA_UNSUPPORTED_HTTPS_REQUIRED");
			throw new Error("CAMERA_UNSUPPORTED_HTTPS_REQUIRED");
		}
		const controller = new AbortController();
		this.current = controller;
		this.setState("requesting");
		try {
			const permission = acquireCamera(getMedia, {
				audio: false,
				video: {
					width: { ideal: 1280 },
					height: { ideal: 720 },
					aspectRatio: { ideal: 16 / 9 },
					facingMode: { ideal: "user" },
					frameRate: { ideal: 30, max: 30 },
					...this.options.videoConstraints,
				},
			}, controller.signal).catch(error => {
				const deviceId = this.options.videoConstraints?.deviceId;
				if (!deviceId || !["OverconstrainedError", "ConstraintNotSatisfiedError"].includes(error?.name)) throw error;
				// Relax framing without silently switching away from the chosen camera.
				return acquireCamera(getMedia, { audio: false, video: { deviceId } }, controller.signal);
			}).then((stream) => {
				if (controller.signal.aborted) {
					releaseCamera(stream);
					throw abortError();
				}
				return stream;
			});
			const stream = await cancellable(permission, controller.signal);
			if (controller.signal.aborted || this.document?.hidden) {
				releaseCamera(stream);
				throw abortError();
			}
			this.stream = stream;
			const track = stream.getVideoTracks()[0];
			if (!track || track.readyState === "ended")
				throw new Error("CAMERA_DISCONNECTED");
			if (this.options.minimizeZoom) {
				try {
					const zoom = (track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number } })?.zoom;
					if (zoom && Number.isFinite(zoom.min)) await cancellable(track.applyConstraints({ advanced: [{ zoom: zoom.min } as MediaTrackConstraintSet] }), controller.signal);
				} catch { /* Some drivers expose zoom but cannot apply it. */ }
				if (controller.signal.aborted) throw abortError();
			}
			track.addEventListener("ended", this.leave, {
				once: true,
				signal: controller.signal,
			});
			const video = this.options.video;
			video.muted = true;
			video.playsInline = true;
			video.srcObject = stream;
			await cancellable(video.play(), controller.signal);
			if (controller.signal.aborted) throw abortError();
			this.setState("ready");
		} catch (error) {
			if (controller.signal.aborted) throw abortError();
			this.stop();
			this.setState(
				error instanceof Error &&
					error.name === "NotAllowedError"
					? "denied"
					: "error",
				error instanceof Error ? error.message : "CAMERA_ERROR",
			);
			throw error;
		}
	}
	/** One bitmap/inference in flight; a busy detector drops incoming frames, never queues pixels. */
	record(
		process: (frame: ImageBitmap, timestampMs: number) => Promise<boolean>,
	): Promise<void> {
		if (this.state !== "ready" || !this.current)
			return Promise.reject(new Error("CAMERA_NOT_READY"));
		const signal = this.current.signal,
			video = this.options.video;
		this.setState("recording");
		return new Promise((resolve, reject) => {
			let callback = 0,
				busy = false,
				finished = false,
				last = -Infinity,
				mediaTime = -1;
			const nativeFrames =
				typeof video.requestVideoFrameCallback === "function";
			const cleanup = () => {
				finished = true;
				if (nativeFrames) video.cancelVideoFrameCallback(callback);
				else clearTimeout(callback);
				signal.removeEventListener("abort", cancel);
			};
			const cancel = () => {
				cleanup();
				reject(abortError());
			};
			const schedule = () => {
				callback = nativeFrames
					? video.requestVideoFrameCallback(tick)
					: Number(setTimeout(() => tick(performance.now()), 16));
			};
			const tick = (now: number) => {
				if (finished) return;
				schedule();
				if (
					busy ||
					now - last < 60 ||
					video.readyState < 2 ||
					!video.videoWidth ||
					(!nativeFrames && mediaTime === video.currentTime)
				)
					return;
				last = now;
				mediaTime = video.currentTime;
				busy = true;
				const bitmap = this.options.createBitmap ?? createInferenceBitmap;
				void (async () => {
					let frame: ImageBitmap | undefined;
					try {
						frame = await bitmap(video);
						if (finished || signal.aborted) return;
						const done = await process(frame, now);
						if (!finished && done) {
							cleanup();
							this.setState("ready");
							resolve();
						}
					} catch (error) {
						if (!finished) {
							cleanup();
							this.stop();
							this.setState("error", "FRAME_PROCESSING_FAILED");
							reject(error);
						}
					} finally {
						frame?.close();
						busy = false;
					}
				})();
			};
			signal.addEventListener("abort", cancel, { once: true });
			if (signal.aborted) cancel();
			else schedule();
		});
	}
	stop() {
		this.current?.abort();
		this.current = undefined;
		releaseCamera(this.stream, this.options.video);
		this.stream = undefined;
		if (this.state !== "idle") this.setState("idle");
	}
	dispose() {
		this.stop();
		this.closed = true;
		this.document?.removeEventListener("visibilitychange", this.hidden);
		this.window?.removeEventListener("pagehide", this.leave);
		this.options.signal?.removeEventListener("abort", this.leave);
	}
}

/** Only model/WASM GETs leave this worker; transferred pixels are closed after inference. */
export class LandmarkWorker {
	private worker: Worker;
	private id = 0;
	private pending = new Map<
		number,
		{
			resolve: (reply: Reply) => void;
			reject: (error: Error) => void;
			timer: ReturnType<typeof setTimeout>;
		}
	>();
	private busy = false;
	private idle = Promise.resolve();
	private resolveIdle?: () => void;
	private closed = false;
	private signal?: AbortSignal;
	private progress?: (progress: LoadProgress) => void;
	private abort = () => this.dispose();
	constructor(
		options: {
			signal?: AbortSignal;
			onProgress?: (progress: LoadProgress) => void;
			worker?: Worker;
		} = {},
	) {
		this.worker =
			options.worker ??
			new Worker(new URL("./landmark-worker.ts", import.meta.url));
		this.progress = options.onProgress;
		this.signal = options.signal;
		this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
			if (this.closed) return;
			if (data.type === "progress") {
				this.progress?.(data.progress);
				return;
			}
			const pending = this.pending.get(data.id);
			if (!pending) return;
			clearTimeout(pending.timer);
			this.pending.delete(data.id);
			if (data.type === "error") pending.reject(new Error(data.reason));
			else pending.resolve(data);
		};
		this.worker.onerror = () =>
			this.fail(new Error("WORKER_WASM_OR_CSP_FAILED"));
		this.worker.onmessageerror = () =>
			this.fail(new Error("WORKER_MESSAGE_FAILED"));
		this.signal?.addEventListener("abort", this.abort, { once: true });
		if (this.signal?.aborted) this.dispose();
	}
	private request(
		message: Request,
		transfer: Transferable[] = [],
		timeout = 90_000,
	): Promise<Reply> {
		if (this.closed) return Promise.reject(abortError());
		return new Promise((resolve, reject) => {
			const timer = setTimeout(
				() => this.fail(new Error("DETECTOR_TIMEOUT")),
				timeout,
			);
			this.pending.set(message.id, { resolve, reject, timer });
			try {
				this.worker.postMessage(message, transfer);
			} catch {
				this.fail(new Error("WORKER_TRANSFER_FAILED"));
			}
		});
	}
	whenIdle(): Promise<void> { return this.idle; }
	setProgress(onProgress?: (progress: LoadProgress) => void) {
		this.progress = onProgress;
	}
	async initialize(): Promise<DetectorReady> {
		const reply = await this.request({ id: ++this.id, type: "init" });
		if (reply.type !== "ready") throw new Error("DETECTOR_NOT_READY");
		return reply.ready;
	}
	async detect(
		frame: ImageBitmap,
		timestampMs: number,
	): Promise<LandmarkFrame> {
		if (this.busy || this.closed) {
			frame.close();
			throw new Error(this.closed ? "DETECTOR_CLOSED" : "DETECTOR_BUSY");
		}
		this.busy = true;
		this.idle = new Promise((resolve) => { this.resolveIdle = resolve; });
		try {
			const reply = await this.request(
				{ id: ++this.id, type: "frame", frame, timestampMs },
				[frame],
				10_000,
			);
			if (reply.type !== "result") throw new Error("DETECTOR_RESULT_FAILED");
			return reply.frame;
		} finally {
			this.busy = false;
			this.resolveIdle?.();
			this.resolveIdle = undefined;
			frame.close();
		}
	}
	private fail(error: Error) {
		if (this.closed) return;
		for (const p of this.pending.values()) {
			clearTimeout(p.timer);
			p.reject(error);
		}
		this.pending.clear();
		this.closed = true;
		this.worker.terminate();
		this.signal?.removeEventListener("abort", this.abort);
	}
	dispose() {
		if (!this.closed) this.fail(abortError());
	}
}
