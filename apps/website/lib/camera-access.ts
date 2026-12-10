import viErrors from "../messages/vi/errors.ts";
import enErrors from "../messages/en/errors.ts";
import type { Locale } from "./i18n/types.ts";
/** Release every track, including streams that arrive after navigation/cancellation. */
export function releaseCamera(stream?: MediaStream | null, video?: HTMLVideoElement | null) {
	for (const track of stream?.getTracks() ?? []) track.stop();
	if (video) {
		video.pause();
		video.srcObject = null;
	}
}

export function cameraFailure(error: unknown, locale: Locale = "vi"): {
	phase: "denied" | "no_camera" | "camera_busy" | "unsupported" | "error";
	message: string;
} | undefined {
	const copy = locale === "en" ? enErrors : viErrors;
  const name = error instanceof Error ? error.name : "";
	switch (name) {
		case "NotAllowedError":
		case "PermissionDeniedError": {
			const policy = (globalThis.document as Document & {featurePolicy?: {allowsFeature(name: string): boolean}} | undefined)?.featurePolicy;
			return policy?.allowsFeature("camera") === false
				? {phase:"error",message:copy.cameraPolicy}
				: {phase:"denied",message:copy.cameraBlocked};
		}
		case "NotReadableError":
		case "TrackStartError":
			return {phase:"camera_busy",message:copy.cameraBusy};
		case "NotFoundError":
		case "DevicesNotFoundError":
			return {phase:"no_camera",message:copy.cameraMissing};
		case "OverconstrainedError":
		case "ConstraintNotSatisfiedError":
			return {phase:"error",message:copy.cameraConstraints};
		case "AbortError":
			return {phase:"error",message:copy.cameraInterrupted};
		case "SecurityError":
			return {phase:"error",message:copy.cameraSecurity};
		case "InvalidStateError":
			return {phase:"error",message:copy.cameraInactive};
		case "TypeError":
			return {phase:"unsupported",message:copy.cameraUnsupported};
		default: return undefined;
	}
}

function cancelled() { return new DOMException("Camera attempt cancelled", "AbortError"); }

/** Drivers may take a moment to release a device; never retry a permission denial. */
export async function acquireCamera(
	getMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
	constraints: MediaStreamConstraints,
	signal?: AbortSignal,
) {
	let retries = 0;
	let video = constraints.video;
	const selectedDevice = typeof video === "object" && !!video.deviceId;
	let relaxed = false;
	for (;;) {
		if (signal?.aborted) throw cancelled();
		try {
			const stream = await getMedia({...constraints, video});
			if (signal?.aborted) { releaseCamera(stream); throw cancelled(); }
			return stream;
		} catch (error) {
			if (signal?.aborted) throw cancelled();
			const name = error instanceof Error ? error.name : "";
			if ((name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") && !selectedDevice) {
				if (!relaxed) {
					// Keep the preferred lens when relaxing dimensions/frame rate.
					video = typeof video === "object" && video.facingMode ? {facingMode: video.facingMode} : true;
					relaxed = true;
					continue;
				}
				if (video !== true) { video = true; continue; }
			}
			if ((name !== "NotReadableError" && name !== "TrackStartError") || retries === 2) throw error;
			await new Promise<void>((resolve, reject) => {
				const cancel = () => { clearTimeout(timer); reject(cancelled()); };
				const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, 200 * ++retries);
				signal?.addEventListener("abort", cancel, {once:true});
			});
		}
	}
}
