"use client";
import { AttemptAdvice } from "../../../../../components/learning-support";

import {
	AlertCircle,
	Camera,
	CameraOff,
	CheckCircle2,
	Eye,
	Gauge,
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
import { memo, useEffect, useRef } from "react";
import {
	type CameraAttemptVerdict,
	type CameraPolicy,
	type CameraStatus,
	cameraPracticeMode,
	qualityLevelLabel,
	type SessionRequest,
	type SignTemplateRef,
} from "../../../../../lib/camera-practice-api";
import { ScoringReportButton } from "../../../../../components/scoring-report-button";
import { useCameraPractice } from "./use-camera-practice";
import { cameraPerformanceGuidance } from "./performance-guidance";
import "./camera-practice.css";

export type CameraPracticePanelProps = {
	cameraExempt?: boolean;
	topicId: string;
	entryId: string;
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
					{liveActive ? "Tiến độ ghi hình" : "Mức giống mẫu"}
				</span>
				<span className="cam-meter-readout">
					{clampedScore !== null && !unscorable ? (
						<>
							<strong className={`cam-meter-value ${fillTone}`} data-testid={scoreTestId}>
								{clampedScore}/100
							</strong>
							<span className="cam-meter-target">· Đạt từ {clampedThreshold}%</span>
						</>
					) : liveActive ? (
						<span className="cam-meter-target">Mục tiêu: Đạt từ {clampedThreshold}%</span>
					) : (
						<span className="cam-meter-target">Đạt từ {clampedThreshold}%</span>
					)}
				</span>
			</div>

			<div
				className="cam-meter-track"
				role="progressbar"
				aria-label={`Mức giống mẫu so với ngưỡng đạt ${clampedThreshold}%`}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={clampedScore ?? 0}
				aria-valuetext={
					clampedScore !== null && !unscorable
						? `${clampedScore} trên 100, ngưỡng đạt ${clampedThreshold}%`
						: `Ngưỡng đạt từ ${clampedThreshold}%`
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
						? `Còn thiếu ${gapToPass}% để chạm mốc ${clampedThreshold}%`
						: `Mốc đạt ${clampedThreshold}%`}
				</span>
				<span>
					{bestPercent !== null && bestPercent !== undefined ? `Cao nhất ${bestPercent}%` : "100%"}
				</span>
			</div>
		</div>
	);
});

function CameraPermissionSteps() {
	return (
		<ul className="cam-guide-list">
			<li>
				<strong>Trình duyệt:</strong> bấm biểu tượng ổ khóa trên thanh địa chỉ →{" "}
				<strong>Camera</strong> → <strong>Cho phép</strong>, rồi tải lại trang.
			</li>
			<li>
				<strong>Windows:</strong> mở{" "}
				<strong>Settings &gt; Privacy &gt; Camera</strong> và bật quyền cho
				trình duyệt.
			</li>
		</ul>
	);
}

