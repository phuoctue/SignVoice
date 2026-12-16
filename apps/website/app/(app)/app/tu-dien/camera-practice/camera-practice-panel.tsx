"use client";
import { AttemptAdvice } from "../../../../../components/learning-support";

import {
	AlertCircle,
	Camera,
	CameraOff,
	CheckCircle2,
	ChevronDown,
	Eye,
	Gauge,
	TriangleAlert,
	Info,
	Loader2,
	Maximize,
	RefreshCw,
	ShieldCheck,
	Sparkles,
	Square,
	Video,
	X,
} from "lucide-react";
import { memo, type ReactNode, useEffect, useRef, useState } from "react";
import { useT } from "../../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../../lib/i18n/study-label";
import {
	type CameraAttemptVerdict,
	type CameraPolicy,
	type CameraStatus,
	cameraPracticeMode,
	cameraUnavailableReason,
	qualityLevelLabel,
	type SessionRequest,
	type SignTemplateRef,
} from "../../../../../lib/camera-practice-api";
import { ScoringReportButton } from "../../../../../components/scoring-report-button";
import { decodeHints, type HandsNeeded } from "./guidance";
import { useCameraPractice } from "./use-camera-practice";
import { cameraPerformanceGuidance } from "./performance-guidance";
import "./camera-practice.css";

export type CameraPracticePanelProps = {
	cameraExempt?: boolean;
	topicId: string;
	entryId: string;
	assignmentId?: string;
	wordLabel: string;
	wordStage: "LEARNING" | "REMEMBERED" | "REVIEW";
	cameraStatus: CameraStatus;
	signTemplate: SignTemplateRef | null | undefined;
	sampleVideoUrl?: string;
	samplePosterUrl?: string;
	policy: CameraPolicy;
	request: SessionRequest;
	onAttemptConfirmed: (entryId: string, verdict: CameraAttemptVerdict) => void;
	onReviewSample: () => void;
	onPolicyStale?: () => void;
};

type ScoreThresholdMeterProps = {
	scorePercent: number | null;
	thresholdPercent: number;
	passed?: boolean;
	unscorable?: boolean;
	liveActive?: boolean;
	liveProgressPercent?: number;
	bestPercent?: number | null;
	scoreTestId?: string;
};

const ScoreThresholdMeter = memo(function ScoreThresholdMeter({
	scorePercent,
	thresholdPercent,
	passed = false,
	unscorable = false,
	liveActive = false,
	liveProgressPercent = 0,
	bestPercent,
	scoreTestId,
}: ScoreThresholdMeterProps) {
	const t = useT("learningStudy");
	const clampedThreshold = Math.max(0, Math.min(100, thresholdPercent));
	const clampedScore = scorePercent !== null ? Math.max(0, Math.min(100, scorePercent)) : null;
	const fillWidth = liveActive
		? Math.max(0, Math.min(100, liveProgressPercent))
		: clampedScore !== null
			? clampedScore
			: 0;
	const fillTone = liveActive
		? "tone-live"
		: passed
			? "tone-passed"
			: unscorable
				? "tone-warn"
				: clampedScore !== null
					? "tone-retry"
					: "tone-idle";

	const gapToPass =
		clampedScore !== null && !passed && !unscorable && clampedScore < clampedThreshold
			? clampedThreshold - clampedScore
			: 0;

	return (
		<div className="cam-score-meter" data-testid="camera-score-meter">
			<div className="cam-meter-head">
				<span className="cam-meter-label">
					{liveActive ? t("recordingProgress") : t("matchToSample")}
				</span>
				<span className="cam-meter-readout">
					{clampedScore !== null && !unscorable ? (
						<>
							<strong className={`cam-meter-value ${fillTone}`} data-testid={scoreTestId}>
								{clampedScore}/100
							</strong>
							<span className="cam-meter-target">{t("passAt", { threshold: clampedThreshold })}</span>
						</>
					) : liveActive ? (
						<span className="cam-meter-target">{t("goalPassAt", { threshold: clampedThreshold })}</span>
					) : (
						<span className="cam-meter-target">{t("passAt2", { threshold: clampedThreshold })}</span>
					)}
				</span>
			</div>

			<div
				className="cam-meter-track"
				role="progressbar"
				aria-label={t("matchToSampleAgainstA", { threshold: clampedThreshold })}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={clampedScore ?? 0}
				aria-valuetext={
					clampedScore !== null && !unscorable
						? t("outOf100PassMark", { score: clampedScore, threshold: clampedThreshold })
						: t("passMarkFrom", { threshold: clampedThreshold })
				}
			>
				<div
					className="cam-meter-pass-zone"
					style={{
						left: `${clampedThreshold}%`,
						width: `${100 - clampedThreshold}%`,
					}}
					aria-hidden="true"
				/>
				<div className={`cam-meter-fill ${fillTone}`} style={{ width: `${fillWidth}%` }} />
				<span
					className="cam-meter-threshold"
					style={{ left: `${clampedThreshold}%` }}
					data-testid="camera-threshold-marker"
					aria-hidden="true"
				/>
			</div>

			<div className="cam-meter-foot">
				<span>0%</span>
				<span className="cam-meter-pin-label">
					{gapToPass > 0
						? t("toGoToReachThe", { gap: gapToPass, threshold: clampedThreshold })
						: t("passMark", { threshold: clampedThreshold })}
				</span>
				<span>
					{bestPercent !== null && bestPercent !== undefined ? t("best", { best: bestPercent }) : "100%"}
				</span>
			</div>
		</div>
	);
});

