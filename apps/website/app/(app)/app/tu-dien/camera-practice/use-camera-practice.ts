"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	buildBypassAttemptPayload,
	buildScoredAttemptPayload,
	type CameraAttemptPayload,
	type CameraAttemptVerdict,
	type CameraBypassReason,
	type CameraErrorInfo,
	type CameraPolicy,
	generateAttemptId,
	recoverCameraSubmission,
	isSignTemplateAvailable,
	mapCameraReasonsToVi,
	type SessionRequest,
	type SignTemplateRef,
	submitCameraAttempt,
} from "../../../../../lib/camera-practice-api";
import { guestDeniedEvent } from "../../../../../lib/guest";
import type {
	AttemptResult,
	CameraSession,
	createPracticeCapture,
	DetectorReady,
	LoadProgress,
} from "../../../../../lib/sign-practice/capture";
import type { TemplateReview } from "../../../../../lib/sign-practice/types";

export type CameraPermissionHint = "unknown" | "granted" | "prompt" | "denied";

export type CameraPracticePhase =
	| "no_template"
	| "idle"
	| "requesting"
	| "preview"
	| "countdown"
	| "loading_model"
	| "recording"
	| "submitting"
	| "result"
	| "submit_error"
	| "denied"
	| "no_camera"
	| "camera_busy"
	| "unsupported"
	| "error";

export type ModelProgressView = {
	assetLabel: string;
	percent: number | null;
	loadedBytes: number;
	totalBytes: number | null;
};

export type CompletedAttemptView = {
	payload: CameraAttemptPayload;
	rawAttempt?: AttemptResult;
	verdict: CameraAttemptVerdict;
	tips: string[];
	unscorable: boolean;
};

export type PendingSubmission = {
	payload: CameraAttemptPayload;
	rawAttempt?: AttemptResult;
	tips: string[];
	unscorable: boolean;
};

export const MAX_RECORDING_MS = 8_000;
const COUNTDOWN_SECONDS = 3;
const COUNTDOWN_TICK_MS = 1_000;
const RATE_LIMIT_COOLDOWN_MS = 2_000;
const DEFAULT_TEMPLATE_REVIEW: TemplateReview = {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: false,
};

function labelForModelAsset(asset: string): string {
	if (asset.includes("hand_landmarker")) return "Đang tải mô hình nhận diện bàn tay…";
	if (asset.includes("pose_landmarker")) return "Đang tải mô hình nhận diện tư thế…";
	if (asset.includes("wasm")) return "Đang tải nhân xử lý trên thiết bị…";
	return "Đang chuẩn bị mô hình nhận diện…";
}

async function queryCameraPermissionStatus(): Promise<PermissionStatus | null> {
	try {
		if (typeof navigator === "undefined" || typeof navigator.permissions?.query !== "function") {
			return null;
		}
		return await navigator.permissions.query({ name: "camera" as PermissionName });
	} catch {
		return null;
	}
}

export async function queryCameraPermissionState(): Promise<CameraPermissionHint> {
	const status = await queryCameraPermissionStatus();
	if (status && (status.state === "granted" || status.state === "denied" || status.state === "prompt")) {
		return status.state;
	}
	return "unknown";
}

