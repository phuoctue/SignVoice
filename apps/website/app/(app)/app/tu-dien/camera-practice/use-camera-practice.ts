"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cameraFailure } from "../../../../../lib/camera-access";
import { useT } from "../../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../../lib/i18n/study-label";
import { MODEL_LOAD_GUIDANCE_MS } from "./performance-guidance";
import { cameraQualityTips } from "./quality-feedback";
import { encodeHints, HAND_REASONS, type HandsNeeded, handsNeeded as classifyHands, liveHints } from "./guidance";
import {
	buildBypassAttemptPayload,
	cameraUnavailableReason,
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
	slowDeviceMessage?: string;
	unscorable: boolean;
};

export type PendingSubmission = {
	payload: CameraAttemptPayload;
	rawAttempt?: AttemptResult;
	tips: string[];
	slowDeviceMessage?: string;
	unscorable: boolean;
};

export const MAX_RECORDING_MS = 8_000;
import {
	recordingDurationMs,
	customRecordingDurationMs,
	restoredCustomDurationMs,
	type RecordingPreference,
} from "../../../../../lib/sign-practice/capture/duration";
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
		return await navigator.permissions.query({
			name: "camera" as PermissionName,
		});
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
	const failure = cameraFailure(error);
	if (failure) return failure;
	const msg = error instanceof Error ? error.message : "";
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
		error instanceof Error && error.name === "AbortError" &&
		error.message === "Camera attempt cancelled"
	);
}

export type UseCameraPracticeArgs = {
	topicId: string;
	entryId: string;
	assignmentId?: string;
	signTemplate: SignTemplateRef | null | undefined;
	policy: CameraPolicy;
	request: SessionRequest;
	onAttemptConfirmed: (entryId: string, verdict: CameraAttemptVerdict) => void;
	onPolicyStale?: () => void;
};

