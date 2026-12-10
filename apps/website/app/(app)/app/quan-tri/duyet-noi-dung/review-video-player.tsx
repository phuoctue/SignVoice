"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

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
	const { t: adminT } = useAdminCopy();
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
					onStatusAnnounce?.(adminT("playingVideoForValue", { v0: String(word) }));
				})
				.catch(() => {
					setPlaying(false);
					setLoadFailed(true);
					onStatusAnnounce?.(adminT("couldnTPlayVideoForValue", { v0: String(word) }));
				});
		} else {
			el.pause();
			setPlaying(false);
			onStatusAnnounce?.(adminT("pausedVideoForValue", { v0: String(word) }));
		}
	}, [hasPlayableVideo, onStatusAnnounce, word, adminT]);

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
							? adminT("referenceVideoIsMissingReferencemissing")
							: adminT("thisEntryHasNoSignVideo")}
					</p>
					<p className="cr-video-missing-desc">
						{adminT("addAValidVideoBeforeApprovingYouCan")}</p>
				</div>
			</div>
		);
	}

	return (
		<section
			className="cr-player-card"
			aria-label={adminT("comparisonVideoPlayerForValue", { v0: String(word) })}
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
					aria-label={adminT("sampleSignVideoForValue", { v0: String(word) })}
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
						aria-label={playing ? adminT("pauseVideo") : adminT("playVideo")}
						data-testid="review-video-play-btn"
					>
						{playing ? (
							<>
								<Pause size={16} aria-hidden="true" />
								<span>{adminT("pause")}</span>
							</>
						) : (
							<>
								<Play size={16} aria-hidden="true" />
								<span>{adminT("play")}</span>
							</>
						)}
					</button>

					<input
						type="range"
						className="cr-player-range"
						aria-label={adminT("videoPosition")}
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
						<legend className="sr-only">{adminT("videoPlaybackSpeed")}</legend>
						<span className="cr-player-opt-label" aria-hidden="true">
							<Film size={14} />
							<span>{adminT("speed")}</span>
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
									onStatusAnnounce?.(adminT("videoPlaybackSpeedValueX", { v0: String(rate) }));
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
									next ? adminT("videoLoopingEnabled") : adminT("videoLoopingDisabled"),
								);
								return next;
							});
						}}
					>
						<Repeat size={15} aria-hidden="true" />
						<span>{loop ? adminT("loopOn") : adminT("loopOff")}</span>
					</button>
				</div>
			</div>

			{loadFailed && (
				<p className="cr-player-error" role="alert" data-testid="review-video-error">
					<AlertTriangle size={16} aria-hidden="true" />
					<span>{adminT("couldnTPlayThisVideoFileCheckThe")}</span>
				</p>
			)}
		</section>
	);
}