export function classifyCaptureFailure(error: unknown): {
	phase: "denied" | "no_camera" | "camera_busy" | "unsupported" | "error";
	message: string;
} {
	const name = error instanceof Error ? error.name : "";
	const msg = error instanceof Error ? error.message : "";
	if (name === "NotAllowedError" || name === "SecurityError") {
		return {
			phase: "denied",
			message:
				"Trình duyệt hoặc thiết bị đang chặn quyền camera. Bạn chỉ cần bật lại quyền camera rồi thử lại.",
		};
	}
	if (name === "NotFoundError" || name === "DevicesNotFoundError") {
		return {
			phase: "no_camera",
			message: "Không tìm thấy camera trên thiết bị này. Hãy kết nối hoặc bật camera rồi thử lại.",
		};
	}
	if (name === "NotReadableError" || name === "TrackStartError") {
		return {
			phase: "camera_busy",
			message: "Camera đang được ứng dụng hoặc tab khác sử dụng (Zoom, Teams, Meet…). Hãy đóng ứng dụng đó rồi thử lại.",
		};
	}
	if (
		msg.includes("UNSUPPORTED") ||
		msg.includes("GPU_AND_WASM_DETECTOR_UNAVAILABLE") ||
		msg.includes("WORKER_WASM")
	) {
		return {
			phase: "unsupported",
			message:
				"Trình duyệt hoặc thiết bị hiện chưa hỗ trợ xử lý camera trên máy (cần HTTPS và WebAssembly).",
		};
	}
	if (msg.includes("MODEL_OFFLINE") || msg.includes("MODEL_ASSET") || msg.includes("MODEL_HASH")) {
		return {
			phase: "error",
			message: "Chưa tải được mô hình nhận diện về thiết bị. Hãy kiểm tra mạng và thử lại.",
		};
	}
	if (
		msg.includes("TEMPLATE_UNAVAILABLE") ||
		msg.includes("TEMPLATE_UNUSABLE") ||
		msg.includes("TEMPLATE_")
	) {
		const reasons: Record<string, string> = {
			TEMPLATE_UNAVAILABLE:
				"Chưa tải được dữ liệu đối chiếu. Hãy tải lại bài học và thử lại.",
			TEMPLATE_FETCH_FAILED:
				"Kết nối tải dữ liệu đối chiếu bị gián đoạn. Hãy kiểm tra mạng và thử lại.",
			TEMPLATE_UNUSABLE:
				"Dữ liệu đối chiếu của từ này chưa đủ điều kiện sử dụng. Bạn có thể xem lại video mẫu.",
			TEMPLATE_REVIEW_REQUIRED:
				"Dữ liệu đối chiếu của từ này cần được duyệt trước khi thực hành.",
			TEMPLATE_PARSE_FAILED:
				"Dữ liệu đối chiếu của từ này không đúng định dạng. Hãy tải lại bài học.",
			TEMPLATE_TOO_LARGE:
				"Dữ liệu đối chiếu vượt giới hạn tải. Hãy thử lại sau.",
			TEMPLATE_SAME_ORIGIN_REQUIRED:
				"Đường dẫn dữ liệu đối chiếu không hợp lệ. Hãy tải lại bài học.",
		};
		return {
			phase: "error",
			message:
				reasons[msg] ??
				"Dữ liệu đối chiếu của từ này tạm chưa sử dụng được. Hãy thử lại sau.",
		};
	}
	if (msg.includes("CAMERA_ORIENTATION_CHANGED")) {
		return {
			phase: "error",
			message: "Hướng màn hình vừa thay đổi trong lúc quay. Hãy giữ cố định thiết bị rồi thử lại.",
		};
	}
	return {
		phase: "error",
		message: "Chưa mở được camera thực hành. Hãy kiểm tra thiết bị và thử lại.",
	};
}

function isAbortLike(error: unknown): boolean {
	return (
		(error instanceof DOMException && error.name === "AbortError") ||
		(error instanceof Error && error.name === "AbortError")
	);
}

export type UseCameraPracticeArgs = {
	topicId: string;
	entryId: string;
	signTemplate: SignTemplateRef | null | undefined;
	policy: CameraPolicy;
	request: SessionRequest;
	onAttemptConfirmed: (entryId: string, verdict: CameraAttemptVerdict) => void;
	onPolicyStale?: () => void;
};