export function CameraPracticePanel(props: CameraPracticePanelProps) {
	const mode = cameraPracticeMode(
		props.signTemplate,
		props.policy,
		props.cameraExempt,
	);
	if (mode === "exempt") {
		return (
			<p className="cam-skip-line" data-testid="camera-exempt-card">
				Từ này không cần thực hành camera.
			</p>
		);
	}
	if (mode === "optional" || mode === "no_template") {
		return (
			<p className="cam-skip-line" data-testid="camera-skip-note">
				Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.
			</p>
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
	onAttemptConfirmed,
	onReviewSample,
	onPolicyStale,
}: CameraPracticePanelProps) {
	const practice = useCameraPractice({
		topicId,
		entryId,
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
						<h2 id={`cam-practice-heading-${entryId}`}>Thực hành bằng camera</h2>
						<p className="cam-practice-sub">
							Ký hiệu <strong>“{wordLabel}”</strong> · Đạt từ{" "}
							<strong>{scoreThresholdPoints}%</strong>
						</p>
					</div>
				</div>
				{cameraStatus === "PASSED" && (
					<div className="cam-practice-badges">
						<span className="cam-status-badge tone-passed" data-testid="camera-passed-badge">
							<CheckCircle2 size={14} aria-hidden="true" />
							Đã đạt
						</span>
					</div>
				)}
			</header>

			<p className="cam-privacy-caption" data-testid="camera-privacy-banner">
				<ShieldCheck size={14} aria-hidden="true" />
				<span>Video chỉ xử lý trên máy bạn</span>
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
						aria-label={`Khung xem trước camera thực hành từ ${wordLabel}`}
					/>
					<div className="cam-guide-frame" aria-hidden="true">
						<span className="cam-corner tl" />
						<span className="cam-corner tr" />
						<span className="cam-corner bl" />
						<span className="cam-corner br" />
						<span className="cam-guide-label">Đặt đầu, hai vai và hai tay trong khung<br />ngồi lùi ra để thấy cả hai tay</span>
					</div>
					<button type="button" className="cam-fullscreen" aria-label="Phóng to camera toàn màn hình"
						onClick={(event) => {
							const viewport = event.currentTarget.closest<HTMLElement>(".cam-viewport");
							if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
							else if (viewport?.requestFullscreen) void viewport.requestFullscreen().catch(() => {});
						}}><Maximize size={20} aria-hidden="true" /></button>

					<div className="cam-viewport-target" aria-hidden="true">
						<span>Ký hiệu: {wordLabel}</span>
						<span>Đạt ≥ {scoreThresholdPoints}%</span>
					</div>

					{practice.phase === "requesting" && (
						<div className="cam-overlay-scrim">
							<Loader2 size={30} className="cam-spin" aria-hidden="true" />
							<p>Đang chờ bạn cấp quyền camera…</p>
						</div>
					)}

					{practice.phase === "countdown" && (
						<div className="cam-overlay-scrim cam-countdown-overlay" data-testid="camera-countdown">
							<span className="cam-countdown-ring">
								<span className="cam-countdown-number">{practice.countdown}</span>
							</span>
							<p>Chuẩn bị thực hiện ký hiệu “{wordLabel}”</p>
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
								<Loader2 size={14} className="cam-spin" aria-hidden="true" />{" "}
								Đang chuẩn bị…
							</div>
						)}

					{practice.phase === "recording" && (
						<div className="cam-recording-hud" data-testid="camera-recording-hud">
							<span className="cam-rec-dot" aria-hidden="true" />
							<span>
								Đang quay ·{" "}
								{Math.max(
									0,
									(practice.recordingCapMs - practice.recordingMs) / 1000,
								).toFixed(1)}
								s còn lại
							</span>
							<div className="cam-progress-track" role="progressbar"
								aria-label="Tiến độ ghi hình" aria-valuemin={0}
								aria-valuemax={100} aria-valuenow={recordingPercent}>
								<div className="cam-progress-fill tone-rec" style={{ width: `${recordingPercent}%` }} />
							</div>
						</div>
					)}
				</div>

				{stageVisible && practice.showSampleSideBySide && sampleVideoUrl && (
					<div className="cam-sample-side" data-testid="camera-sample-side">
						<div className="cam-sample-side-head">
							<span>Video mẫu: {wordLabel}</span>
							<button
								type="button"
								className="cam-chip-btn"
								aria-pressed={practice.slowSample}
								onClick={() => practice.setSlowSample((prev) => !prev)}
								data-testid="camera-slow-toggle"
							>
								<Gauge size={15} aria-hidden="true" />
								{practice.slowSample ? "Chế độ chậm (0.5x)" : "Tốc độ thường (1x)"}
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
							aria-label={`Video mẫu cạnh bên cho từ ${wordLabel}`}
						/>
					</div>
				)}
			</div>

			{/* Phase-specific controls & views */}
			{practice.phase === "no_template" && (
				<p className="cam-skip-line" data-testid="camera-no-template">
					Chưa có mẫu camera cho từ này — bạn có thể đi tiếp.
				</p>
			)}

			{practice.phase === "idle" && (
				<div className="cam-idle-stage" data-testid="camera-idle-controls">
					{cameraStatus === "PASSED" && (
						<div className="cam-cleared-banner tone-passed">
							<CheckCircle2 size={18} aria-hidden="true" />
							<div>
								<strong>Đã đạt thực hành camera cho từ “{wordLabel}”</strong>
								<p>Bạn có thể chuyển sang bài tiếp theo hoặc luyện thêm bất cứ lúc nào.</p>
							</div>
						</div>
					)}

					{practice.permissionState === "denied" ? (
						<div className="cam-info-panel" role="status" data-testid="camera-permission-guide">
							<span className="cam-info-icon" aria-hidden="true">
								<Info size={20} />
							</span>
							<div className="cam-alert-body">
								<h3>Kiểm tra quyền camera</h3>
								<p>Trình duyệt chưa xác nhận quyền camera cho trang này. Bấm Thử lại để kiểm tra; nếu bị từ chối, làm theo hướng dẫn bên dưới.</p>
								<CameraPermissionSteps />
								<div className="cam-actions">
									<button
										type="button"
										className="study-button primary"
										onClick={() => void practice.openCamera()}
										data-testid="camera-retry-open"
									>
										<RefreshCw size={16} aria-hidden="true" />
										Thử lại
									</button>
									<button
										type="button"
										className="study-button study-button-subtle"
										onClick={onReviewSample}
										data-testid="camera-idle-review-sample-btn"
									>
										<Eye size={17} aria-hidden="true" />
										Xem lại video mẫu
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
									<strong>Sẵn sàng thực hành “{wordLabel}”</strong>
									<span>Đứng cách camera khoảng 1 sải tay, đủ sáng để thấy rõ vai và hai tay.</span>
								</div>
							</div>

							<ScoreThresholdMeter scorePercent={null} thresholdPercent={scoreThresholdPoints} />

							<div className="cam-actions">
								<button
									type="button"
									className="study-button primary"
									onClick={() => void practice.openCamera()}
									data-testid="camera-open-btn"
								>
									<Camera size={18} aria-hidden="true" />
									{cameraStatus === "PASSED" ? "Luyện lại bằng camera" : "Bật camera thực hành"}
								</button>
								<button
									type="button"
									className="study-button study-button-subtle"
									onClick={onReviewSample}
									data-testid="camera-idle-review-sample-btn"
								>
									<Eye size={17} aria-hidden="true" />
									Xem lại video mẫu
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
						Hủy mở camera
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
							Bắt đầu quay (3-2-1)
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
								{practice.showSampleSideBySide ? "Ẩn video mẫu cạnh bên" : "Video mẫu cạnh bên"}
							</button>
						)}
						<button
							type="button"
							className="study-button study-button-subtle"
							onClick={practice.cancelActive}
							data-testid="camera-stop-preview"
						>
							<CameraOff size={17} aria-hidden="true" />
							Tắt camera
						</button>
					</div>
					<fieldset className="cam-duration-setting" data-testid="camera-duration-setting">
						<legend>Thời gian quay</legend>

						<label className="cam-duration-setting">
							Tùy chỉnh (2–8 giây):
							<input type="number" min="2" max="8" step="0.5"
								value={practice.customDurationMs / 1000}
								onChange={event => { const seconds = event.target.valueAsNumber; if (Number.isFinite(seconds) && seconds >= 2 && seconds <= 8) practice.changeCustomDuration(seconds * 1000); }}
								aria-valuetext={`${(practice.customDurationMs / 1000).toFixed(1)} giây`}
								data-testid="camera-custom-duration" />
						</label>
					</fieldset>
					<p className="cam-hint-note">
						Ngồi lùi ra để thấy cả hai tay, đủ sáng phía trước. Hệ thống tự
						nhận đoạn có tay và dừng sau động tác.
					</p>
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
						Hủy đếm ngược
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
						Hủy tải mô hình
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
							Dừng quay
						</button>
					</div>
				</div>
			)}

			{performanceMessage && practice.phase !== "submitting" && practice.phase !== "result" && (
				<div className="cam-performance-guide cam-info-panel" data-testid="camera-performance-guide">
					<div className="cam-alert-body">
						<p role="status">{performanceMessage}</p>
						<ul className="cam-guide-list">
							<li>Đóng bớt tab và ứng dụng đang dùng camera.</li>
							<li>Chọn nơi đủ sáng để camera thấy rõ vai và hai tay.</li>
							<li>Thử Chrome hoặc Edge hỗ trợ GPU, bật tăng tốc đồ họa trong cài đặt trình duyệt.</li>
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
							<RefreshCw size={16} aria-hidden="true" />Thử lại
						</button>
						{practice.modelLoadSlow && <p>Thử lại sẽ tải lại trang để chuẩn bị camera.</p>}
						{policy.requiredForProgress && <p className="cam-privacy-caption">Bài này vẫn cần đạt thực hành camera để chuyển tiếp. Bạn có thể xem lại mẫu trong lúc chuẩn bị.</p>}
					</div>
				</div>
			)}

			{practice.phase === "submitting" && (
				<div className="cam-submitting" role="status" data-testid="camera-submitting">
					<Loader2 size={20} className="cam-spin" aria-hidden="true" />
					<span>Đang chấm và xác nhận kết quả từ máy chủ…</span>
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
								? "Chưa được cấp quyền camera"
								: practice.phase === "no_camera"
									? "Không tìm thấy camera"
									: practice.phase === "camera_busy"
										? "Camera đang bận ở ứng dụng khác"
										: "Thiết bị chưa hỗ trợ xử lý camera"}
						</h3>
						<p>{practice.captureError}</p>
						{practice.phase === "denied" && <CameraPermissionSteps />}
						<div className="cam-actions">
							<button
								type="button"
								className="study-button primary"
								onClick={() => void practice.openCamera()}
								data-testid="camera-retry-open"
							>
								<RefreshCw size={16} aria-hidden="true" />
								Thử lại
							</button>
							<button
								type="button"
								className="study-button study-button-subtle"
								onClick={onReviewSample}
							>
								<Eye size={16} aria-hidden="true" />
								Xem lại video mẫu
							</button>
						</div>
					</div>
				</div>
			)}

			{practice.phase === "error" && (
				<div className="cam-alert-box" role="alert" data-testid="camera-capture-error">
					<AlertCircle size={20} aria-hidden="true" />
					<div className="cam-alert-body">
						<h3>Chưa thực hiện được lượt camera</h3>
						<p>{practice.captureError}</p>
						<div className="cam-actions">
							<button
								type="button"
								className="study-button primary"
								onClick={() => void practice.openCamera()}
								data-testid="camera-retry-open"
							>
								<RefreshCw size={16} aria-hidden="true" />
								Thử lại
							</button>
							<button
								type="button"
								className="study-button study-button-subtle"
								onClick={onReviewSample}
							>
								<Eye size={16} aria-hidden="true" />
								Xem lại video mẫu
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
							Chưa lưu được kết quả lên máy chủ
						</h3>
						<p>{practice.submitError.message}</p>
						{practice.pendingSubmission &&
							practice.pendingSubmission.payload.outcome !== "BYPASS" &&
							!practice.pendingSubmission.unscorable && (
								<div className="cam-preserved-wrap">
									<p className="cam-preserved-score">
										Kết quả đo được vẫn đang giữ nguyên: Mức giống mẫu{" "}
										<strong>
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
								Vui lòng chờ {practice.cooldownSeconds} giây rồi thử gửi lại.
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
										? `Thử gửi lại (${practice.cooldownSeconds}s)`
										: "Thử gửi lại"}
								</button>
							)}
							{practice.hasTemplate && (
								<button
									type="button"
									className="study-button"
									onClick={practice.retryPractice}
									data-testid="camera-retry-after-error"
								>
									Quay lượt mới
								</button>
							)}
						</div>
					</div>
				</div>
			)}

			{practice.phase === "result" && practice.completed && (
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
									? "Đạt thực hành camera"
									: practice.completed.unscorable
										? "Chưa chấm được lượt này"
										: "Chưa đạt — Hãy thử lại"}
							</h3>
							<p className="cam-result-lead" role={lowFpsResult ? "status" : undefined}>
								{lowFpsResult ? practice.completed.tips[0] :
								practice.completed.verdict.passed
									? wordStage === "LEARNING"
										? "Động tác khớp mẫu, bạn có thể chuyển sang bài tiếp theo."
										: "Động tác khớp mẫu rõ ràng."
									: practice.completed.unscorable
										? "Hãy điều chỉnh theo gợi ý bên dưới rồi thử lại."
										: completedScorePercent !== null &&
											  completedScorePercent >= scoreThresholdPoints &&
											  completedQualityPercent !== null &&
											  completedQualityPercent < qualityThresholdPoints
											? `Động tác đạt ${completedScorePercent}%, nhưng chất lượng ghi hình mới đạt ${completedQualityPercent}% (cần ${qualityThresholdPoints}%).`
											: `Cần đạt từ ${scoreThresholdPoints}% để chuyển bài tiếp theo.`}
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
							<span className="cam-metric-label">Chất lượng ghi hình</span>
							<strong className="cam-metric-value" data-testid="camera-quality-value">
								{qualityLevelLabel(
									practice.completed.payload.quality,
									!practice.completed.unscorable,
								).label}
								{!practice.completed.unscorable && completedQualityPercent !== null
									? ` (${completedQualityPercent}%)`
									: ""}
							</strong>
						</div>
						<div className="cam-metric">
							<span className="cam-metric-label">Điểm cao nhất</span>
							<strong className="cam-metric-value">
								{completedBestPercent !== null ? `${completedBestPercent}/100` : "Chưa có điểm"}
							</strong>
						</div>
					</div>}


                    {practice.completed.rawAttempt?.components && <section className="cam-component-breakdown" aria-label="Chi tiết động tác">
                     {([['handShape','Dạng tay'],['pathShape','Đường chuyển động'],['tempo','Nhịp độ']] as const).map(([key,label])=>{
                      const value=Math.round((practice.completed?.rawAttempt?.components?.[key] ?? 0)*100);
                      return <div key={key}><span>{label} <strong>{value}%</strong></span><progress aria-label={label} value={value} max={100}/></div>;
                     })}
                    </section>}

					{practice.completed.tips.length > 0 && (
						<div className="cam-tips-box" data-testid="camera-result-tips">
							<p className="cam-tips-title">Gợi ý cải thiện:</p>
							<ul>
								{(lowFpsResult ? practice.completed.tips.slice(1, 4) : practice.completed.tips.slice(0, practice.completed.unscorable ? 1 : 2)).map((tip) => (
									<li key={tip}>{tip}</li>
								))}
							</ul>
							{!lowFpsResult && !practice.completed.unscorable && practice.completed.tips.length > 2 && (
								<details>
									<summary>Xem thêm gợi ý</summary>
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
{practice.completed.unscorable && practice.unscorableStreak >= 2 && <p role="status">Đứng cách camera ~1 m, đủ sáng, hai tay trong khung</p>}
					<div className="cam-actions">
						{practice.hasTemplate && (
							<button
								type="button"
								className="study-button"
								onClick={practice.retryPractice}
								data-testid="camera-retry-btn"
							>
								<RefreshCw size={16} aria-hidden="true" />
								Thử lại
							</button>
						)}
						<button
							type="button"
							className="study-button study-button-subtle"
							onClick={onReviewSample}
							data-testid="camera-review-sample-btn"
						>
							<Eye size={16} aria-hidden="true" />
							{practice.completed.unscorable && practice.unscorableStreak >= 2 ? "Xem mẫu rồi thử lại" : "Xem lại mẫu"}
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
