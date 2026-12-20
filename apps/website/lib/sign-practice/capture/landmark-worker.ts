import type { HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { LandmarkFrame } from "../types.ts";

import { toLandmarkFrame } from "./extractor.ts";
import { HandSelection } from "../../hand-selection.ts";

export interface LoadProgress {
	asset: string;
	loaded: number;
	total: number | null;
}
export interface DetectorReady {
	delegate: "GPU" | "CPU";
	warning?: "GPU_UNAVAILABLE_CPU_FALLBACK";
}
export type WorkerRequest =
	| { id: number; type: "init" }
	| { id: number; type: "frame"; frame: ImageBitmap; timestampMs: number };
export type WorkerReply =
	| { id: number; type: "progress"; progress: LoadProgress }
	| { id: number; type: "ready"; ready: DetectorReady }
	| { id: number; type: "result"; frame: LandmarkFrame }
	| { id: number; type: "error"; reason: string };

// Dedicated classic worker entry; its client lives in camera-session to avoid recursive worker bundling.
const scope = globalThis as unknown as {
	document?: Document;
	importScripts?: unknown;
	location: Location;
	postMessage: (reply: WorkerReply) => void;
	onmessage: (event: MessageEvent<WorkerRequest>) => void;
};
if (!scope.document && typeof scope.importScripts === "function") {
	let hands: HandLandmarker | undefined, pose: PoseLandmarker | undefined;
	const selection = new HandSelection();
	let initializing = false;
	let ready: DetectorReady | undefined;
	const root = new URL("/sign-practice/", scope.location.origin);
	async function download(path: string, id: number, hash?: string) {
		let response: Response;
		try {
			response = await fetch(new URL(path, root), {
				cache: "force-cache",
				credentials: "same-origin",
				redirect: "error",
			});
		} catch {
			throw new Error(`MODEL_OFFLINE_OR_FETCH_FAILED:${path}`);
		}
		if (!response.ok || !response.body)
			throw new Error(`MODEL_ASSET_UNAVAILABLE:${path}`);
		const total = Number(response.headers.get("content-length")) || null;
		const reader = response.body.getReader();
		const chunks: Uint8Array[] = [];
		let loaded = 0;
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				loaded += value.length;
				if (loaded > 32 * 1024 * 1024) throw new Error("MODEL_ASSET_TOO_LARGE");
				chunks.push(value);
				scope.postMessage({
					id,
					type: "progress",
					progress: { asset: path, loaded, total },
				});
			}
		} finally {
			reader.releaseLock();
		}
		const buffer = new Uint8Array(loaded);
		let offset = 0;
		for (const chunk of chunks) {
			buffer.set(chunk, offset);
			offset += chunk.length;
		}
		if (hash) {
			const digest = Array.from(
				new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)),
				(b) => b.toString(16).padStart(2, "0"),
			).join("");
			if (digest !== hash) throw new Error("MODEL_HASH_MISMATCH");
		}
		return buffer;
	}
	async function initialize(id: number) {
		if (ready) return ready;
		if (initializing) throw new Error("DETECTOR_INITIALIZING");
		initializing = true;
		try {
			if (
				typeof OffscreenCanvas === "undefined" ||
				typeof WebAssembly === "undefined"
			)
				throw new Error("WORKER_WASM_UNSUPPORTED");
			const { HandLandmarker, PoseLandmarker, FilesetResolver } = await import(
				"@mediapipe/tasks-vision"
			);
			const files = await FilesetResolver.forVisionTasks(
				new URL("wasm", root).href,
			);
			// Warm the HTTP cache while reporting real byte progress; SDK reuses these same-origin URLs.
			await download(`wasm/${files.wasmLoaderPath.split("/").at(-1)}`, id);
			await download(`wasm/${files.wasmBinaryPath.split("/").at(-1)}`, id);
			const handModel = await download(
				"hand_landmarker.task",
				id,
				"fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
			);
			const poseModel = await download(
				"pose_landmarker_lite.task",
				id,
				"59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
			);
			for (const delegate of ["GPU", "CPU"] as const) {
				try {
					hands = await HandLandmarker.createFromOptions(files, {
						baseOptions: { modelAssetBuffer: handModel, delegate },
						canvas: new OffscreenCanvas(640, 480),
						runningMode: "VIDEO",
						numHands: 4,
					});
					pose = await PoseLandmarker.createFromOptions(files, {
						baseOptions: { modelAssetBuffer: poseModel, delegate },
						canvas: new OffscreenCanvas(640, 480),
						runningMode: "VIDEO",
						numPoses: 3,
						outputSegmentationMasks: false,
					});
					// Cold GPU shaders belong to preparation, before the attempt clock starts.
					const warmup = new OffscreenCanvas(640, 480);
					const pixels = warmup.getContext("2d");
					if (!pixels) throw new Error("WORKER_CANVAS_UNSUPPORTED");
					pixels.fillRect(0, 0, 640, 480);
					pose.detectForVideo(warmup, 0);
					hands.detectForVideo(warmup, 0);
					ready = {
						delegate,
						...(delegate === "CPU"
							? { warning: "GPU_UNAVAILABLE_CPU_FALLBACK" as const }
							: {}),
					};
					return ready;
				} catch (error) {
					console.warn(`[SignVoice] ${delegate} detector initialization failed:`,
						error instanceof Error ? error.message : String(error));
					hands?.close();
					pose?.close();
					hands = undefined;
					pose = undefined;
					if (delegate === "CPU")
						throw new Error("GPU_AND_WASM_DETECTOR_UNAVAILABLE");
				}
			}
			throw new Error("DETECTOR_UNAVAILABLE");
		} finally {
			initializing = false;
		}
	}
	scope.onmessage = async ({ data }) => {
		try {
			if (data.type === "init") {
				scope.postMessage({
					id: data.id,
					type: "ready",
					ready: await initialize(data.id),
				});
				return;
			}
			if (!hands || !pose) throw new Error("DETECTOR_NOT_READY");
			const body = pose.detectForVideo(data.frame, data.timestampMs);
			const result = hands.detectForVideo(data.frame, data.timestampMs);
			const selected = selection.select(result.landmarks.map((points, i) => ({ points, score: result.handedness[i]?.[0]?.score, side: result.handedness[i]?.[0]?.categoryName })), body.landmarks, data.frame.width / data.frame.height, data.timestampMs);
			const frame = toLandmarkFrame(
				{ landmarks: selected.indices.map(i => result.landmarks[i]), handedness: selected.indices.map(i => result.handedness[i]) },
				{ landmarks: selected.pose ? [selected.pose] : [] },
				data.frame.width / data.frame.height,
				data.timestampMs,
			);
			scope.postMessage({ id: data.id, type: "result", frame });
		} catch (error) {
			scope.postMessage({
				id: data.id,
				type: "error",
				reason:
					error instanceof Error
						? error.message
						: "MODEL_OFFLINE_OR_WASM_FAILED",
			});
		} finally {
			if (data.type === "frame") data.frame.close();
		}
	};
}
