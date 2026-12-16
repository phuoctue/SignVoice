"use client";

import {
	AlertCircle,
	ArrowRight,
	Camera,
	CameraOff,
	Check,
	CheckCircle2,
	Eye,
	Loader2,
	RotateCcw,
	ShieldCheck,
	Square,
	Video,
	X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LearningStudyMessages } from "../../../../../components/learning-study-messages";
import { Button } from "../../../../../components/ui-app/button";
import { SignVideo } from "../../../../../components/ui/sign-video";
import {
	buildScoredAttemptPayload,
	type CameraAttemptPayload,
	type CameraPolicy,
	DEFAULT_CAMERA_POLICY,
	generateAttemptId,
	mapCameraReasonsToVi,
	type SignTemplateRef,
} from "../../../../../lib/camera-practice-api";
import { useT } from "../../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../../lib/i18n/study-label";
import type {
	AttemptResult,
	CameraSession,
	createPracticeCapture,
} from "../../../../../lib/sign-practice/capture";
import type { TemplateReview } from "../../../../../lib/sign-practice/types";
import { classifyCaptureFailure } from "../camera-practice/use-camera-practice";
import {
	type CameraFallbackReason,
	type ReviewStagePhase,
	resolveWordReviewMode,
	type WordRecallOutcome,
} from "./camera-review-model";
import "./camera-review.css";

const COUNTDOWN_SECONDS = 3;
const DEFAULT_RECORDING_MS = 4_500;
const DEFAULT_TEMPLATE_REVIEW: TemplateReview = {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: false,
};

export type CameraRecallScoredInfo = {
	outcome: WordRecallOutcome;
	payload?: CameraAttemptPayload;
	rawAttempt?: AttemptResult;
};

export type CameraRecallCardProps = {
	entryId: string;
	word: string;
	meaning?: string;
	promptLabel?: string;
	sampleVideoUrl?: string;
	samplePosterUrl?: string;
	signTemplate?: SignTemplateRef | null;
	cameraExempt?: boolean;
	policy?: CameraPolicy;
	forceSelfCheckReason?: CameraFallbackReason;
	initialOutcome?: WordRecallOutcome;
	continueLabel?: string;
	onResult: (info: CameraRecallScoredInfo) => void;
	onContinue?: () => void;
};