export function useCameraPractice({
	topicId,
	entryId,
	signTemplate,
	policy,
	request,
	onAttemptConfirmed,
	onPolicyStale,
}: UseCameraPracticeArgs) {
	const hasTemplate = isSignTemplateAvailable(signTemplate, policy.allowedTemplateStatuses);
	const initialPhase: CameraPracticePhase = hasTemplate ? "idle" : "no_template";

	const [phase, setPhase] = useState<CameraPracticePhase>(initialPhase);
	const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
	const [recordingMs, setRecordingMs] = useState(0);
	const [modelProgress, setModelProgress] = useState<ModelProgressView | null>(null);
	const [cpuFallbackNotice, setCpuFallbackNotice] = useState(false);
	const [captureError, setCaptureError] = useState("");
	const [statusAnnouncement, setStatusAnnouncement] = useState("");
	const [privacyNotice, setPrivacyNotice] = useState("");
	const [completed, setCompleted] = useState<CompletedAttemptView | null>(null);
	const [pendingSubmission, setPendingSubmission] = useState<PendingSubmission | null>(null);
	const [submitError, setSubmitError] = useState<CameraErrorInfo | null>(null);
	const [cooldownSeconds, setCooldownSeconds] = useState(0);
	const [showSampleSideBySide, setShowSampleSideBySide] = useState(false);
	const [slowSample, setSlowSample] = useState(false);
	const [permissionState, setPermissionState] = useState<CameraPermissionHint>("unknown");

	const videoRef = useRef<HTMLVideoElement | null>(null);
	const previewSessionRef = useRef<CameraSession | null>(null);
	const captureRef = useRef<ReturnType<typeof createPracticeCapture> | null>(null);
	const attemptAbortRef = useRef<AbortController | null>(null);
	const submitAbortRef = useRef<AbortController | null>(null);
	const lifetimeAbortRef = useRef<AbortController | null>(null);
	const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const busyRef = useRef(false);
	const userCancelledRef = useRef(false);
	const mountedRef = useRef(true);
	const lessonStaleRef = useRef(false);
	const phaseRef = useRef<CameraPracticePhase>(initialPhase);
	phaseRef.current = phase;

	const onAttemptConfirmedRef = useRef(onAttemptConfirmed);
	onAttemptConfirmedRef.current = onAttemptConfirmed;
	const onPolicyStaleRef = useRef(onPolicyStale);
	onPolicyStaleRef.current = onPolicyStale;

	const clearCountdownTimer = useCallback(() => {
		if (countdownTimerRef.current) {
			clearInterval(countdownTimerRef.current);
			countdownTimerRef.current = null;
		}
	}, []);

	const clearRecordingTimer = useCallback(() => {
		if (recordingTimerRef.current) {
			clearInterval(recordingTimerRef.current);
			recordingTimerRef.current = null;
		}
	}, []);

	const clearCooldownTimer = useCallback(() => {
		if (cooldownTimerRef.current) {
			clearInterval(cooldownTimerRef.current);
			cooldownTimerRef.current = null;
		}
	}, []);

	const stopPreview = useCallback(() => {
		if (previewSessionRef.current) {
			previewSessionRef.current.dispose();
			previewSessionRef.current = null;
		}
	}, []);

	const stopCapture = useCallback(() => {
		clearCountdownTimer();
		clearRecordingTimer();
		attemptAbortRef.current?.abort();
		attemptAbortRef.current = null;
		if (captureRef.current) {
			captureRef.current.dispose();
			captureRef.current = null;
		}
		stopPreview();
		busyRef.current = false;
	}, [clearCountdownTimer, clearRecordingTimer, stopPreview]);

	const startCooldown = useCallback(
		(durationMs = RATE_LIMIT_COOLDOWN_MS) => {
			clearCooldownTimer();
			const endAt = Date.now() + durationMs;
			setCooldownSeconds(Math.max(1, Math.ceil(durationMs / 1000)));
			cooldownTimerRef.current = setInterval(() => {
				const left = Math.ceil((endAt - Date.now()) / 1000);
				if (left <= 0) {
					clearCooldownTimer();
					setCooldownSeconds(0);
				} else {
					setCooldownSeconds(left);
				}
			}, 250);
		},
		[clearCooldownTimer],
	);

	// A fresh DTO/policy releases terminal template errors into the current availability lane.
	useEffect(() => {
		const available = isSignTemplateAvailable(signTemplate, policy.allowedTemplateStatuses);
		if (lessonStaleRef.current) {
			lessonStaleRef.current = false;
			setSubmitError(null);
			setPhase(available ? "idle" : "no_template");
		} else if (phaseRef.current === "idle" && !available) {
			setPhase("no_template");
		} else if (phaseRef.current === "no_template" && available) {
			setPhase("idle");
		}
	}, [policy.allowedTemplateStatuses, signTemplate]);

	// Privacy & lifecycle guards: unmount, visibilitychange, pagehide, guest expiration
	useEffect(() => {
		mountedRef.current = true;
		const lifetime = new AbortController();
		lifetimeAbortRef.current = lifetime;

		const handleHiddenOrExit = () => {
			if (document.hidden || phaseRef.current === "preview" || phaseRef.current === "countdown" || phaseRef.current === "loading_model" || phaseRef.current === "recording" || phaseRef.current === "requesting") {
				const wasActive =
					phaseRef.current === "requesting" ||
					phaseRef.current === "preview" ||
					phaseRef.current === "countdown" ||
					phaseRef.current === "loading_model" ||
					phaseRef.current === "recording";
				if (!wasActive) return;
				userCancelledRef.current = true;
				stopCapture();
				if (mountedRef.current) {
					setModelProgress(null);
					setRecordingMs(0);
					setPhase(hasTemplate ? "idle" : "no_template");
					const note = "Camera đã tự động tắt khi bạn rời trang hoặc chuyển tab để bảo vệ quyền riêng tư.";
					setPrivacyNotice(note);
					setStatusAnnouncement(note);
				}
			}
		};

		const handleVisibility = () => {
			if (document.hidden) handleHiddenOrExit();
		};
		const handleGuestDenied = () => {
			lifetime.abort();
			stopCapture();
			submitAbortRef.current?.abort();
		};

		document.addEventListener("visibilitychange", handleVisibility);
		window.addEventListener("pagehide", handleHiddenOrExit);
		window.addEventListener(guestDeniedEvent, handleGuestDenied);

		return () => {
			mountedRef.current = false;
			lifetime.abort();
			stopCapture();
			submitAbortRef.current?.abort();
			submitAbortRef.current = null;
			clearCooldownTimer();
			document.removeEventListener("visibilitychange", handleVisibility);
			window.removeEventListener("pagehide", handleHiddenOrExit);
			window.removeEventListener(guestDeniedEvent, handleGuestDenied);
		};
	}, [clearCooldownTimer, hasTemplate, stopCapture]);

	const sendAttemptPayload = useCallback(
		async (pending: PendingSubmission) => {
			if (!mountedRef.current) return;
			submitAbortRef.current?.abort();
			const controller = new AbortController();
			submitAbortRef.current = controller;
			setPendingSubmission(pending);
			setSubmitError(null);
			setPhase("submitting");
			setStatusAnnouncement("Đang gửi kết quả thực hành lên máy chủ…");
			try {
				const verdict = await submitCameraAttempt(request, topicId, pending.payload, controller.signal);
				if (controller.signal.aborted || !mountedRef.current) return;
				setPendingSubmission(null);
				setSubmitError(null);
				setCompleted({
					payload: pending.payload,
					rawAttempt: pending.rawAttempt,
					verdict,
					tips: pending.tips,
					unscorable: pending.unscorable,
				});
				setPhase("result");
				const announce = verdict.passed
					? `Đạt thực hành camera. Mức giống mẫu ${Math.round(pending.payload.score * 100)} trên 100.`
					: pending.unscorable
						? "Chưa chấm được lượt thực hành này do chất lượng hình ảnh. Hãy xem gợi ý và thử lại."
						: `Chưa khớp mẫu. Mức giống mẫu ${Math.round(pending.payload.score * 100)} trên 100. Hãy thử lại.`;
				setStatusAnnouncement(announce);
				onAttemptConfirmedRef.current(entryId, { ...verdict, attemptId: pending.payload.attemptId });
			} catch (err) {
				if (controller.signal.aborted || !mountedRef.current) return;
				const recovery = recoverCameraSubmission(err, pending, () => {
					lessonStaleRef.current = true;
					onPolicyStaleRef.current?.();
				});
				const info = recovery.error;
				setPendingSubmission(recovery.pending);
				if (info.kind === "rate_limited") startCooldown();
				setSubmitError(info);
				setPhase("submit_error");
				setStatusAnnouncement(info.message);
			} finally {
				if (submitAbortRef.current === controller) submitAbortRef.current = null;
			}
		},
		[entryId, request, startCooldown, topicId],
	);

	// Pre-check browser camera permission before click so blocked users see a calm guide immediately.
	useEffect(() => {
		if (!hasTemplate) return;
		let cancelled = false;
		let permStatus: PermissionStatus | null = null;
		const syncState = (next: PermissionState) => {
			if (cancelled || !mountedRef.current) return;
			setPermissionState(next === "granted" || next === "denied" || next === "prompt" ? next : "unknown");
		};
		const onChange = () => {
			if (permStatus) syncState(permStatus.state);
		};
		void queryCameraPermissionStatus().then((status) => {
			if (cancelled || !mountedRef.current) return;
			if (!status) {
				setPermissionState("unknown");
				return;
			}
			permStatus = status;
			syncState(status.state);
			try {
				status.addEventListener?.("change", onChange);
			} catch {
				// Ignore listener registration failures on partial Permissions API shims.
			}
		});
		return () => {
			cancelled = true;
			try {
				permStatus?.removeEventListener?.("change", onChange);
			} catch {
				// Ignore listener cleanup failures on partial Permissions API shims.
			}
		};
	}, [hasTemplate]);

	const openCamera = useCallback(async () => {
		if (busyRef.current || !hasTemplate || lessonStaleRef.current) return;
		const video = videoRef.current;
		if (!video) return;
		busyRef.current = true;
		userCancelledRef.current = false;
		setCaptureError("");
		setPrivacyNotice("");
		setCompleted(null);
		setPendingSubmission(null);
		setSubmitError(null);
		setModelProgress(null);
		setPhase("requesting");
		setStatusAnnouncement("Đang xin quyền truy cập camera…");

		let session: CameraSession | null = null;
		try {
			const { CameraSession: CameraSessionCtor } = await import("../../../../../lib/sign-practice/capture");
			if (!mountedRef.current || userCancelledRef.current) {
				busyRef.current = false;
				return;
			}
			session = new CameraSessionCtor({
				video,
				signal: lifetimeAbortRef.current?.signal,
			});
			previewSessionRef.current = session;
			await session.open();
			if (!mountedRef.current || previewSessionRef.current !== session) {
				session.dispose();
				return;
			}
			busyRef.current = false;
			setPermissionState("granted");
			setPhase("preview");
			setStatusAnnouncement("Camera đã sẵn sàng. Đặt vai và hai tay trong khung rồi bấm bắt đầu quay.");
		} catch (error) {
			session?.dispose();
			if (session && previewSessionRef.current === session) previewSessionRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;
			if (userCancelledRef.current || isAbortLike(error)) {
				setPhase("idle");
				setStatusAnnouncement("Đã hủy mở camera.");
				return;
			}
			const failure = classifyCaptureFailure(error);
			if (failure.phase === "denied") setPermissionState("denied");
			setCaptureError(failure.message);
			setPhase(failure.phase);
			setStatusAnnouncement(failure.message);
		}
	}, [hasTemplate]);

	const runCaptureAttempt = useCallback(async () => {
		if (!signTemplate || !isSignTemplateAvailable(signTemplate, policy.allowedTemplateStatuses)) return;
		const video = videoRef.current;
		if (!video || !mountedRef.current) return;

		// Release preview camera so createPracticeCapture can take exclusive ownership of the device.
		stopPreview();
		busyRef.current = true;
		userCancelledRef.current = false;
		setModelProgress({
			assetLabel: "Đang tải mô hình nhận diện…",
			percent: 0,
			loadedBytes: 0,
			totalBytes: null,
		});
		setRecordingMs(0);
		setPhase("loading_model");
		setStatusAnnouncement("Đang tải mô hình nhận diện trên thiết bị…");

		const controller = new AbortController();
		attemptAbortRef.current = controller;

		let capture: ReturnType<typeof createPracticeCapture> | null = null;
		try {
			const { createPracticeCapture: createCapture } = await import("../../../../../lib/sign-practice/capture");
			if (!mountedRef.current || controller.signal.aborted || userCancelledRef.current) {
				busyRef.current = false;
				return;
			}
			capture = createCapture({
				video,
				signal: lifetimeAbortRef.current?.signal,
				onState: (state) => {
					if (!mountedRef.current || controller.signal.aborted) return;
					if (state === "recording") {
						setModelProgress(null);
						setPhase("recording");
						setStatusAnnouncement("Đang quay ký hiệu. Hãy thực hiện động tác theo mẫu.");
						const startedAt = Date.now();
						clearRecordingTimer();
						recordingTimerRef.current = setInterval(() => {
							const elapsed = Date.now() - startedAt;
							setRecordingMs(Math.min(elapsed, MAX_RECORDING_MS));
						}, 100);
					}
				},
				onProgress: (progress: LoadProgress) => {
					if (!mountedRef.current || controller.signal.aborted) return;
					const percent =
						progress.total && progress.total > 0
							? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
							: null;
					setModelProgress({
						assetLabel: labelForModelAsset(progress.asset),
						percent,
						loadedBytes: progress.loaded,
						totalBytes: progress.total,
					});
				},
				onDetectorReady: (ready: DetectorReady) => {
					if (!mountedRef.current) return;
					setCpuFallbackNotice(ready.warning === "GPU_UNAVAILABLE_CPU_FALLBACK");
				},
			});
			captureRef.current = capture;
			const result = await capture.startAttempt(signTemplate.url, {
				review: { ...DEFAULT_TEMPLATE_REVIEW, policyAllowed: hasTemplate },
				signal: controller.signal,
			});
			clearRecordingTimer();
			capture.dispose();
			if (captureRef.current === capture) captureRef.current = null;
			if (attemptAbortRef.current === controller) attemptAbortRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;

			const attemptId = generateAttemptId();
			const payload = buildScoredAttemptPayload({
				attemptId,
				entryId,
				score: result.score,
				quality: result.quality,
				reasons: result.reasons,
				durationMs: result.durationMs,
				templateVersion: signTemplate.version,
				policy,
			});
			const tips = mapCameraReasonsToVi(result.reasons);
			await sendAttemptPayload({
				payload,
				rawAttempt: result,
				tips,
				unscorable: !result.quality.usable,
			});
		} catch (error) {
			clearRecordingTimer();
			capture?.dispose();
			if (capture && captureRef.current === capture) captureRef.current = null;
			if (attemptAbortRef.current === controller) attemptAbortRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;

			if (userCancelledRef.current || isAbortLike(error)) {
				setModelProgress(null);
				setRecordingMs(0);
				setPhase("idle");
				setStatusAnnouncement("Đã dừng lượt thực hành camera.");
				return;
			}
			const failure = classifyCaptureFailure(error);
			if (failure.phase === "denied") setPermissionState("denied");
			setModelProgress(null);
			setRecordingMs(0);
			setCaptureError(failure.message);
			setPhase(failure.phase);
			setStatusAnnouncement(failure.message);
		}
	}, [clearRecordingTimer, entryId, hasTemplate, policy, sendAttemptPayload, signTemplate, stopPreview]);

	const startCountdownAndRecord = useCallback(() => {
		if (busyRef.current || phaseRef.current !== "preview") return;
		userCancelledRef.current = false;
		setCountdown(COUNTDOWN_SECONDS);
		setPhase("countdown");
		setStatusAnnouncement(`Chuẩn bị thực hiện ký hiệu: ${COUNTDOWN_SECONDS}`);
		let remaining = COUNTDOWN_SECONDS;
		clearCountdownTimer();
		countdownTimerRef.current = setInterval(() => {
			remaining -= 1;
			if (remaining > 0) {
				setCountdown(remaining);
				setStatusAnnouncement(`${remaining}`);
			} else {
				clearCountdownTimer();
				void runCaptureAttempt();
			}
		}, COUNTDOWN_TICK_MS);
	}, [clearCountdownTimer, runCaptureAttempt]);

	const cancelActive = useCallback(() => {
		const previousPhase = phaseRef.current;
		userCancelledRef.current = true;
		if (previousPhase === "countdown") {
			clearCountdownTimer();
			setPhase("preview");
			setStatusAnnouncement("Đã hủy đếm ngược. Camera vẫn đang bật để bạn chuẩn bị lại.");
			return;
		}
		stopCapture();
		setModelProgress(null);
		setRecordingMs(0);
		setPhase(hasTemplate ? "idle" : "no_template");
		setStatusAnnouncement(
			previousPhase === "loading_model"
				? "Đã hủy tải mô hình nhận diện."
				: previousPhase === "recording"
					? "Đã dừng lượt quay. Bạn có thể bật camera để thử lại."
					: "Đã tắt camera.",
		);
	}, [clearCountdownTimer, hasTemplate, stopCapture]);

	const submitBypass = useCallback(
		async (reason: CameraBypassReason) => {
			if (busyRef.current || lessonStaleRef.current) return;
			stopCapture();
			const payload = buildBypassAttemptPayload({
				attemptId: generateAttemptId(),
				entryId,
				bypassReason: reason,
				templateVersion: signTemplate?.version ?? "none",
				policy,
			});
			await sendAttemptPayload({
				payload,
				tips: [],
				unscorable: false,
			});
		},
		[entryId, policy, sendAttemptPayload, signTemplate?.version, stopCapture],
	);

	const retrySubmit = useCallback(() => {
		if (!pendingSubmission || !submitError?.retryable || cooldownSeconds > 0) return;
		void sendAttemptPayload(pendingSubmission);
	}, [cooldownSeconds, pendingSubmission, sendAttemptPayload, submitError]);

	const retryPractice = useCallback(() => {
		if (lessonStaleRef.current) return;
		setCompleted(null);
		setPendingSubmission(null);
		setSubmitError(null);
		setCaptureError("");
		setPrivacyNotice("");
		if (hasTemplate) {
			void openCamera();
		} else {
			setPhase("no_template");
		}
	}, [hasTemplate, openCamera]);

	return {
		phase,
		hasTemplate,
		countdown,
		recordingMs,
		modelProgress,
		cpuFallbackNotice,
		captureError,
		statusAnnouncement,
		privacyNotice,
		completed,
		pendingSubmission,
		submitError,
		cooldownSeconds,
		showSampleSideBySide,
		setShowSampleSideBySide,
		slowSample,
		setSlowSample,
		permissionState,
		videoRef,
		openCamera,
		startCountdownAndRecord,
		cancelActive,
		submitBypass,
		retrySubmit,
		retryPractice,
	};
}
