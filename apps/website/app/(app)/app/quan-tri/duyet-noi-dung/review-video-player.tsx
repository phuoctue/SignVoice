"use client";

import {
	AlertTriangle,
	Film,
	Pause,
	Play,
	Repeat,
} from "lucide-react";
import {
	type RefObject,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";

export type ReviewVideoPlayerHandle = {
	togglePlay: () => void;
};

const SPEED_OPTIONS = [0.5, 0.75, 1] as const;

function formatClock(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
	const total = Math.floor(seconds);
	const mins = Math.floor(total / 60);
	const secs = total % 60;
	return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function ReviewVideoPlayer({
	videoUrl,
	thumbnailUrl,
	word,
	referenceMissing,
	playerRef,
	onStatusAnnounce,
}: {
	videoUrl: string;
	thumbnailUrl?: string;
	word: string;
	referenceMissing: boolean;
	playerRef?: RefObject<ReviewVideoPlayerHandle | null>;
	onStatusAnnounce?: (message: string) => void;
}) {
	const videoElRef = useRef<HTMLVideoElement | null>(null);
	const [playing, setPlaying] = useState(false);
	const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
	const [loop, setLoop] = useState(true);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const [loadFailed, setLoadFailed] = useState(false);

	const hasPlayableVideo = Boolean(videoUrl) && !referenceMissing;

	useEffect(() => {
		const el = videoElRef.current;
		if (el) {
			el.playbackRate = speed;
		}
	}, [speed]);

	const togglePlay = useCallback(() => {
		const el = videoElRef.current;
		if (!el || !hasPlayableVideo) return;
		if (el.paused) {
			void el
				.play()
				.then(() => {
					setPlaying(true);
					setLoadFailed(false);
					onStatusAnnounce?.(`Đang phát video cho từ "${word}".`);
				})
				.catch(() => {
					setPlaying(false);
					setLoadFailed(true);
					onStatusAnnounce?.(`Không phát được video cho từ "${word}".`);
				});
		} else {
			el.pause();
			setPlaying(false);
			onStatusAnnounce?.(`Đã tạm dừng video cho từ "${word}".`);
		}
	}, [hasPlayableVideo, onStatusAnnounce, word]);

	useImperativeHandle(
		playerRef,
		() => ({
			togglePlay,
		}),
		[togglePlay],
	);

	if (!hasPlayableVideo) {
		return (
			<div
				className="cr-video-missing"
				role="alert"
				data-testid="review-video-missing"
			>
				<AlertTriangle size={22} aria-hidden="true" />
				<div>
					<p className="cr-video-missing-title">
						{referenceMissing
							? "Video tham chiếu đang bị thiếu (referenceMissing)"
							: "Mục từ chưa có video ký hiệu"}
					</p>
					<p className="cr-video-missing-desc">
						Cần bổ sung video hợp lệ trước khi có thể chọn Duyệt. Bạn vẫn có thể
						Lưu nháp hoặc Yêu cầu sửa.
					</p>
				</div>
			</div>
		);
	}

	return (
		<section
			className="cr-player-card"
			aria-label={`Trình phát video đối chiếu cho từ ${word}`}
			data-testid="review-video-player"
		>
			<div className="cr-player-stage">
				{/* biome-ignore lint/a11y/useMediaCaption: Sign language reference videos have no audio track; textual meaning and instructions are shown alongside. */}
				<video
					ref={videoElRef}
					className="cr-player-video"
					src={videoUrl}
					poster={thumbnailUrl || undefined}
					loop={loop}
					playsInline
					preload="metadata"
					aria-label={`Video ký hiệu mẫu cho từ ${word}`}
					onClick={togglePlay}
					onLoadedMetadata={({ currentTarget }) => {
						currentTarget.playbackRate = speed;
						setDuration(currentTarget.duration || 0);
						setLoadFailed(false);
					}}
					onTimeUpdate={({ currentTarget }) => {
						setCurrentTime(currentTarget.currentTime || 0);
					}}
					onPlay={() => {
						setPlaying(true);
						setLoadFailed(false);
					}}
					onPause={() => setPlaying(false)}
					onEnded={() => {
						if (!loop) setPlaying(false);
					}}
					onError={() => {
						setPlaying(false);
						setLoadFailed(true);
					}}
				/>
			</div>

			<div className="cr-player-controls">
				<div className="cr-player-scrubber">
					<button
						type="button"
						className="qt-btn qt-btn-primary qt-btn-sm cr-player-play-btn"
						onClick={togglePlay}
						aria-pressed={playing}
						aria-label={playing ? "Tạm dừng video" : "Phát video"}
						data-testid="review-video-play-btn"
					>
						{playing ? (
							<>
								<Pause size={16} aria-hidden="true" />
								<span>Tạm dừng</span>
							</>
						) : (
							<>
								<Play size={16} aria-hidden="true" />
								<span>Phát</span>
							</>
						)}
					</button>

					<input
						type="range"
						className="cr-player-range"
						aria-label="Vị trí phát video"
						min={0}
						max={duration > 0 ? duration : 1}
						step={0.05}
						value={Math.min(currentTime, duration > 0 ? duration : 1)}
						disabled={duration <= 0}
						onChange={({ currentTarget }) => {
							const el = videoElRef.current;
							const next = currentTarget.valueAsNumber;
							if (el && Number.isFinite(next)) {
								el.currentTime = next;
								setCurrentTime(next);
							}
						}}
					/>

					<span className="cr-player-time" aria-live="off">
						{formatClock(currentTime)} / {formatClock(duration)}
					</span>
				</div>

				<div className="cr-player-options">
					<fieldset className="cr-speed-group">
						<legend className="sr-only">Tốc độ phát video</legend>
						<span className="cr-player-opt-label" aria-hidden="true">
							<Film size={14} />
							<span>Tốc độ</span>
						</span>
						{SPEED_OPTIONS.map((rate) => (
							<button
								key={rate}
								type="button"
								className="cr-speed-btn"
								aria-pressed={speed === rate}
								data-testid={`review-video-speed-${rate}`}
								onClick={() => {
									setSpeed(rate);
									if (videoElRef.current) {
										videoElRef.current.playbackRate = rate;
									}
									onStatusAnnounce?.(`Tốc độ phát video: ${rate}x.`);
								}}
							>
								{rate}x
							</button>
						))}
					</fieldset>

					<button
						type="button"
						className="cr-loop-btn"
						aria-pressed={loop}
						data-testid="review-video-loop-btn"
						onClick={() => {
							setLoop((prev) => {
								const next = !prev;
								onStatusAnnounce?.(
									next ? "Đã bật lặp lại video." : "Đã tắt lặp lại video.",
								);
								return next;
							});
						}}
					>
						<Repeat size={15} aria-hidden="true" />
						<span>{loop ? "Lặp lại: Bật" : "Lặp lại: Tắt"}</span>
					</button>
				</div>
			</div>

			{loadFailed && (
				<p className="cr-player-error" role="alert" data-testid="review-video-error">
					<AlertTriangle size={16} aria-hidden="true" />
					<span>Không phát được tệp video này. Kiểm tra lại đường dẫn media trước khi duyệt.</span>
				</p>
			)}
		</section>
	);
}
