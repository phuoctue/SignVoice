"use client";

import {
	AlertCircle,
	Camera,
	CameraOff,
	CheckCircle2,
	Eye,
	Gauge,
	Loader2,
	RefreshCw,
	ShieldCheck,
	Square,
	Video,
	X,
} from "lucide-react";
import { useEffect, useRef } from "react";
import {
	BYPASS_REASON_COPY,
	cameraPracticeMode,
	type CameraAttemptVerdict,
	type CameraBypassReason,
	type CameraPolicy,
	type CameraStatus,
	qualityLevelLabel,
	type SessionRequest,
	type SignTemplateRef,
} from "../../../../../lib/camera-practice-api";
import { MAX_RECORDING_MS, useCameraPractice } from "./use-camera-practice";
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

export function CameraPracticePanel(props: CameraPracticePanelProps) {
  const mode = cameraPracticeMode(props.signTemplate, props.policy, props.cameraExempt);
  if (mode === "exempt") return <p>Từ này không cần luyện bằng camera tay.</p>;
  if (mode === "optional") return <p>Chưa có mẫu đối chiếu, bạn vẫn học bình thường.</p>;
  return <ActiveCameraPracticePanel {...props} />;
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

	const sampleVideoRef = useRef<HTMLVideoElement | null>(null);
	const resultHeadingRef = useRef<HTMLHeadingElement | null>(null);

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

	const canUseBypass = (reason: CameraBypassReason) => policy.bypassReasons.includes(reason);
	const isAlreadyCleared =
		cameraStatus === "PASSED" ||
		cameraStatus === "BYPASSED" ||
		wordStage === "REMEMBERED" ||
		wordStage === "REVIEW";

	const stageVisible =
		practice.phase === "requesting" ||
		practice.phase === "preview" ||
		practice.phase === "countdown" ||
		practice.phase === "loading_model" ||
		practice.phase === "recording";

	const recordingPercent = Math.min(100, Math.round((practice.recordingMs / MAX_RECORDING_MS) * 100));
	const recordingSeconds = (practice.recordingMs / 1000).toFixed(1);
	const scoreThresholdPoints = Math.round(policy.thresholds.score * 100);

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
					<div>
						<h2 id={`cam-practice-heading-${entryId}`}>Thực hành bằng camera</h2>
						<p className="cam-practice-sub">
							{policy.requiredForProgress
								? "Tự quay lại ký hiệu để so khớp với video mẫu và mở bài tiếp theo."
								: "Thực hành tùy chọn để tự kiểm tra động tác với video mẫu."}
						</p>
					</div>
				</div>
				<div className="cam-practice-badges">
					<span
						className={`cam-policy-badge ${policy.requiredForProgress ? "tone-required" : "tone-optional"}`}
						data-testid="camera-policy-badge"
					>
						{policy.requiredForProgress ? "Bắt buộc để qua bài" : "Tùy chọn khuyến khích"}
					</span>
					{cameraStatus === "PASSED" && (
						<span className="cam-status-badge tone-passed" data-testid="camera-passed-badge">
							<CheckCircle2 size={14} aria-hidden="true" />
							Đã luyện camera
						</span>
					)}
					{cameraStatus === "BYPASSED" && (
						<span className="cam-status-badge tone-bypass" data-testid="camera-bypass-badge">
							Đã dùng lối thay thế
						</span>
					)}
				</div>
			</header>

			<div className="cam-privacy-banner" data-testid="camera-privacy-banner">
				<ShieldCheck size={18} aria-hidden="true" />
				<p>
					<strong>Riêng tư trên thiết bị:</strong> Video của bạn chỉ xử lý trên máy, không gửi đi hay lưu trữ. Chỉ điểm đối chiếu và trạng thái hoàn thành được gửi về máy chủ.
				</p>
			</div>

			{practice.privacyNotice && (
				<p className="cam-inline-notice" role="status" data-testid="camera-privacy-notice">
					{practice.privacyNotice}
				</p>
			)}

			{practice.cpuFallbackNotice && stageVisible && (
				<p className="cam-inline-notice" role="status">
					Thiết bị đang dùng chế độ xử lý CPU nên tốc độ nhận diện có thể chậm hơn một chút.
				</p>
			)}

			{/* Keep <video> mounted whenever template exists so CameraSession/createPracticeCapture always receives a valid element */}
			<div
				className={`cam-stage-wrap${stageVisible ? "" : " is-hidden"}${
					practice.showSampleSideBySide && sampleVideoUrl ? " is-split" : ""
				}`}
				aria-hidden={!stageVisible}
			>
				<div className="cam-viewport" data-testid="camera-practice-viewport">
					<video
						ref={practice.videoRef}
						className="cam-video-mirrored"
						playsInline
						muted
						aria-label={`Khung xem trước camera thực hành từ ${wordLabel}`}
					/>
					<div className="cam-guide-frame" aria-hidden="true">
						<span className="cam-guide-label">Đặt đầu, hai vai và hai tay trong khung</span>
					</div>

					{practice.phase === "requesting" && (
						<div className="cam-overlay-scrim">
							<Loader2 size={28} className="cam-spin" aria-hidden="true" />
							<p>Đang chờ bạn cấp quyền camera…</p>
						</div>
					)}

					{practice.phase === "countdown" && (
						<div className="cam-overlay-scrim cam-countdown-overlay" data-testid="camera-countdown">
							<span className="cam-countdown-number">{practice.countdown}</span>
							<p>Chuẩn bị thực hiện ký hiệu “{wordLabel}”</p>
						</div>
					)}

					{practice.phase === "loading_model" && (
						<div className="cam-overlay-scrim cam-loading-overlay" data-testid="camera-model-loading">
							<Loader2 size={26} className="cam-spin" aria-hidden="true" />
							<p>{practice.modelProgress?.assetLabel ?? "Đang tải mô hình nhận diện…"}</p>
							<div
								className="cam-progress-track"
								role="progressbar"
								aria-label="Tiến độ tải mô hình nhận diện"
								aria-valuemin={0}
								aria-valuemax={100}
								aria-valuenow={practice.modelProgress?.percent ?? 0}
							>
								<div
									className="cam-progress-fill"
									style={{ width: `${practice.modelProgress?.percent ?? 35}%` }}
								/>
							</div>
							<span className="cam-progress-meta">
								{practice.modelProgress?.percent !== null && practice.modelProgress?.percent !== undefined
									? `${practice.modelProgress.percent}%`
									: "Đang tải…"}
							</span>
						</div>
					)}

					{practice.phase === "recording" && (
						<div className="cam-recording-hud" data-testid="camera-recording-hud">
							<span className="cam-rec-dot" aria-hidden="true" />
							<span>Đang quay · {recordingSeconds}s / 8.0s</span>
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
				<div className="cam-no-template" data-testid="camera-no-template">
					<p className="cam-no-template-title">Chưa có dữ liệu đối chiếu cho từ này.</p>
					<p>
						Từ “{wordLabel}” hiện chưa có mẫu khung xương để đối chiếu bằng camera. Bạn có thể chọn lối thay thế để tiếp tục học bài tiếp theo (không tự đánh dấu đã nhớ từ).
					</p>
					{!isAlreadyCleared && canUseBypass("NO_TEMPLATE") && (
						<div className="cam-actions">
							<button
								type="button"
								className="study-button primary"
								onClick={() => void practice.submitBypass("NO_TEMPLATE")}
								data-testid="camera-bypass-no-template"
							>
								{BYPASS_REASON_COPY.NO_TEMPLATE.buttonLabel}
							</button>
						</div>
					)}
					{isAlreadyCleared && (
						<p className="cam-cleared-note">
							Từ này đã đủ điều kiện mở bài tiếp theo. Bạn vẫn cần làm bài luyện tập để xác nhận đã nhớ.
						</p>
					)}
				</div>
			)}

			{practice.phase === "idle" && (
				<div className="cam-idle-controls" data-testid="camera-idle-controls">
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
						{canUseBypass("ACCESSIBILITY") && !isAlreadyCleared && (
							<button
								type="button"
								className="study-button"
								onClick={() => void practice.submitBypass("ACCESSIBILITY")}
								data-testid="camera-bypass-accessibility"
							>
								{BYPASS_REASON_COPY.ACCESSIBILITY.buttonLabel}
							</button>
						)}
					</div>
					<p className="cam-hint-note">
						Chỉ dùng camera (không xin micro). Lối học thay thế giúp bạn tiếp tục bài học khi không thể dùng camera và không đánh dấu đã nhớ từ.
					</p>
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
				<div className="cam-preview-controls" data-testid="camera-preview-controls">
					<div className="cam-actions">
						<button
							type="button"
							className="study-button primary"
							onClick={practice.startCountdownAndRecord}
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
					<p className="cam-hint-note">
						Đứng cách camera khoảng một sải tay, đủ sáng phía trước. Hệ thống tự cắt đoạn đang ký (tối đa 8 giây).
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
					<div
						className="cam-progress-track"
						role="progressbar"
						aria-label="Thời gian quay ký hiệu"
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={recordingPercent}
					>
						<div className="cam-progress-fill tone-rec" style={{ width: `${recordingPercent}%` }} />
					</div>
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

			{practice.phase === "submitting" && (
				<div className="cam-submitting" role="status" data-testid="camera-submitting">
					<Loader2 size={20} className="cam-spin" aria-hidden="true" />
					<span>Đang chấm và xác nhận kết quả từ máy chủ…</span>
				</div>
			)}

			{(practice.phase === "denied" ||
				practice.phase === "no_camera" ||
				practice.phase === "unsupported" ||
				practice.phase === "error") && (
				<div className="cam-alert-box" role="alert" data-testid="camera-capture-error">
					<AlertCircle size={20} aria-hidden="true" />
					<div className="cam-alert-body">
						<h3>
							{practice.phase === "denied"
								? "Chưa được cấp quyền camera"
								: practice.phase === "no_camera"
									? "Không tìm thấy camera"
									: practice.phase === "unsupported"
										? "Thiết bị chưa hỗ trợ xử lý camera"
										: "Chưa thực hiện được lượt camera"}
						</h3>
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
							{practice.phase === "denied" && canUseBypass("PERMISSION_DENIED") && (
								<button
									type="button"
									className="study-button"
									onClick={() => void practice.submitBypass("PERMISSION_DENIED")}
									data-testid="camera-bypass-permission"
								>
									{BYPASS_REASON_COPY.PERMISSION_DENIED.buttonLabel}
								</button>
							)}
							{practice.phase === "no_camera" && canUseBypass("NO_CAMERA") && (
								<button
									type="button"
									className="study-button"
									onClick={() => void practice.submitBypass("NO_CAMERA")}
									data-testid="camera-bypass-no-camera"
								>
									{BYPASS_REASON_COPY.NO_CAMERA.buttonLabel}
								</button>
							)}
							{(practice.phase === "unsupported" || practice.phase === "error") &&
								canUseBypass("DEVICE_UNSUPPORTED") && (
									<button
										type="button"
										className="study-button"
										onClick={() => void practice.submitBypass("DEVICE_UNSUPPORTED")}
										data-testid="camera-bypass-unsupported"
									>
										{BYPASS_REASON_COPY.DEVICE_UNSUPPORTED.buttonLabel}
									</button>
								)}
							{canUseBypass("ACCESSIBILITY") && (
								<button
									type="button"
									className="study-button study-button-subtle"
									onClick={() => void practice.submitBypass("ACCESSIBILITY")}
									data-testid="camera-bypass-accessibility-alt"
								>
									Lối học trợ năng
								</button>
							)}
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
						{practice.pendingSubmission && practice.pendingSubmission.payload.outcome !== "BYPASS" && !practice.pendingSubmission.unscorable && (
							<p className="cam-preserved-score">
								Kết quả đo được vẫn đang giữ nguyên: Mức giống mẫu{" "}
								<strong>{Math.round(practice.pendingSubmission.payload.score * 100)}/100</strong>.
							</p>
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
						practice.completed.verdict.bypass
							? "tone-bypass"
							: practice.completed.verdict.passed
								? "tone-passed"
								: practice.completed.unscorable
									? "tone-unscorable"
									: "tone-retry"
					}`}
					data-testid="camera-result-card"
					data-verdict={
						practice.completed.verdict.bypass
							? "bypass"
							: practice.completed.verdict.passed
								? "passed"
								: "failed"
					}
				>
					<h3 ref={resultHeadingRef} tabIndex={-1}>
						{practice.completed.verdict.bypass
							? "Đã ghi nhận lối học thay thế"
							: practice.completed.verdict.passed
								? "Khớp mẫu — Đạt thực hành camera"
								: practice.completed.unscorable
									? "Chưa chấm được lượt này"
									: "Chưa khớp mẫu — Hãy thử lại"}
					</h3>

					{practice.completed.verdict.bypass ? (
						<p>
							Lý do:{" "}
							<strong>
								{practice.completed.payload.bypassReason
									? BYPASS_REASON_COPY[practice.completed.payload.bypassReason].label
									: "Lối học thay thế"}
							</strong>
							. Lối thay thế mở đường sang bài tiếp theo và không đánh dấu đã nhớ từ.
						</p>
					) : (
						<>
							<div className="cam-metrics-row">
								{!practice.completed.unscorable && (
									<div className="cam-metric">
										<span className="cam-metric-label">Mức giống mẫu</span>
										<strong className="cam-metric-value" data-testid="camera-score-value">
											{Math.round(practice.completed.payload.score * 100)}/100
										</strong>
										<span className="cam-metric-sub">Ngưỡng đạt: {scoreThresholdPoints}/100</span>
									</div>
								)}
								<div className="cam-metric">
									<span className="cam-metric-label">Chất lượng ghi hình</span>
									<strong className="cam-metric-value" data-testid="camera-quality-value">
										{qualityLevelLabel(
											practice.completed.payload.quality,
											!practice.completed.unscorable,
										).label}
										{!practice.completed.unscorable
											? ` (${Math.round(practice.completed.payload.quality * 100)}%)`
											: ""}
									</strong>
									<span className="cam-metric-sub">
										{practice.completed.verdict.bestScore !== null
											? `Điểm cao nhất: ${Math.round(practice.completed.verdict.bestScore * 100)}/100`
											: "Chưa có điểm đạt"}
									</span>
								</div>
							</div>

							{practice.completed.tips.length > 0 && (
								<div className="cam-tips-box" data-testid="camera-result-tips">
									<p className="cam-tips-title">Gợi ý cải thiện:</p>
									<ul>
										{practice.completed.tips.map((tip) => (
											<li key={tip}>{tip}</li>
										))}
									</ul>
								</div>
							)}

							{!practice.completed.verdict.passed && practice.completed.tips.length === 0 && (
								<p className="cam-hint-note">
									Hãy xem lại video mẫu ở tốc độ chậm để chỉnh hướng tay và nhịp động tác, sau đó thử lại.
								</p>
							)}
						</>
					)}

					<div className="cam-actions">
						{practice.hasTemplate && (
							<button
								type="button"
								className={`study-button${practice.completed.verdict.passed || practice.completed.verdict.bypass ? "" : " primary"}`}
								onClick={practice.retryPractice}
								data-testid="camera-retry-btn"
							>
								<RefreshCw size={16} aria-hidden="true" />
								Thử lại
							</button>
						)}
						<button
							type="button"
							className="study-button"
							onClick={onReviewSample}
							data-testid="camera-review-sample-btn"
						>
							<Eye size={16} aria-hidden="true" />
							Xem lại mẫu
						</button>
					</div>
				</div>
			)}
		</section>
	);
}
