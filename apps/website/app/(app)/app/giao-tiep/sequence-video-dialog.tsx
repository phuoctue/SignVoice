import { useRef, useState } from "react";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { ModalDialog } from "../tu-dien/library-controls";
import type { PlaybackSequenceItem } from "./sign-sequence-data";

export function SequenceVideoDialog({
	items,
	initialIndex,
	playSequence,
	onClose,
}: {
	items: PlaybackSequenceItem[];
	initialIndex: number;
	playSequence: boolean;
	onClose: () => void;
}) {
	const [index, setIndex] = useState(initialIndex);
	const [videoError, setVideoError] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);

	const current = items[index];
	const videoPath = current?.type === "sign" ? current.videoPath : undefined;
	const fallbackImage = current?.posterPath ?? current?.imagePaths[0];

	function move(delta: number) {
		const next = index + delta;
		if (next < 0 || next >= items.length) return;
		setIndex(next);
		setVideoError(false);
	}

	return (
		<ModalDialog
			open={Boolean(current)}
			onClose={onClose}
			ariaLabel={
				current
					? `${index + 1}/${items.length}: ${current.text}`
					: "Trình phát ký hiệu"
			}
			testId="sign-sequence-dialog"
			panelClassName="comm-video-dialog"
		>
			{current && (
				<>
					<div className="comm-video-head">
						<h2>
							{index + 1}/{items.length}: {current.text}
						</h2>
						<button
							type="button"
							className="comm-icon-btn"
							aria-label="Đóng"
							onClick={onClose}
						>
							<MaterialIcon name="close" className="size-5" />
						</button>
					</div>

					<div className="comm-video-stage">
						{videoPath && !videoError ? (
							<video
								key={`${index}:${videoPath}`}
								ref={videoRef}
								src={videoPath}
								poster={current.posterPath}
								aria-label={`Video ký hiệu ${current.text}`}
								muted
								autoPlay
								playsInline
								controls
								onError={() => setVideoError(true)}
								onEnded={() => {
									if (playSequence && index < items.length - 1) {
										move(1);
									}
								}}
							/>
						) : fallbackImage ? (
							// biome-ignore lint/performance/noImgElement: Managed reference poster fallback.
							<img
								src={fallbackImage}
								alt={`Ảnh ký hiệu ${current.text}`}
							/>
						) : (
							<MaterialIcon name="sign_language_outlined" className="size-12" />
						)}
					</div>

					{!videoPath && (
						<p className="comm-segment-msg" role="status">
							Chưa có video cho đoạn này. Bấm tiếp để xem đoạn sau.
						</p>
					)}

					{videoError && (
						<p className="comm-field-error" role="alert">
							Không phát được video. Bạn có thể thử lại.
						</p>
					)}

					{videoPath && !videoError && (
						<div className="comm-video-controls">
							<button
								type="button"
								className="comm-btn conv-btn-outline"
								onClick={() => void videoRef.current?.play()}
							>
								Phát
							</button>
							<button
								type="button"
								className="comm-btn conv-btn-outline"
								onClick={() => videoRef.current?.pause()}
							>
								Dừng
							</button>
							<button
								type="button"
								className="comm-btn conv-btn-outline"
								onClick={() => {
									if (videoRef.current) {
										videoRef.current.currentTime = 0;
										void videoRef.current.play();
									}
								}}
							>
								Phát lại
							</button>
						</div>
					)}

					<div className="comm-video-footer">
						<div className="comm-font-tools">
							<button
								type="button"
								className="comm-btn conv-btn-outline"
								disabled={index <= 0}
								onClick={() => move(-1)}
							>
								Trước
							</button>
							<button
								type="button"
								className="comm-btn conv-btn-outline"
								disabled={index >= items.length - 1}
								onClick={() => move(1)}
							>
								Tiếp
							</button>
						</div>
						<div className="comm-font-tools">
							{videoError && (
								<button
									type="button"
									className="comm-btn conv-btn-secondary"
									onClick={() => setVideoError(false)}
								>
									Thử lại
								</button>
							)}
							<button
								type="button"
								className="comm-btn comm-btn-primary"
								onClick={onClose}
							>
								Đóng
							</button>
						</div>
					</div>
				</>
			)}
		</ModalDialog>
	);
}