function CameraPermissionSteps() {
	const t = useT("learningStudy");
	const bold = (chunks: ReactNode) => <strong>{chunks}</strong>;
	return (
		<ul className="cam-guide-list">
			<li>{t.rich("permissionBrowser", { b: bold })}</li>
			<li>{t.rich("permissionWindows", { b: bold })}</li>
		</ul>
	);
}

/** Pre-check: which hands THIS sign needs (from the v2 template classification), plus distance and light. */
function FramingGuide({ need }: { need: HandsNeeded | null }) {
	const t = useT("learningStudy");
	const [desktop, setDesktop] = useState(
		() => typeof window === "undefined" || window.matchMedia("(min-width: 900px)").matches,
	);
	useEffect(() => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
		const media = window.matchMedia("(min-width: 900px)");
		const sync = () => setDesktop(media.matches);
		sync();
		media.addEventListener("change", sync);
		return () => media.removeEventListener("change", sync);
	}, []);
	const alt = need === "one" ? t("framingDiagramOne") : need === "two" ? t("framingDiagramTwo") : t("framingDiagramGeneric");
	const diagram = (
		<svg viewBox="0 0 120 90" role="img" aria-label={alt} className="cam-framing-svg">
			<circle cx="60" cy="24" r="12" className="cam-fg-body" />
			<path d="M24 82 C24 56 40 46 60 46 C80 46 96 56 96 82" className="cam-fg-body" />
			<circle cx={need === "two" ? 38 : 82} cy="58" r="8" className="cam-fg-hand" />
			{need !== "one" && <circle cx={need === "two" ? 82 : 38} cy="58" r="8" className={need === "two" ? "cam-fg-hand" : "cam-fg-hand is-optional"} />}
			{need === "one" && <circle cx="38" cy="70" r="8" className="cam-fg-hand is-optional" />}
		</svg>
	);
	const list = (
		<ul className="cam-guide-list">
			<li><strong>{need === "one" ? t("framingOneHand") : need === "two" ? t("framingTwoHands") : t("framingHandsGeneric")}</strong></li>
			<li>{t("framingLight")}</li>
			<li>{t("framingEyeLevel")}</li>
		</ul>
	);
	if (desktop) {
		return (
			<div className="cam-framing-guide" data-testid="camera-framing-guide" data-hands={need ?? "unknown"}>
				{diagram}
				<div>
					<p className="cam-framing-title">{t("framingGuideTitle")}</p>
					{list}
				</div>
			</div>
		);
	}
	const handPill = need === "one" ? t("framingHandPillOne") : need === "two" ? t("framingHandPillTwo") : null;
	return (
		<details
			className="cam-framing-guide"
			data-testid="camera-framing-guide"
			data-hands={need ?? "unknown"}
		>
			<summary className="cam-framing-summary">
				<span className="cam-framing-summary-lead">
					<Info size={16} aria-hidden="true" />
					<span className="cam-framing-title">{t("framingGuideTitle")}</span>
					{handPill && <span className="cam-framing-pill">{handPill}</span>}
				</span>
				<ChevronDown size={16} className="cam-framing-chevron" aria-hidden="true" />
			</summary>
			<div className="cam-framing-body">
				{diagram}
				{list}
			</div>
		</details>
	);
}

/** Live recording feedback: text plus icon, never colour alone. */
function LiveChips({ value, need }: { value: string; need: HandsNeeded | null }) {
	const t = useT("learningStudy");
	const hints = decodeHints(value);
	if (!hints) return null;
	const chips: [string, boolean, string][] = [
		["hands", hints.hands === "ok",
			hints.hands === "ok" ? (need === "two" ? t("liveHandBoth") : t("liveHandOne"))
				: hints.hands === "second" ? t("liveHandSecond") : t("liveHandNone")],
		["edge", hints.hands === "none" || !hints.edge, hints.edge ? t("liveEdgeWarn") : t("liveEdgeOk")],
		["shoulders", hints.shoulders, hints.shoulders ? t("liveShouldersOk") : t("liveShouldersWarn")],
	];
	return (
		<div className="cam-live-chips" role="status" aria-label={t("liveChipsLabel")} data-testid="camera-live-chips"><ul className="cam-live-chip-list">
			{chips.map(([key, ok, text]) => (
				<li key={key} className={ok ? "cam-live-chip" : "cam-live-chip is-warn"} data-chip={key} data-ok={ok}>
					{ok ? <CheckCircle2 size={13} aria-hidden="true" /> : <TriangleAlert size={13} aria-hidden="true" />}
					{text}
				</li>
			))}
		</ul></div>
	);
}