export function useCameraPractice({
	topicId,
	entryId,
	assignmentId,
	signTemplate,
	policy,
	request,
	onAttemptConfirmed,
	onPolicyStale,
}: UseCameraPracticeArgs) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const hasTemplate = isSignTemplateAvailable(
		signTemplate,
		policy.allowedTemplateStatuses,
	);
	const initialPhase: CameraPracticePhase = hasTemplate
		? "idle"
		: "no_template";

	const [modelReady, setModelReady] = useState(false);
	const [previewWarmed, setPreviewWarmed] = useState(false);
	const [activeSpanMs, setActiveSpanMs] = useState(3000);
	const [durationPreference, setDurationPreference] =
		useState<RecordingPreference>("custom");
	const [customDurationMs, setCustomDurationMs] = useState(4500);
	const recordingCapMs = recordingDurationMs(activeSpanMs, durationPreference, customDurationMs);
	const capRef = useRef(recordingCapMs);
	capRef.current = recordingCapMs;
	useEffect(() => {
		try {
			const stored = localStorage.getItem("signvoice.recording-duration");
			const custom = localStorage.getItem("signvoice.recording-custom-ms");
			const migrated = restoredCustomDurationMs(stored, custom);
			setCustomDurationMs(migrated);
			localStorage.setItem("signvoice.recording-custom-ms", String(migrated));
			localStorage.setItem("signvoice.recording-duration", "custom");
		} catch {
			/* Storage may be disabled by the browser. */
		}
	}, []);
	const changeDurationPreference = (value: RecordingPreference) => {
		setDurationPreference(value);
		try {
			localStorage.setItem("signvoice.recording-duration", value);
		} catch {
			/* Keep the in-memory choice. */
		}
	};
	const changeCustomDuration = (value: number) => {
		const cap = customRecordingDurationMs(value);
		setCustomDurationMs(cap);
		try {
			localStorage.setItem("signvoice.recording-custom-ms", String(cap));
		} catch {
			/* Keep the in-memory choice. */
		}
	};
	const [phase, setPhase] = useState<CameraPracticePhase>(initialPhase);
	const [modelLoadSlow, setModelLoadSlow] = useState(false);
	const preparingModel = !modelReady &&
		["requesting", "preview", "loading_model"].includes(phase);
	useEffect(() => {
		setModelLoadSlow(false);
		if (!preparingModel) return;
		const timer = setTimeout(() => setModelLoadSlow(true), MODEL_LOAD_GUIDANCE_MS);
		return () => clearTimeout(timer);
	}, [preparingModel]);
	const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
	const [recordingMs, setRecordingMs] = useState(0);
	const [modelProgress, setModelProgress] = useState<ModelProgressView | null>(
		null,
	);
	const [cpuFallbackNotice, setCpuFallbackNotice] = useState(false);
	const [needHands, setNeedHands] = useState<HandsNeeded | null>(null);
	const needHandsRef = useRef<HandsNeeded | null>(null);
	needHandsRef.current = needHands;
	const [liveHintKey, setLiveHintKey] = useState("");
	const delegateRef = useRef<DetectorReady["delegate"] | undefined>(undefined);
	const [captureError, setCaptureError] = useState("");
	const [statusAnnouncement, setStatusAnnouncement] = useState("");
	const [privacyNotice, setPrivacyNotice] = useState("");
	const [unscorableStreak, setUnscorableStreak] = useState(0);
	const [bestLocalScore, setBestLocalScore] = useState<number | null>(null);
	const coachHistory = useRef(new Map<string, {components?: AttemptResult["components"]; count:number}>());
	const [completed, setCompleted] = useState<CompletedAttemptView | null>(null);
	const [pendingSubmission, setPendingSubmission] = useState<PendingSubmission | null>(null);
	const [submitError, setSubmitError] = useState<CameraErrorInfo | null>(null);
	const [cooldownSeconds, setCooldownSeconds] = useState(0);
	const [showSampleSideBySide, setShowSampleSideBySide] = useState(false);
	const [slowSample, setSlowSample] = useState(false);
	const [permissionState, setPermissionState] = useState<CameraPermissionHint>("unknown");

	const videoRef = useRef<HTMLVideoElement | null>(null);
	const previewSessionRef = useRef<CameraSession | null>(null);
	const captureRef = useRef<ReturnType<typeof createPracticeCapture> | null>(
		null,
	);
	const preparationRef = useRef<Promise<void> | null>(null);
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
		preparationRef.current = null;
		setModelReady(false);
		setPreviewWarmed(false);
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
		const available = isSignTemplateAvailable(
			signTemplate,
			policy.allowedTemplateStatuses,
		);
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
					const note = t("cameraTurnedOffAutomaticallyWhen");
					setPrivacyNotice(note);
					setStatusAnnouncement(note);
				}
			}
		};

		const handleVisibility = () => {
			if (document.hidden) handleHiddenOrExit();
		};

		document.addEventListener("visibilitychange", handleVisibility);
		window.addEventListener("pagehide", handleHiddenOrExit);

		return () => {
			mountedRef.current = false;
			lifetime.abort();
			stopCapture();
			submitAbortRef.current?.abort();
			submitAbortRef.current = null;
			clearCooldownTimer();
			document.removeEventListener("visibilitychange", handleVisibility);
			window.removeEventListener("pagehide", handleHiddenOrExit);
		};
	}, [clearCooldownTimer, hasTemplate, stopCapture, t]);

	const sendAttemptPayload = useCallback(
		async (pending: PendingSubmission) => {
			if (!mountedRef.current) return;
			submitAbortRef.current?.abort();
			const controller = new AbortController();
			submitAbortRef.current = controller;
			setPendingSubmission(pending);
			setSubmitError(null);
			setPhase("submitting");
			setStatusAnnouncement(t("sendingYourPracticeResultTo"));
			try {
				const verdict = await submitCameraAttempt(
					request,
					topicId,
					assignmentId ? { ...pending.payload, assignmentId } : pending.payload,
					controller.signal,
				);
				if (controller.signal.aborted || !mountedRef.current) return;
				setPendingSubmission(null);
				setSubmitError(null);
				setUnscorableStreak(0);
				setBestLocalScore(previous => Math.max(previous ?? 0, pending.payload.score, verdict.bestScore ?? 0));
				setCompleted({
					payload: pending.payload,
					rawAttempt: pending.rawAttempt,
					verdict,
					tips: pending.tips,
					slowDeviceMessage: pending.slowDeviceMessage,
					unscorable: pending.unscorable,
				});
				setPhase("result");
				const announce = verdict.passed
					? t("cameraPracticePassedMatchTo", { score: Math.round(pending.payload.score * 100) })
					: pending.unscorable
						? t("couldnTScoreThisPractice")
						: t("notAMatchYetMatch", { score: Math.round(pending.payload.score * 100) });
				setStatusAnnouncement(announce);
				onAttemptConfirmedRef.current(entryId, {
					...verdict,
					attemptId: pending.payload.attemptId,
				});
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
				setStatusAnnouncement(label(info.message));
			} finally {
				if (submitAbortRef.current === controller) submitAbortRef.current = null;
			}
		},
		[assignmentId, entryId, request, startCooldown, topicId, label, t],
	);

	// Pre-check browser camera permission before click so blocked users see a calm guide immediately.
	useEffect(() => {
		if (!hasTemplate) return;
		let cancelled = false;
		let permStatus: PermissionStatus | null = null;
		const syncState = (next: PermissionState) => {
			if (cancelled || !mountedRef.current) return;
			setPermissionState(
				next === "granted" || next === "denied" || next === "prompt"
					? next
					: "unknown",
			);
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

	const prepareCapture = useCallback((): Promise<void> => {
		if (preparationRef.current) return preparationRef.current;
		if (!signTemplate || !hasTemplate) return Promise.resolve();
		const pending = (async () => {
			const { createPracticeCapture: createCapture } = await import(
				"../../../../../lib/sign-practice/capture"
			);
			const video = videoRef.current;
			if (
				!video ||
				!mountedRef.current ||
				lifetimeAbortRef.current?.signal.aborted
			) {
				preparationRef.current = null;
				return;
			}
			const capture = createCapture({
				video,
				signal: lifetimeAbortRef.current?.signal,
				onState: (state) => {
					if (!mountedRef.current || lifetimeAbortRef.current?.signal.aborted)
						return;
					if (state === "recording") {
						setModelProgress(null);
						setPhase("recording");
						setStatusAnnouncement(
							t("recordingTheSignPerformThe"),
						);
					}
				},
				onRecordingStart: () => {
					if (
						!mountedRef.current || lifetimeAbortRef.current?.signal.aborted ||
						captureRef.current !== capture || userCancelledRef.current ||
						!attemptAbortRef.current || attemptAbortRef.current.signal.aborted
					) return;
					const startedAt = Date.now();
					clearRecordingTimer();
					recordingTimerRef.current = setInterval(() => {
						const elapsed = Date.now() - startedAt;
						setRecordingMs(Math.min(elapsed, capRef.current));
					}, 100);
				},
				onLiveFrame: (frame) => {
					if (mountedRef.current) setLiveHintKey(encodeHints(liveHints(frame, needHandsRef.current)));
				},
				onProgress: (progress: LoadProgress) => {
					if (!mountedRef.current || lifetimeAbortRef.current?.signal.aborted)
						return;
					const percent =
						progress.total && progress.total > 0
							? Math.min(
									100,
									Math.round((progress.loaded / progress.total) * 100),
								)
							: null;
					setModelProgress({
						assetLabel: label(labelForModelAsset(progress.asset)),
						percent,
						loadedBytes: progress.loaded,
						totalBytes: progress.total,
					});
				},
				onDetectorReady: (ready: DetectorReady) => {
					if (!mountedRef.current) return;
					delegateRef.current = ready.delegate;
					setCpuFallbackNotice(
						ready.warning === "GPU_UNAVAILABLE_CPU_FALLBACK",
					);
				},
			});
			captureRef.current = capture;
			const template = await capture.prepare(signTemplate.url, {
				review: { ...DEFAULT_TEMPLATE_REVIEW, policyAllowed: hasTemplate },
			});
			if (!mountedRef.current || captureRef.current !== capture) return;
			setNeedHands(classifyHands(template));
			setActiveSpanMs(
				template.timestampsMs[template.frames - 1] - template.timestampsMs[0],
			);
			setModelProgress(null);
			setModelReady(true);
		})();
		preparationRef.current = pending;
		return pending;
	}, [clearRecordingTimer, hasTemplate, signTemplate, t, label]);

	useEffect(() => {
		if (!hasTemplate) return;
		void prepareCapture().catch((error) => {
			if (!mountedRef.current || isAbortLike(error)) return;
			setModelReady(false);
			setCaptureError(label(classifyCaptureFailure(error).message));
		});
	}, [hasTemplate, prepareCapture, label]);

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
		setPreviewWarmed(false);
		setPhase("requesting");
		setStatusAnnouncement(t("requestingCameraAccess"));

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
			// Preparation runs alongside the permission prompt and preview, never covers the video.
			void prepareCapture().catch((error) => {
				if (mountedRef.current && !isAbortLike(error)) {
					setCaptureError(label(classifyCaptureFailure(error).message));
					setPhase("error");
					stopCapture();
				}
			});
			await session.open();
			if (!mountedRef.current || previewSessionRef.current !== session) {
				session.dispose();
				return;
			}
			busyRef.current = false;
			setPermissionState("granted");
			setPhase("preview");
			await prepareCapture();
			await captureRef.current?.warmPreview();
			await captureRef.current?.warmPreview();
			if (!mountedRef.current || previewSessionRef.current !== session) return;
			setPreviewWarmed(true);
			setStatusAnnouncement(
				t("cameraIsReadyPlaceYour"),
			);
		} catch (error) {
			session?.dispose();
			if (session && previewSessionRef.current === session) previewSessionRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;
			if (userCancelledRef.current || isAbortLike(error)) {
				setPhase("idle");
				setStatusAnnouncement(t("cameraOpeningCancelled"));
				return;
			}
			const failure = classifyCaptureFailure(error);
			if (failure.phase === "denied") setPermissionState("denied");
			setCaptureError(label(failure.message));
			setPhase(failure.phase);
			setStatusAnnouncement(label(failure.message));
		}
	}, [hasTemplate, prepareCapture, stopCapture, t, label]);

	const runCaptureAttempt = useCallback(async () => {
		if (!signTemplate || !isSignTemplateAvailable(signTemplate, policy.allowedTemplateStatuses)) return;
		const video = videoRef.current;
		if (!video || !mountedRef.current) return;

		busyRef.current = true;
		userCancelledRef.current = false;
		setRecordingMs(0);
		setLiveHintKey("");

		const controller = new AbortController();
		attemptAbortRef.current = controller;

		let capture: ReturnType<typeof createPracticeCapture> | null = null;
		try {
			await prepareCapture();
			capture = captureRef.current;
			if (!capture || controller.signal.aborted) return;
			const preview = previewSessionRef.current;
			previewSessionRef.current = null;
			const result = await capture.startAttempt(signTemplate.url, {
				review: { ...DEFAULT_TEMPLATE_REVIEW, policyAllowed: hasTemplate },
				signal: controller.signal,
				previewSession: preview ?? undefined,
				durationPreference,
				customDurationMs,
			});
			clearRecordingTimer();
			capture.dispose();
			preparationRef.current = null;
			setModelReady(false);
			if (captureRef.current === capture) captureRef.current = null;
			if (attemptAbortRef.current === controller) attemptAbortRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;

			const previous = coachHistory.current.get(entryId);
			result.previousComponents = previous?.components;
			result.adviceVariant = (previous?.count ?? 0) % 2;
			coachHistory.current.set(entryId, {components:result.components ?? previous?.components,count:(previous?.count ?? 0)+1});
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
			const need = needHandsRef.current;
			// One-hand signs never ask for a second hand; hand reasons get the matching tip instead of the generic one.
			const handTip = need && result.reasons.some(r => HAND_REASONS.has(r))
				? t(need === "one" ? "tipKeepSigningHandInView" : "tipKeepBothHandsInView") : null;
			const reasons = handTip ? result.reasons.filter(r => !HAND_REASONS.has(r)) : result.reasons;
			const tips = (result.quality.usable ? mapCameraReasonsToVi(reasons) : cameraQualityTips(reasons)).map(label);
			if (handTip) tips.unshift(handTip);
			const slowDeviceMessage = result.quality.fps > 0 && result.quality.fps < 8
				? t("yourDeviceProcessesFramesSecond", { fps: result.quality.fps.toFixed(1), mode: delegateRef.current ?? t("unspecified") })
				: undefined;
			// Unusable captures are feedback, not scored attempts; never pollute the server's best score.
			if (!result.quality.usable) {
				setPendingSubmission(null);
				setUnscorableStreak(previous => previous + 1);
				setCompleted({payload, rawAttempt: result, tips: tips.slice(0, 1), slowDeviceMessage, unscorable: true,
					verdict: {passed: false, bypass: false, bestScore: null, unlocked: false}});
				setPhase("result");
				setStatusAnnouncement(t("couldnTScoreThisPractice2"));
				return;
			}
			await sendAttemptPayload({
				payload,
				rawAttempt: result,
				tips,
				slowDeviceMessage,
				unscorable: !result.quality.usable,
			});
		} catch (error) {
			clearRecordingTimer();
			capture?.dispose();
			preparationRef.current = null;
			setModelReady(false);
			if (capture && captureRef.current === capture) captureRef.current = null;
			if (attemptAbortRef.current === controller) attemptAbortRef.current = null;
			busyRef.current = false;
			if (!mountedRef.current) return;

			if (userCancelledRef.current || isAbortLike(error)) {
				setModelProgress(null);
				setRecordingMs(0);
				setPhase("idle");
				setStatusAnnouncement(t("cameraPracticeAttemptStopped"));
				return;
			}
			const failure = classifyCaptureFailure(error);
			if (failure.phase === "denied") setPermissionState("denied");
			setModelProgress(null);
			setRecordingMs(0);
			setCaptureError(label(failure.message));
			setPhase(failure.phase);
			setStatusAnnouncement(label(failure.message));
		}
	}, [
		clearRecordingTimer,
		entryId,
		hasTemplate,
		policy,
		sendAttemptPayload,
		signTemplate,
		prepareCapture,
		durationPreference,
		customDurationMs, t, label
	]);

	const startCountdownAndRecord = useCallback(() => {
		if (busyRef.current || phaseRef.current !== "preview" || !modelReady || !previewWarmed)
			return;
		userCancelledRef.current = false;
		void captureRef.current?.warmPreview().catch((error) => {
			if (!mountedRef.current || userCancelledRef.current || isAbortLike(error)) return;
			stopCapture();
			setCaptureError(label(classifyCaptureFailure(error).message));
			setPhase("error");
		});
		setCountdown(COUNTDOWN_SECONDS);
		setPhase("countdown");
		setStatusAnnouncement(t("getReadyToSign2", { seconds: COUNTDOWN_SECONDS }));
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
	}, [clearCountdownTimer, runCaptureAttempt, modelReady, previewWarmed, stopCapture, t, label]);

	const cancelActive = useCallback(() => {
		const previousPhase = phaseRef.current;
		userCancelledRef.current = true;
		if (previousPhase === "countdown") {
			clearCountdownTimer();
			setPhase("preview");
			setStatusAnnouncement(
				t("countdownCancelledTheCameraIs"),
			);
			return;
		}
		stopCapture();
		setModelProgress(null);
		setRecordingMs(0);
		setPhase(hasTemplate ? "idle" : "no_template");
		setStatusAnnouncement(
			previousPhase === "loading_model"
				? t("modelLoadingCancelled")
				: previousPhase === "recording"
					? t("recordingStoppedYouCanTurn")
					: t("cameraTurnedOff"),
		);
	}, [clearCountdownTimer, hasTemplate, stopCapture, t]);

	const submitBypass = useCallback(
		async (reason: CameraBypassReason) => {
			if (busyRef.current || lessonStaleRef.current) return;
			if (!policy.bypassReasons.includes(reason)) return;
			if ((reason === 'NO_CAMERA' || reason === 'PERMISSION_DENIED') && cameraUnavailableReason(phaseRef.current, policy) !== reason) return;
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
		unscorableStreak,
		bestLocalScore,
		phase,
		modelLoadSlow,
		modelReady: modelReady && previewWarmed,
		recordingCapMs,
		durationPreference,
		changeDurationPreference,
		customDurationMs,
		changeCustomDuration,
		hasTemplate,
		countdown,
		recordingMs,
		modelProgress,
		cpuFallbackNotice,
		needHands,
		liveHintKey,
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