function CameraRecallCardInner({
	entryId,
	word,
	meaning,
	promptLabel,
	sampleVideoUrl,
	samplePosterUrl,
	signTemplate,
	cameraExempt = false,
	policy = DEFAULT_CAMERA_POLICY,
	forceSelfCheckReason,
	initialOutcome,
	continueLabel,
	onResult,
	onContinue,
}: CameraRecallCardProps) {
	const t = useT("learningStudy");
	const label = useStudyLabel();

	const [cameraAvailable, setCameraAvailable] = useState(
		() => typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function",
	);
	const [permissionDenied, setPermissionDenied] = useState(false);
	const [cameraUnsupported, setCameraUnsupported] = useState(false);
	const [manualSelfCheck, setManualSelfCheck] = useState(false);

	const resolution = resolveWordReviewMode({
		signTemplate,
		cameraExempt,
		policy,
		cameraAvailable,
		permissionDenied,
		cameraUnsupported,
		manualSelfCheck,
		forceSelfCheckReason,
	});

	const [cameraState, setCameraState] = useState<
		"off" | "requesting" | "preview" | "countdown" | "recording" | "scored"
	>(() => (initialOutcome ? "scored" : "off"));
	const [modelReady, setModelReady] = useState(false);
	const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
	const [recordingMs, setRecordingMs] = useState(0);
	const [captureError, setCaptureError] = useState("");
	const [tips, setTips] = useState<string[]>([]);
	const [unscorable, setUnscorable] = useState(false);
	const [outcome, setOutcome] = useState<WordRecallOutcome | undefined>(initialOutcome);
	const [selfCheckRevealed, setSelfCheckRevealed] = useState(Boolean(initialOutcome));
	const [announcement, setAnnouncement] = useState("");

	const videoRef = useRef<HTMLVideoElement | null>(null);
	const previewRef = useRef<CameraSession | null>(null);
	const captureRef = useRef<ReturnType<typeof createPracticeCapture> | null>(null);
	const prepareRef = useRef<Promise<void> | null>(null);
	const lifetimeAbortRef = useRef<AbortController | null>(null);
	const attemptAbortRef = useRef<AbortController | null>(null);
	const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const mountedRef = useRef(true);
	const onResultRef = useRef(onResult);
	onResultRef.current = onResult;

	const clearTimers = useCallback(() => {
		if (countdownTimerRef.current) {
			clearInterval(countdownTimerRef.current);
			countdownTimerRef.current = null;
		}
		if (recordingTimerRef.current) {
			clearInterval(recordingTimerRef.current);
			recordingTimerRef.current = null;
		}
	}, []);

	const stopAllCamera = useCallback(() => {
		clearTimers();
		attemptAbortRef.current?.abort();
		attemptAbortRef.current = null;
		if (captureRef.current) {
			captureRef.current.dispose();
			captureRef.current = null;
		}
		prepareRef.current = null;
		if (previewRef.current) {
			previewRef.current.dispose();
			previewRef.current = null;
		}
		setModelReady(false);
		setRecordingMs(0);
	}, [clearTimers]);

	useEffect(() => {
		mountedRef.current = true;
		const controller = new AbortController();
		lifetimeAbortRef.current = controller;

		const handleHide = () => {
			if (!document.hidden) return;
			stopAllCamera();
			if (mountedRef.current) {
				setCameraState((prev) => (prev === "scored" ? prev : "off"));
			}
		};
		const handlePageHide = () => {
			stopAllCamera();
		};
		document.addEventListener("visibilitychange", handleHide);
		window.addEventListener("pagehide", handlePageHide);
		return () => {
			mountedRef.current = false;
			controller.abort();
			stopAllCamera();
			document.removeEventListener("visibilitychange", handleHide);
			window.removeEventListener("pagehide", handlePageHide);
		};
	}, [stopAllCamera]);

	const prepareTemplateCapture = useCallback((): Promise<void> => {
		if (prepareRef.current) return prepareRef.current;
		if (!signTemplate) return Promise.resolve();
		const pending = (async () => {
			const { createPracticeCapture: createCapture } = await import(
				"../../../../../lib/sign-practice/capture"
			);
			const video = videoRef.current;
			if (!video || !mountedRef.current || lifetimeAbortRef.current?.signal.aborted) {
				prepareRef.current = null;
				return;
			}
			const capture = createCapture({
				video,
				signal: lifetimeAbortRef.current?.signal,
				onState: (state) => {
					if (!mountedRef.current || lifetimeAbortRef.current?.signal.aborted) return;
					if (state === "recording") {
						setCameraState("recording");
						setAnnouncement(t("crRecordingProgressLabel"));
					}
				},
				onRecordingStart: () => {
					if (!mountedRef.current) return;
					const startedAt = Date.now();
					if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
					recordingTimerRef.current = setInterval(() => {
						setRecordingMs(Math.min(Date.now() - startedAt, DEFAULT_RECORDING_MS));
					}, 100);
				},
			});
			captureRef.current = capture;
			await capture.prepare(signTemplate.url, {
				review: { ...DEFAULT_TEMPLATE_REVIEW, policyAllowed: true },
			});
			if (!mountedRef.current || captureRef.current !== capture) return;
			setModelReady(true);
		})();
		prepareRef.current = pending;
		return pending;
	}, [signTemplate, t]);

	const openCamera = useCallback(async () => {
		if (!signTemplate || !videoRef.current) return;
		setCaptureError("");
		setTips([]);
		setUnscorable(false);
		setCameraState("requesting");
		setAnnouncement(t("waitingForCameraPermission"));
		let session: CameraSession | null = null;
		try {
			const { CameraSession: CameraSessionCtor } = await import(
				"../../../../../lib/sign-practice/capture"
			);
			if (!mountedRef.current) return;
			session = new CameraSessionCtor({
				video: videoRef.current,
				signal: lifetimeAbortRef.current?.signal,
			});
			previewRef.current = session;
			void prepareTemplateCapture().catch((err) => {
				if (!mountedRef.current) return;
				const failure = classifyCaptureFailure(err);
				if (failure.phase === "unsupported") setCameraUnsupported(true);
				setCaptureError(label(failure.message));
				stopAllCamera();
				setCameraState("off");
			});
			await session.open();
			if (!mountedRef.current || previewRef.current !== session) {
				session.dispose();
				return;
			}
			setCameraState("preview");
			await prepareTemplateCapture();
			await captureRef.current?.warmPreview().catch(() => {});
		} catch (err) {
			session?.dispose();
			if (previewRef.current === session) previewRef.current = null;
			if (!mountedRef.current) return;
			const failure = classifyCaptureFailure(err);
			if (failure.phase === "denied") setPermissionDenied(true);
			else if (failure.phase === "no_camera") setCameraAvailable(false);
			else if (failure.phase === "unsupported") setCameraUnsupported(true);
			setCaptureError(label(failure.message));
			setCameraState("off");
			setAnnouncement(label(failure.message));
		}
	}, [label, prepareTemplateCapture, signTemplate, stopAllCamera, t]);

	const runRecording = useCallback(async () => {
		if (!signTemplate || !videoRef.current || !mountedRef.current) return;
		setRecordingMs(0);
		const controller = new AbortController();
		attemptAbortRef.current = controller;
		let capture: ReturnType<typeof createPracticeCapture> | null = null;
		try {
			await prepareTemplateCapture();
			capture = captureRef.current;
			if (!capture || controller.signal.aborted) return;
			const preview = previewRef.current;
			previewRef.current = null;
			const rawAttempt = await capture.startAttempt(signTemplate.url, {
				review: { ...DEFAULT_TEMPLATE_REVIEW, policyAllowed: true },
				signal: controller.signal,
				previewSession: preview ?? undefined,
				durationPreference: "custom",
				customDurationMs: DEFAULT_RECORDING_MS,
			});
			clearTimers();
			capture.dispose();
			prepareRef.current = null;
			setModelReady(false);
			if (captureRef.current === capture) captureRef.current = null;
			if (attemptAbortRef.current === controller) attemptAbortRef.current = null;
			if (!mountedRef.current) return;

			const attemptId = generateAttemptId();
			const payload = buildScoredAttemptPayload({
				attemptId,
				entryId,
				score: rawAttempt.score,
				quality: rawAttempt.quality,
				reasons: rawAttempt.reasons,
				durationMs: rawAttempt.durationMs,
				templateVersion: signTemplate.version,
				policy,
			});
			const scorePercent = Math.round(payload.score * 100);
			const qualityPercent = Math.round(payload.quality * 100);
			const passed = payload.outcome === "PASS";
			const nextTips = mapCameraReasonsToVi(rawAttempt.reasons).map(label);
			setTips(nextTips);
			setUnscorable(!rawAttempt.quality.usable);
			const nextOutcome: WordRecallOutcome = {
				passed,
				mode: "camera",
				scorePercent,
				qualityPercent,
				attemptId,
			};
			setOutcome(nextOutcome);
			setCameraState("scored");
			setAnnouncement(
				passed
					? t("crScorePassed", { score: scorePercent })
					: t("crScoreRetry", { score: scorePercent, threshold: Math.round(policy.thresholds.score * 100) }),
			);
			onResultRef.current({ outcome: nextOutcome, payload, rawAttempt });
		} catch (err) {
			clearTimers();
			capture?.dispose();
			prepareRef.current = null;
			setModelReady(false);
			if (captureRef.current === capture) captureRef.current = null;
			if (!mountedRef.current) return;
			if (err instanceof Error && err.name === "AbortError") {
				setCameraState("off");
				return;
			}
			const failure = classifyCaptureFailure(err);
			if (failure.phase === "denied") setPermissionDenied(true);
			else if (failure.phase === "no_camera") setCameraAvailable(false);
			else if (failure.phase === "unsupported") setCameraUnsupported(true);
			setCaptureError(label(failure.message));
			setCameraState("off");
		}
	}, [clearTimers, entryId, label, policy, prepareTemplateCapture, signTemplate, t]);

	const startCountdownAndRecord = useCallback(() => {
		if (!modelReady || cameraState !== "preview") return;
		setCountdown(COUNTDOWN_SECONDS);
		setCameraState("countdown");
		let left = COUNTDOWN_SECONDS;
		if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
		countdownTimerRef.current = setInterval(() => {
			left -= 1;
			if (left <= 0) {
				if (countdownTimerRef.current) {
					clearInterval(countdownTimerRef.current);
					countdownTimerRef.current = null;
				}
				void runRecording();
			} else {
				setCountdown(left);
			}
		}, 1_000);
	}, [cameraState, modelReady, runRecording]);

	const handleCancelCamera = useCallback(() => {
		stopAllCamera();
		setCameraState("off");
	}, [stopAllCamera]);

	const handleRetry = useCallback(() => {
		stopAllCamera();
		setOutcome(undefined);
		setTips([]);
		setUnscorable(false);
		setCaptureError("");
		setSelfCheckRevealed(false);
		setCameraState("off");
	}, [stopAllCamera]);

	const handleSelfCheckDecision = useCallback(
		(passed: boolean) => {
			const nextOutcome: WordRecallOutcome = {
				passed,
				mode: "self_check",
				fallbackReason: resolution.fallbackReason,
			};
			setOutcome(nextOutcome);
			setCameraState("scored");
			setAnnouncement(passed ? t("crSelfCheckPassedBadge") : t("crSelfCheckFailedBadge"));
			onResultRef.current({ outcome: nextOutcome });
		},
		[resolution.fallbackReason, t],
	);

	// Keyboard shortcuts: Space/Enter starts, R retries from result, Escape cancels camera/countdown/recording.
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			const tag = target?.tagName;
			if (
				tag === "INPUT" ||
				tag === "TEXTAREA" ||
				tag === "SELECT" ||
				target?.isContentEditable
			) {
				return;
			}
			if (event.key === "Escape") {
				if (cameraState === "requesting" || cameraState === "preview" || cameraState === "countdown") {
					event.preventDefault();
					handleCancelCamera();
				} else if (cameraState === "recording") {
					event.preventDefault();
					captureRef.current?.cancel();
				}
				return;
			}
			if ((event.key === "r" || event.key === "R") && outcome) {
				event.preventDefault();
				handleRetry();
				return;
			}
			if ((event.key === " " || event.key === "Enter") && tag !== "BUTTON" && tag !== "A") {
				if (!outcome && resolution.mode === "camera" && cameraState === "off") {
					event.preventDefault();
					void openCamera();
				} else if (!outcome && resolution.mode === "camera" && cameraState === "preview" && modelReady) {
					event.preventDefault();
					startCountdownAndRecord();
				} else if (!outcome && resolution.mode === "self_check" && !selfCheckRevealed) {
					event.preventDefault();
					setSelfCheckRevealed(true);
				}
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		cameraState,
		handleCancelCamera,
		handleRetry,
		modelReady,
		openCamera,
		outcome,
		resolution.mode,
		selfCheckRevealed,
		startCountdownAndRecord,
	]);

	const stagePhase: ReviewStagePhase = outcome
		? "result"
		: resolution.mode === "camera"
			? cameraState === "preview" || cameraState === "countdown" || cameraState === "recording"
				? "signing"
				: "ready"
			: selfCheckRevealed
				? "signing"
				: "ready";

	const stageVisible =
		resolution.mode === "camera" &&
		(cameraState === "requesting" ||
			cameraState === "preview" ||
			cameraState === "countdown" ||
			cameraState === "recording");

	const thresholdPercent = Math.round(policy.thresholds.score * 100);
	const recPercent = Math.min(100, Math.round((recordingMs / DEFAULT_RECORDING_MS) * 100));

	const fallbackCopy = (reason: CameraFallbackReason) => {
		switch (reason) {
			case "no_template":
				return t("crFallbackNoTemplate");
			case "no_camera":
				return t("crFallbackNoCamera");
			case "permission_denied":
				return t("crFallbackPermissionDenied");
			case "unsupported":
				return t("crFallbackUnsupported");
			case "manual":
				return t("crFallbackManual");
			case "order_not_approved":
				return t("crFallbackOrderNotApproved");
			default:
				return "";
		}
	};

	const canUseCameraAgain =
		!forceSelfCheckReason &&
		!cameraExempt &&
		Boolean(signTemplate) &&
		cameraAvailable &&
		!permissionDenied &&
		!cameraUnsupported;

	return (
		<div
			className="cr-shell"
			data-testid="camera-recall-card"
			data-phase={stagePhase}
			data-mode={resolution.mode}
			data-fallback={resolution.fallbackReason}
		>
			<div className="sr-only" role="status" aria-live="polite">
				{announcement}
			</div>

			<ol className="cr-stepper" aria-label={t("crProgressStepsAria")}>
				<li
					className="cr-step"
					data-state={stagePhase === "ready" ? "active" : "done"}
					aria-current={stagePhase === "ready" ? "step" : undefined}
				>
					<span className="cr-step-num" aria-hidden="true">1</span>
					<span>{t("crStepReady")}</span>
				</li>
				<li
					className="cr-step"
					data-state={stagePhase === "signing" ? "active" : stagePhase === "result" ? "done" : "pending"}
					aria-current={stagePhase === "signing" ? "step" : undefined}
				>
					<span className="cr-step-num" aria-hidden="true">2</span>
					<span>{t("crStepSign")}</span>
				</li>
				<li
					className="cr-step"
					data-state={stagePhase === "result" ? "active" : "pending"}
					aria-current={stagePhase === "result" ? "step" : undefined}
				>
					<span className="cr-step-num" aria-hidden="true">3</span>
					<span>{t("crStepResult")}</span>
				</li>
			</ol>

			<section className="cr-prompt-card" aria-label={promptLabel ?? t("crSignTargetPrompt")}>
				<span className="cr-prompt-kicker">{promptLabel ?? t("crSignTargetPrompt")}</span>
				<h2 className="cr-prompt-word" lang="vi" data-testid="camera-recall-word">
					{word}
				</h2>
				{meaning && (
					<p className="cr-prompt-meaning" lang="vi">
						{t("crMeaningPrefix")} {meaning}
					</p>
				)}
			</section>

			<section className="cr-camera-card">
				{resolution.mode === "camera" && (
					<p className="cr-privacy-pill" data-testid="camera-recall-privacy">
						<ShieldCheck size={16} aria-hidden="true" />
						<span>{t("crPrivacyNote")}</span>
					</p>
				)}

				{resolution.mode === "self_check" && resolution.fallbackReason !== "none" && (
					<div className="cr-fallback-banner" role="status" data-testid="camera-recall-fallback-banner">
						<AlertCircle size={17} aria-hidden="true" />
						<span>{fallbackCopy(resolution.fallbackReason)}</span>
					</div>
				)}

				{captureError && (
					<div className="cr-fallback-banner" role="alert">
						<AlertCircle size={17} aria-hidden="true" />
						<span>{captureError}</span>
					</div>
				)}

				{/* Keep <video> mounted whenever a template exists so CameraSession always has a target element */}
				<div
					className={`cr-viewport${cameraState === "recording" ? " is-recording" : ""}${stageVisible ? "" : " is-hidden"}`}
					data-testid="camera-recall-viewport"
					aria-hidden={!stageVisible}
				>
					<video
						ref={videoRef}
						className="cr-video-mirrored"
						playsInline
						muted
						preload="none"
						aria-label={t("cameraPracticePreviewFor", { word })}
					/>
					<div className="cr-guide-frame" aria-hidden="true">
						<span className="cr-corner tl" />
						<span className="cr-corner tr" />
						<span className="cr-corner bl" />
						<span className="cr-corner br" />
					</div>
					<span className="cr-viewport-guide-note">{t("crHandGuideHint")}</span>

					{cameraState === "requesting" && (
						<div className="cr-overlay">
							<Loader2 size={28} className="cam-spin" aria-hidden="true" />
							<p>{t("waitingForCameraPermission")}</p>
						</div>
					)}

					{cameraState === "countdown" && (
						<div className="cr-overlay" data-testid="camera-recall-countdown">
							<span className="cr-countdown-badge">{countdown}</span>
							<p>{t("crCountdownHint", { word })}</p>
						</div>
					)}

					{cameraState === "recording" && (
						<div className="cr-rec-hud" data-testid="camera-recall-recording-hud">
							<span className="cr-rec-dot" aria-hidden="true" />
							<span>
								{t("recordingSLeft", {
									seconds: Math.max(0, (DEFAULT_RECORDING_MS - recordingMs) / 1000).toFixed(1),
								})}
							</span>
							<div
								className="cr-rec-track"
								role="progressbar"
								aria-label={t("recordingProgress")}
								aria-valuemin={0}
								aria-valuemax={100}
								aria-valuenow={recPercent}
							>
								<div className="cr-rec-fill" style={{ width: `${recPercent}%` }} />
							</div>
						</div>
					)}
				</div>

				{/* READY STATE — Camera Mode (Camera OFF until user taps Bật camera) */}
				{!outcome && resolution.mode === "camera" && cameraState === "off" && (
					<>
						<div className="cr-launchpad" data-testid="camera-recall-launchpad">
							<span className="cr-launchpad-icon" aria-hidden="true">
								<Camera size={26} />
							</span>
							<strong>{t("crCameraOffTitle")}</strong>
							<p>{t("crCameraOffHint")}</p>
						</div>
						<div className="cr-actions">
							<Button
								type="button"
								onClick={() => void openCamera()}
								data-testid="camera-recall-open-btn"
							>
								<Camera size={18} aria-hidden="true" />
								{t("crTurnOnCamera")}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => setManualSelfCheck(true)}
								data-testid="camera-recall-selfcheck-btn"
							>
								<Eye size={17} aria-hidden="true" />
								{t("crUseSelfCheck")}
							</Button>
						</div>
					</>
				)}

				{/* PREVIEW / COUNTDOWN / RECORDING CONTROLS */}
				{!outcome && resolution.mode === "camera" && cameraState === "preview" && (
					<div className="cr-actions" data-testid="camera-recall-preview-controls">
						<Button
							type="button"
							disabled={!modelReady}
							onClick={startCountdownAndRecord}
							data-testid="camera-recall-record-btn"
						>
							<Video size={18} aria-hidden="true" />
							{modelReady ? t("crRecordSign") : t("preparing")}
						</Button>
						<Button
							type="button"
							variant="outline"
							onClick={handleCancelCamera}
							data-testid="camera-recall-stop-btn"
						>
							<CameraOff size={17} aria-hidden="true" />
							{t("crTurnOffCamera")}
						</Button>
					</div>
				)}

				{!outcome && resolution.mode === "camera" && (cameraState === "requesting" || cameraState === "countdown") && (
					<div className="cr-actions">
						<Button type="button" variant="outline" onClick={handleCancelCamera}>
							<X size={16} aria-hidden="true" />
							{t("cancelCountdown")}
						</Button>
					</div>
				)}

				{!outcome && resolution.mode === "camera" && cameraState === "recording" && (
					<div className="cr-actions">
						<Button
							type="button"
							variant="outline"
							onClick={() => captureRef.current?.cancel()}
							data-testid="camera-recall-stop-rec-btn"
						>
							<Square size={15} aria-hidden="true" />
							{t("crStopRecording")}
						</Button>
					</div>
				)}

				{/* SELF-CHECK FALLBACK (NO camera / NO template / manual) — NEVER multiple choice or typing */}
				{!outcome && resolution.mode === "self_check" && (
					<div className="cr-shell" data-testid="camera-recall-selfcheck-stage">
						{!selfCheckRevealed ? (
							<>
								<div className="cr-launchpad">
									<span className="cr-launchpad-icon" aria-hidden="true">
										<Eye size={26} />
									</span>
									<strong>{t("crSelfCheckPrompt")}</strong>
								</div>
								<div className="cr-actions">
									<Button
										type="button"
										onClick={() => setSelfCheckRevealed(true)}
										data-testid="self-check-reveal-btn"
									>
										<Eye size={18} aria-hidden="true" />
										{t("crRevealSampleVideo")}
									</Button>
									{manualSelfCheck && canUseCameraAgain && (
										<Button
											type="button"
											variant="outline"
											onClick={() => setManualSelfCheck(false)}
										>
											<Camera size={17} aria-hidden="true" />
											{t("crSwitchToCamera")}
										</Button>
									)}
								</div>
							</>
						) : (
							<div className="cr-reference-box" data-testid="self-check-video-box">
								<h3>{t("crCompareSampleTitle")}</h3>
								{sampleVideoUrl ? (
									<SignVideo
										key={`sc-${entryId}`}
										src={sampleVideoUrl}
										poster={samplePosterUrl}
										label={t("sampleVideo", { word })}
										maskAnswer={false}
									/>
								) : (
									<p className="cr-prompt-meaning">{t("thisSignHasNoVideo")}</p>
								)}
								<div className="cr-selfcheck-rate">
									<strong>{t("crSelfCheckQuestion")}</strong>
									<div className="cr-selfcheck-buttons">
										<Button
											type="button"
											onClick={() => handleSelfCheckDecision(true)}
											data-testid="self-check-pass-btn"
										>
											<Check size={18} aria-hidden="true" />
											{t("crSelfCheckCorrect")}
										</Button>
										<Button
											type="button"
											variant="outline"
											onClick={() => handleSelfCheckDecision(false)}
											data-testid="self-check-fail-btn"
										>
											<RotateCcw size={17} aria-hidden="true" />
											{t("crSelfCheckWrong")}
										</Button>
									</div>
								</div>
							</div>
						)}
					</div>
				)}

				{/* RESULT STATE — Shows score/feedback + reveals reference video to compare */}
				{outcome && (
					<div className="cr-shell" data-testid="camera-recall-result">
						<div
							className="cr-result-banner"
							data-tone={outcome.passed ? "pass" : "retry"}
							role="status"
						>
							<span className="cr-result-title">
								{outcome.passed ? (
									<CheckCircle2 size={20} aria-hidden="true" />
								) : (
									<RotateCcw size={19} aria-hidden="true" />
								)}
								{outcome.mode === "camera"
									? unscorable
										? t("crScoreUnscorable")
										: outcome.passed
											? t("crScorePassed", { score: outcome.scorePercent ?? 0 })
											: t("crScoreRetry", {
													score: outcome.scorePercent ?? 0,
													threshold: thresholdPercent,
												})
									: outcome.passed
										? t("crSelfCheckPassedBadge")
										: t("crSelfCheckFailedBadge")}
							</span>
						</div>

						{tips.length > 0 && !outcome.passed && (
							<ul className="cr-tips-list">
								{tips.map((tip) => (
									<li key={tip}>{tip}</li>
								))}
							</ul>
						)}

						{sampleVideoUrl && (
							<div className="cr-reference-box" data-testid="camera-recall-reference-video">
								<h3>{t("crCompareSampleTitle")}</h3>
								<SignVideo
									key={`ref-${entryId}`}
									src={sampleVideoUrl}
									poster={samplePosterUrl}
									label={t("sampleVideo", { word })}
									maskAnswer={false}
								/>
							</div>
						)}

						<div className="cr-actions">
							<Button
								type="button"
								variant={outcome.passed ? "outline" : "default"}
								onClick={handleRetry}
								data-testid="camera-recall-retry-btn"
							>
								<RotateCcw size={17} aria-hidden="true" />
								{t("crRetryWord")}
							</Button>
							{onContinue && (
								<Button
									type="button"
									variant={outcome.passed ? "default" : "outline"}
									onClick={onContinue}
									data-testid="camera-recall-continue-btn"
								>
									{continueLabel ?? t("crContinue")}
									<ArrowRight size={17} aria-hidden="true" />
								</Button>
							)}
						</div>
					</div>
				)}

				<p className="cr-kbd-note">{t("crKeyboardHint")}</p>
			</section>
		</div>
	);
}

export function CameraRecallCard(props: CameraRecallCardProps) {
	return (
		<LearningStudyMessages>
			<CameraRecallCardInner {...props} />
		</LearningStudyMessages>
	);
}