function CaptureRecoveryTips({ phase }: { phase: string }) {
	const t = useT("learningStudy");
	const tips = phase === "no_camera" ? [t("recoveryNoCamera1"), t("recoveryNoCamera2")]
		: phase === "camera_busy" ? [t("recoveryBusy1"), t("recoveryBusy2")]
		: phase === "unsupported" ? [t("recoveryUnsupported1"), t("recoveryUnsupported2")] : [];
	return tips.length ? <ul className="cam-guide-list" data-testid="camera-recovery-tips">{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul> : null;
}

export function CameraPracticePanel(props: CameraPracticePanelProps) {
	const t = useT("learningStudy");
	const mode = cameraPracticeMode(
		props.signTemplate,
		props.policy,
		props.cameraExempt,
	);
	if (mode === "exempt") {
		return (
			<p className="cam-skip-line" data-testid="camera-exempt-card">
				{t("thisWordDoesnTNeed")}
			</p>
		);
	}
	if (mode === "optional" || mode === "no_template") {
		return (
			<div data-testid="camera-skip-note">
				<p className="cam-skip-line">{t("noCameraSampleForThis")}</p>
				<div className="cam-actions">
					<button type="button" className="study-button study-button-subtle" onClick={props.onReviewSample} data-testid="camera-skip-review-sample-btn">
						<Eye size={16} aria-hidden="true" />
						{t("reviewTheSample")}
					</button>
				</div>
			</div>
		);
	}
	return <ActiveCameraPracticePanel key={props.entryId} {...props} />;
}

function ActiveCameraPracticePanel({
	topicId,
	entryId,
	wordLabel,
	wordStage,
	cameraStatus,
	signTemplate,
	sampleVideoUrl,
	samplePosterUrl,
	policy,
	request,
	assignmentId,
	onAttemptConfirmed,
	onReviewSample,
	onPolicyStale,
}: CameraPracticePanelProps) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const practice = useCameraPractice({
		topicId,
		entryId,
		assignmentId,
		signTemplate,
		policy,
		request,
		onAttemptConfirmed,
		onPolicyStale,
	});

	const reportAttempt = practice.completed
		? {...practice.completed.payload, outcome: practice.completed.verdict.bypass ? 'BYPASS' as const : practice.completed.verdict.passed ? 'PASS' as const : 'FAIL' as const}
		: practice.pendingSubmission?.payload;
	const sampleVideoRef = useRef<HTMLVideoElement | null>(null);
	const resultHeadingRef = useRef<HTMLHeadingElement | null>(null);
	const performanceMessage = cameraPerformanceGuidance({
		fps: practice.completed?.rawAttempt?.quality.fps,
		reasons: practice.completed?.rawAttempt?.reasons,
		cpuFallback: practice.cpuFallbackNotice,
		modelLoadSlow: practice.modelLoadSlow,
	});
	const lowFpsResult = practice.completed?.rawAttempt?.reasons.includes("LOW_FPS") === true;

	useEffect(() => {
		const video = sampleVideoRef.current;
		if (video) {
			video.playbackRate = practice.slowSample ? 0.5 : 1;
		}
	}, [practice.slowSample]);

	useEffect(() => {
		if (practice.phase === "result" || practice.phase === "submit_error") {
			resultHeadingRef.current?.focus();
		}
	}, [practice.phase]);

	useEffect(() => {
		if (practice.phase !== "countdown") return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				practice.cancelActive();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [practice.cancelActive, practice.phase]);

	const stageVisible =
		practice.phase === "requesting" ||
		practice.phase === "preview" ||
		practice.phase === "countdown" ||
		practice.phase === "loading_model" ||
		practice.phase === "recording";

	const recordingPercent = Math.min(
		100,
		Math.round((practice.recordingMs / practice.recordingCapMs) * 100),
	);
	const scoreThresholdPoints = Math.round(policy.thresholds.score * 100);
	const qualityThresholdPoints = Math.round(policy.thresholds.quality * 100);

	const completedScorePercent =
		practice.completed && !practice.completed.verdict.bypass && !practice.completed.unscorable
			? Math.round(practice.completed.payload.score * 100)
			: null;
	const completedQualityPercent =
		practice.completed && !practice.completed.verdict.bypass
			? Math.round(practice.completed.payload.quality * 100)
			: null;
	const completedBestPercent =
		practice.completed && practice.completed.verdict.bestScore !== null
			? Math.round(Math.max(practice.completed.verdict.bestScore, practice.bestLocalScore ?? 0) * 100)
			: practice.bestLocalScore === null ? null : Math.round(practice.bestLocalScore * 100);

	return (
		<section
			className="study-panel cam-practice-panel"
			aria-labelledby={`cam-practice-heading-${entryId}`}
			data-testid="camera-practice-panel"
			data-phase={practice.phase}
			data-gate-required={policy.requiredForProgress ? "true" : "false"}
		>
			<div className="cam-sr-only" aria-live="polite" aria-atomic="true" data-testid="camera-practice-live">
				{practice.statusAnnouncement}
			</div>

			<header className="cam-practice-head">
				<div className="cam-practice-title-row">
					<span className="cam-practice-icon" aria-hidden="true">
						<Camera size={20} />
					</span>
					<div className="cam-practice-title-copy">
						<h2 id={`cam-practice-heading-${entryId}`}>{t("practiceWithTheCamera")}</h2>
						<p className="cam-practice-sub">
							{t.rich("signAndThreshold", { word: wordLabel, threshold: scoreThresholdPoints, b: (chunks) => <strong>{chunks}</strong> })}
						</p>
					</div>
				</div>
				{cameraStatus === "PASSED" && (
					<div className="cam-practice-badges">
						<span className="cam-status-badge tone-passed" data-testid="camera-passed-badge">
							<CheckCircle2 size={14} aria-hidden="true" />
							{t("passed")}
						</span>
					</div>
				)}
			</header>

			<p className="cam-privacy-caption" data-testid="camera-privacy-banner">
				<ShieldCheck size={14} aria-hidden="true" />
				<span>{t("videoIsOnlyProcessedOn")}</span>
			</p>

			{practice.privacyNotice && (
				<p className="cam-inline-notice" role="status" data-testid="camera-privacy-notice">
					{practice.privacyNotice}
				</p>
			)}



			{/* Keep <video> mounted whenever template exists so CameraSession/createPracticeCapture always receives a valid element */}
			<div
				className={`cam-stage-wrap${stageVisible ? "" : " is-hidden"}${
					practice.showSampleSideBySide && sampleVideoUrl ? " is-split" : ""
				}`}
				aria-hidden={!stageVisible}
				inert={!stageVisible}
			>
				<div
					className={`cam-viewport${practice.phase === "recording" ? " is-recording" : ""}`}
					data-testid="camera-practice-viewport"
				>
					<video
						ref={practice.videoRef}
						className="cam-video-mirrored"
						playsInline
						muted
						preload="none"
						onLoadedMetadata={({ currentTarget: video }) => {
							if (video.videoWidth && video.videoHeight) video.parentElement?.style.setProperty("--cam-aspect", `${video.videoWidth} / ${video.videoHeight}`);
						}}
						aria-label={t("cameraPracticePreviewFor", { word: wordLabel })}
					/>
					<div className="cam-guide-frame" aria-hidden="true">
						<span className="cam-corner tl" />
						<span className="cam-corner tr" />
						<span className="cam-corner bl" />
						<span className="cam-corner br" />
					</div>
					<button type="button" className="cam-fullscreen" aria-label={t("enlargeCameraToFullScreen")}
						onClick={(event) => {
							const viewport = event.currentTarget.closest<HTMLElement>(".cam-viewport");
							if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
							else if (viewport?.requestFullscreen) void viewport.requestFullscreen().catch(() => {});
						}}><Maximize size={20} aria-hidden="true" /></button>

					<div className="cam-viewport-target" aria-hidden="true">
						<span>{t("sign", { word: wordLabel })}</span>
						<span>{t("pass", { points: scoreThresholdPoints })}</span>
					</div>

					{practice.phase === "requesting" && (
						<div className="cam-overlay-scrim">
							<Loader2 size={30} className="cam-spin" aria-hidden="true" />
							<p>{t("waitingForYouToAllow")}</p>
						</div>
					)}

					{practice.phase === "countdown" && (
						<div className="cam-overlay-scrim cam-countdown-overlay" data-testid="camera-countdown">
							<span className="cam-countdown-ring">
								<span className="cam-countdown-number">{practice.countdown}</span>
							</span>
							<p>{t("getReadyToSign", { word: wordLabel })}</p>
						</div>
					)}

					{!practice.modelReady &&
						(practice.phase === "preview" ||
							practice.phase === "requesting") && (
							<div
								className="cam-preparing-chip"
								role="status"
								data-testid="camera-model-loading"
							>
								<Loader2 size={14} className="cam-spin" aria-hidden="true" />{t("preparing")}
							</div>
						)}

					{practice.phase === "recording" && (
						<div className="cam-recording-hud" data-testid="camera-recording-hud">
							<span className="cam-rec-dot" aria-hidden="true" />
							<span>
								{t("recordingSLeft", { seconds: Math.max(
									0,
									(practice.recordingCapMs - practice.recordingMs) / 1000,
								).toFixed(1) })}
							</span>
							<div className="cam-progress-track" role="progressbar"
								aria-label={t("recordingProgress")} aria-valuemin={0}
								aria-valuemax={100} aria-valuenow={recordingPercent}>
								<div className="cam-progress-fill tone-rec" style={{ width: `${recordingPercent}%` }} />
							</div>
						</div>
					)}
					{practice.phase === "recording" && <LiveChips value={practice.liveHintKey} need={practice.needHands} />}
				</div>

				{stageVisible && practice.showSampleSideBySide && sampleVideoUrl && (
					<div className="cam-sample-side" data-testid="camera-sample-side">
						<div className="cam-sample-side-head">
							<span>{t("sampleVideo2", { word: wordLabel })}</span>
							<button
								type="button"
								className="cam-chip-btn"
								aria-pressed={practice.slowSample}
								onClick={() => practice.setSlowSample((prev) => !prev)}
								data-testid="camera-slow-toggle"
							>
								<Gauge size={15} aria-hidden="true" />
								{practice.slowSample ? t("slowMode05x") : t("normalSpeed1x")}
							</button>
						</div>
						<video
							ref={sampleVideoRef}
							className="cam-sample-video"
							src={sampleVideoUrl}
							poster={samplePosterUrl}
							preload="metadata"
							controls
							loop
							muted
							playsInline
							onLoadedMetadata={({ currentTarget }) => {
								currentTarget.playbackRate = practice.slowSample ? 0.5 : 1;
							}}
							aria-label={t("sideBySideSampleVideo", { word: wordLabel })}
						/>
					</div>
				)}
			</div>

			{/* Phase-specific controls & views */}
			{practice.phase === "no_template" && (
				<div data-testid="camera-no-template">
						<p className="cam-skip-line">{t("noCameraSampleForThis")}</p>
						<div className="cam-actions">
							<button type="button" className="study-button study-button-subtle" onClick={onReviewSample}>
								<Eye size={16} aria-hidden="true" />
								{t("reviewTheSample")}
							</button>
						</div>
					</div>
				)}

			{practice.phase === "idle" && (
				<div className="cam-idle-stage" data-testid="camera-idle-controls">
					{cameraStatus === "PASSED" && (
						<div className="cam-cleared-banner tone-passed">
							<CheckCircle2 size={18} aria-hidden="true" />
							<div>
								<strong>{t("cameraPracticePassedFor", { word: wordLabel })}</strong>
								<p>{t("youCanMoveOnTo")}</p>
							</div>
						</div>
					)}

					{practice.permissionState === "denied" ? (
						<div className="cam-info-panel" role="status" data-testid="camera-permission-guide">
							<span className="cam-info-icon" aria-hidden="true">
								<Info size={20} />
							</span>
							<div className="cam-alert-body">
								<h3>{t("checkCameraPermission")}</h3>
								<p>{t("yourBrowserHasnTConfirmed")}</p>
								<CameraPermissionSteps />
								<div className="cam-actions">
									<button
										type="button"
										className="study-button primary"
										onClick={() => void practice.openCamera()}
										data-testid="camera-retry-open"
									>
										<RefreshCw size={16} aria-hidden="true" />
										{t("tryAgain")}
									</button>
									<button
										type="button"
										className="study-button study-button-subtle"
										onClick={onReviewSample}
										data-testid="camera-idle-review-sample-btn"
									>
										<Eye size={17} aria-hidden="true" />
										{t("watchTheSampleVideoAgain")}
									</button>
								</div>
							</div>
						</div>
					) : (
						<div className="cam-launchpad">
							<div className="cam-launchpad-visual" aria-hidden="true">
								<span className="cam-corner tl" />
								<span className="cam-corner tr" />
								<span className="cam-corner bl" />
								<span className="cam-corner br" />
								<div className="cam-launchpad-center">
									<span className="cam-launchpad-icon">
										<Camera size={26} />
									</span>
									<strong>{t("readyToPractice", { word: wordLabel })}</strong>
								</div>
							</div>

							<FramingGuide need={practice.needHands} />

							<ScoreThresholdMeter scorePercent={null} thresholdPercent={scoreThresholdPoints} />

							<div className="cam-actions">
								<button
									type="button"
									className="study-button primary"
									onClick={() => void practice.openCamera()}
									data-testid="camera-open-btn"
								>
									<Camera size={18} aria-hidden="true" />
									{cameraStatus === "PASSED" ? t("practiceAgainWithTheCamera") : t("turnOnThePracticeCamera")}
								</button>
								<button
									type="button"
									className="study-button study-button-subtle"
									onClick={onReviewSample}
									data-testid="camera-idle-review-sample-btn"
								>
									<Eye size={17} aria-hidden="true" />
									{t("watchTheSampleVideoAgain")}
								</button>
							</div>
						</div>
					)}
				</div>
			)}

			{practice.phase === "requesting" && (
				<div className="cam-actions">
					<button
						type="button"
						className="study-button"
						onClick={practice.cancelActive}
						data-testid="camera-cancel-request"
					>
						<X size={16} aria-hidden="true" />
						{t("cancelOpeningCamera")}
					</button>
				</div>
			)}

			{practice.phase === "preview" && (
				<div
					className="cam-preview-controls"
					data-testid="camera-preview-controls"
				>

					<div className="cam-actions">
						<button
							type="button"
							className="study-button primary"
							onClick={practice.startCountdownAndRecord}
							disabled={!practice.modelReady}
							data-testid="camera-start-record"
						>
							<Video size={18} aria-hidden="true" />
							{t("startRecording321")}
						</button>
						{sampleVideoUrl && (
							<button
								type="button"
								className="study-button"
								aria-pressed={practice.showSampleSideBySide}
								onClick={() => practice.setShowSampleSideBySide((prev) => !prev)}
								data-testid="camera-toggle-sample"
							>
								<Eye size={17} aria-hidden="true" />
								{practice.showSampleSideBySide ? t("hideSideBySideSample") : t("sideBySideSampleVideo2")}
							</button>
						)}
						<button
							type="button"
							className="study-button study-button-subtle"
							onClick={practice.cancelActive}
							data-testid="camera-stop-preview"
						>
							<CameraOff size={17} aria-hidden="true" />
							{t("turnOffCamera")}
						</button>
					</div>
					<div className="cam-duration-setting" data-testid="camera-duration-setting">
						<label htmlFor={`cam-duration-${entryId}`} className="cam-duration-label">
							{t("recordingDuration")}
						</label>
						<div className="cam-duration-stepper">
							<button
								type="button"
								className="cam-duration-step"
								aria-label={t("decreaseRecordingTime")}
								disabled={practice.customDurationMs <= 2000}
								onClick={() => practice.changeCustomDuration(Math.max(2000, practice.customDurationMs - 500))}
							>
								<span aria-hidden="true">−</span>
							</button>
							<input
								id={`cam-duration-${entryId}`}
								type="number"
								min="2"
								max="8"
								step="0.5"
								value={practice.customDurationMs / 1000}
								onChange={event => {
									const seconds = event.target.valueAsNumber;
									if (Number.isFinite(seconds) && seconds >= 2 && seconds <= 8) practice.changeCustomDuration(seconds * 1000);
								}}
								aria-valuetext={t("seconds", { seconds: (practice.customDurationMs / 1000).toFixed(1) })}
								data-testid="camera-custom-duration"
							/>
							<span className="cam-duration-unit" aria-hidden="true">{t("secondsShort")}</span>
							<button
								type="button"
								className="cam-duration-step"
								aria-label={t("increaseRecordingTime")}
								disabled={practice.customDurationMs >= 8000}
								onClick={() => practice.changeCustomDuration(Math.min(8000, practice.customDurationMs + 500))}
							>
								<span aria-hidden="true">+</span>
							</button>
						</div>
						<output className="cam-sr-only" aria-live="polite">
							{t("seconds", { seconds: (practice.customDurationMs / 1000).toFixed(1) })}
						</output>
					</div>
				</div>
			)}

			{practice.phase === "countdown" && (
				<div className="cam-actions">
					<button
						type="button"
						className="study-button"
						onClick={practice.cancelActive}
						data-testid="camera-cancel-countdown"
					>
						<X size={16} aria-hidden="true" />
						{t("cancelCountdown")}
					</button>
				</div>
			)}

			{practice.phase === "loading_model" && (
				<div className="cam-actions">
					<button
						type="button"
						className="study-button"
						onClick={practice.cancelActive}
						data-testid="camera-cancel-model"
					>
						<X size={16} aria-hidden="true" />
						{t("cancelModelLoading")}
					</button>
				</div>
			)}

			{practice.phase === "recording" && (
				<div className="cam-recording-controls" data-testid="camera-recording-controls">
					<div className="cam-actions">
						<button
							type="button"
							className="study-button"
							onClick={practice.cancelActive}
							data-testid="camera-stop-recording"
						>
							<Square size={16} aria-hidden="true" />
							{t("stopRecording")}
						</button>
					</div>
				</div>
			)}

			{performanceMessage && practice.phase !== "submitting" && practice.phase !== "result" && (
				<div className="cam-performance-guide cam-info-panel" data-testid="camera-performance-guide">
					<div className="cam-alert-body">
						<p role="status">{label(performanceMessage)}</p>
						<ul className="cam-guide-list">
							<li>{t("closeOtherTabsAndApps")}</li>
							<li>{t("chooseASpotWithEnough")}</li>
							<li>{t("tryChromeOrEdgeWith")}</li>
						</ul>
						<button type="button" className="study-button" data-testid="camera-performance-retry"
							onClick={() => {
								if (practice.modelLoadSlow) {
									const retryUrl = new URL(window.location.href);
									retryUrl.searchParams.set("topic", topicId);
									retryUrl.searchParams.set("word", entryId);
									retryUrl.searchParams.set("step", "camera");
									window.location.assign(retryUrl.href);
									return;
								}
								practice.cancelActive(); practice.retryPractice();
							}}>
							<RefreshCw size={16} aria-hidden="true" />{t("tryAgain")}
						</button>
						{practice.modelLoadSlow && <p>{t("tryingAgainWillReloadThe")}</p>}
						{policy.requiredForProgress && <p className="cam-privacy-caption">{t("youStillNeedToPass")}</p>}
					</div>
				</div>
			)}

			{practice.phase === "submitting" && (
				<div className="cam-submitting" role="status" data-testid="camera-submitting">
					<Loader2 size={20} className="cam-spin" aria-hidden="true" />
					<span>{t("scoringAndConfirmingTheResult")}</span>
				</div>
			)}

			{(practice.phase === "denied" ||
				practice.phase === "no_camera" ||
				practice.phase === "camera_busy" ||
				practice.phase === "unsupported") && (
				<div className="cam-info-panel" role="status" data-testid="camera-capture-error">
					<span className="cam-info-icon" aria-hidden="true">
						{practice.phase === "denied" || practice.phase === "no_camera" ? (
							<CameraOff size={20} />
						) : (
							<Info size={20} />
						)}
					</span>
					<div className="cam-alert-body">
						<h3>
							{practice.phase === "denied"
								? t("cameraPermissionNotGranted2")
								: practice.phase === "no_camera"
									? t("cameraNotFound")
									: practice.phase === "camera_busy"
										? t("cameraIsBusyInAnother")
										: t("thisDeviceDoesnTSupport")}
						</h3>
						<p>{practice.captureError}</p>
						{cameraUnavailableReason(practice.phase, policy) && <p>{t('cameraNotApplicableExplanation')}</p>}
						{practice.phase === "denied" && <CameraPermissionSteps />}
						<CaptureRecoveryTips phase={practice.phase} />
						<div className="cam-actions">
							{cameraUnavailableReason(practice.phase, policy) && <button type="button" className="study-button" data-testid="camera-continue-without" onClick={() => { const reason = cameraUnavailableReason(practice.phase, policy); if (reason) void practice.submitBypass(reason); }}>{t('continueWithoutCamera')}</button>}
							<button
								type="button"
								className="study-button primary"
								onClick={() => void practice.openCamera()}
								data-testid="camera-retry-open"
							>
								<RefreshCw size={16} aria-hidden="true" />
								{t("tryAgain")}
							</button>
							<button
								type="button"
								className="study-button study-button-subtle"
								onClick={onReviewSample}
							>
								<Eye size={16} aria-hidden="true" />
								{t("watchTheSampleVideoAgain")}
							</button>
						</div>
					</div>
				</div>
			)}

			{practice.phase === "error" && (
				<div className="cam-alert-box" role="alert" data-testid="camera-capture-error">
					<AlertCircle size={20} aria-hidden="true" />
					<div className="cam-alert-body">
						<h3>{t("couldnTCompleteTheCamera")}</h3>
						<p>{practice.captureError}</p>
						<div className="cam-actions">
							<button
								type="button"
								className="study-button primary"
								onClick={() => void practice.openCamera()}
								data-testid="camera-retry-open"
							>
								<RefreshCw size={16} aria-hidden="true" />
								{t("tryAgain")}
							</button>
							<button
								type="button"
								className="study-button study-button-subtle"
								onClick={onReviewSample}
							>
								<Eye size={16} aria-hidden="true" />
								{t("watchTheSampleVideoAgain")}
							</button>
						</div>
					</div>
				</div>
			)}

			{practice.phase === "submit_error" && practice.submitError && (
				<div className="cam-alert-box" role="alert" data-testid="camera-submit-error">
					<AlertCircle size={20} aria-hidden="true" />
					<div className="cam-alert-body">
						<h3 ref={resultHeadingRef} tabIndex={-1}>
							{t("couldnTSaveTheResult")}
						</h3>
						<p>{label(practice.submitError.message)}</p>
						{practice.pendingSubmission &&
							practice.pendingSubmission.payload.outcome !== "BYPASS" &&
							!practice.pendingSubmission.unscorable && (
								<div className="cam-preserved-wrap">
									<p className="cam-preserved-score">
										{t("yourMeasuredResultIsKept")}{" "}<strong>
											{Math.round(
												practice.pendingSubmission.payload.score * 100,
											)}
											/100
										</strong>
										.
									</p>
									<ScoreThresholdMeter
										scorePercent={Math.round(
											practice.pendingSubmission.payload.score * 100,
										)}
										thresholdPercent={scoreThresholdPoints}
										passed={
											practice.pendingSubmission.payload.score >= policy.thresholds.score &&
											practice.pendingSubmission.payload.quality >= policy.thresholds.quality
										}
									/>
								</div>
							)}
						{practice.cooldownSeconds > 0 && (
							<p className="cam-hint-note" role="status">
								{t("pleaseWaitSecondsThenTry", { seconds: practice.cooldownSeconds })}
							</p>
						)}
						<div className="cam-actions">
							{practice.submitError.retryable && practice.pendingSubmission && (
								<button
									type="button"
									className="study-button primary"
									disabled={practice.cooldownSeconds > 0}
									onClick={practice.retrySubmit}
									data-testid="camera-retry-submit"
								>
									<RefreshCw size={16} aria-hidden="true" />
									{practice.cooldownSeconds > 0
										? t("trySendingAgainS", { seconds: practice.cooldownSeconds })
										: t("trySendingAgain")}
								</button>
							)}
							{practice.hasTemplate && (
								<button
									type="button"
									className="study-button"
									onClick={practice.retryPractice}
									data-testid="camera-retry-after-error"
								>
									{t("recordANewAttempt")}
								</button>
							)}
						</div>
					</div>
				</div>
			)}

			{(cameraStatus === 'NOT_APPLICABLE' || (practice.phase === 'result' && practice.completed?.verdict.bypass)) && (
				<div className="cam-info-panel" role="status" data-testid="camera-not-applicable">
					<div className="cam-alert-body"><h3>{t('cameraNotApplicable')}</h3><p>{t('cameraNotApplicableExplanation')}</p>
					{practice.phase === 'result' && <button type="button" className="study-button" onClick={practice.retryPractice}>{t('tryAgain')}</button>}</div>
				</div>
			)}
			{practice.phase === "result" && practice.completed && !practice.completed.verdict.bypass && (
				<div
					className={`cam-result-card ${
						practice.completed.verdict.passed
							? "tone-passed"
							: practice.completed.unscorable
								? "tone-unscorable"
								: "tone-retry"
					}`}
					data-testid="camera-result-card"
					data-verdict={practice.completed.verdict.passed ? "passed" : "failed"}
				>
					<div className="cam-result-head">
						<span className="cam-result-icon" aria-hidden="true">
							{practice.completed.verdict.passed ? (
								<Sparkles size={20} />
							) : (
								<RefreshCw size={20} />
							)}
						</span>
						<div className="cam-result-title-wrap">
							<h3 ref={resultHeadingRef} tabIndex={-1}>
								{practice.completed.verdict.passed
									? t("cameraPracticePassed")
									: practice.completed.unscorable
										? t("couldnTScoreThisAttempt")
										: t("notPassedTryAgain")}
							</h3>
							<p className="cam-result-lead" role={lowFpsResult ? "status" : undefined}>
								{lowFpsResult ? practice.completed.tips[0] :
								practice.completed.verdict.passed
									? wordStage === "LEARNING"
										? t("yourMovementMatchesTheSample")
										: t("yourMovementClearlyMatchesThe")
									: practice.completed.unscorable
										? t("adjustUsingTheTipsBelow")
										: completedScorePercent !== null &&
											  completedScorePercent >= scoreThresholdPoints &&
											  completedQualityPercent !== null &&
											  completedQualityPercent < qualityThresholdPoints
											? t("movementScoredButRecordingQuality", { score: completedScorePercent, quality: completedQualityPercent, required: qualityThresholdPoints })
											: t("youNeedOrHigherTo", { points: scoreThresholdPoints })}
							</p>
						</div>
					</div>

					{!lowFpsResult && <ScoreThresholdMeter
						scorePercent={completedScorePercent}
						thresholdPercent={scoreThresholdPoints}
						passed={practice.completed.verdict.passed}
						unscorable={practice.completed.unscorable}
						bestPercent={completedBestPercent}
						scoreTestId={!practice.completed.unscorable ? "camera-score-value" : undefined}
					/>}

					{!lowFpsResult && <div className="cam-metrics-row">
						<div className="cam-metric">
							<span className="cam-metric-label">{t("recordingQuality")}</span>
							<strong className="cam-metric-value" data-testid="camera-quality-value">
								{label(qualityLevelLabel(
									practice.completed.payload.quality,
									!practice.completed.unscorable,
								).label)}
								{!practice.completed.unscorable && completedQualityPercent !== null
									? ` (${completedQualityPercent}%)`
									: ""}
							</strong>
						</div>
						<div className="cam-metric">
							<span className="cam-metric-label">{t("bestScore")}</span>
							<strong className="cam-metric-value">
								{completedBestPercent !== null ? `${completedBestPercent}/100` : t("noScoreYet")}
							</strong>
						</div>
					</div>}


                    {practice.completed.rawAttempt?.components && <section className="cam-component-breakdown" aria-label={t("movementDetails")}>
                     {([['handShape',t("handShape")],['pathShape',t("movementPath")],['tempo',t("rhythm")]] as const).map(([key,label])=>{
                      const value=Math.round((practice.completed?.rawAttempt?.components?.[key] ?? 0)*100);
                      return <div key={key}><span>{label} <strong>{value}%</strong></span><progress aria-label={label} value={value} max={100}/></div>;
                     })}
                    </section>}

					{practice.completed.tips.length > 0 && (
						<div className="cam-tips-box" data-testid="camera-result-tips">
							<p className="cam-tips-title">{t("tipsToImprove")}</p>
							<ul>
								{(lowFpsResult ? practice.completed.tips.slice(1, 4) : practice.completed.tips.slice(0, practice.completed.unscorable ? 1 : 2)).map((tip) => (
									<li key={tip}>{tip}</li>
								))}
							</ul>
							{!lowFpsResult && !practice.completed.unscorable && practice.completed.tips.length > 2 && (
								<details>
									<summary>{t("seeMoreTips")}</summary>
									<ul>
										{practice.completed.tips.slice(2).map((tip) => (
											<li key={tip}>{tip}</li>
										))}
									</ul>
								</details>
							)}
						</div>
					)}

					<AttemptAdvice measurements={{components:practice.completed.rawAttempt?.components,previousComponents:practice.completed.rawAttempt?.previousComponents,adviceVariant:practice.completed.rawAttempt?.adviceVariant}} key={practice.completed.payload.attemptId} request={request} word={wordLabel} reasons={practice.completed.payload.reasons} bestScore={practice.completed.verdict.bestScore} />
{practice.completed.unscorable && practice.unscorableStreak >= 2 && <p role="status">{t("standAbout1MFrom")}</p>}
					<div className="cam-actions">
						{practice.hasTemplate && (
							<button
								type="button"
								className="study-button"
								onClick={practice.retryPractice}
								data-testid="camera-retry-btn"
							>
								<RefreshCw size={16} aria-hidden="true" />
								{t("tryAgain")}
							</button>
						)}
						<button
							type="button"
							className="study-button study-button-subtle"
							onClick={onReviewSample}
							data-testid="camera-review-sample-btn"
						>
							<Eye size={16} aria-hidden="true" />
							{practice.completed.unscorable && practice.unscorableStreak >= 2 ? t("reviewTheSampleThenTry") : t("reviewTheSample")}
						</button>
					</div>
					{reportAttempt && !practice.completed.unscorable && !practice.completed.verdict.bypass && (
						<ScoringReportButton key={reportAttempt.attemptId} request={request} template={signTemplate} attempt={reportAttempt} />
					)}
				</div>
			)}
		</section>
	);
}
