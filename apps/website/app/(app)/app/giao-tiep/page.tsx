"use client";

import {
	Copy,
	ListVideo,
	Maximize2,
	Minus,
	Plus,
	RotateCcw,
	Save,
	Smartphone,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { readCommunicateDraft, writeCommunicateDraft } from "../../../../lib/communicate-draft";
import { notify } from "../../../../lib/notify";
import { decodeConversation } from "../hoi-thoai/conversation-data";
import { ModalDialog } from "../tu-dien/library-controls";
import {
	buildPlaybackItems,
	decodeSignSequence,
	maxSignSequenceTextLength,
	type PlaybackSequenceItem,
	type SignSegmentItem,
	segmentAttribution,
	segmentPictures,
	segmentStatusMessage,
	validateSignSequenceInput,
	visibleSignSegments,
} from "./sign-sequence-data";
import "./giao-tiep.css";

function ReferenceImages({
	urls,
	word,
}: {
	urls: string[];
	word: string;
}) {
	const [index, setIndex] = useState(0);
	const safeIndex = Math.min(index, Math.max(0, urls.length - 1));
	return (
		<div className="comm-gallery">
			<div className="comm-gallery-frame">
				{/* biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express. */}
				<img
					src={urls[safeIndex]}
					alt={`${word}, ảnh ${safeIndex + 1}`}
					loading="lazy"
				/>
			</div>
			{urls.length > 1 && (
				<div className="comm-gallery-nav">
					<button
						type="button"
						className="comm-icon-btn"
						aria-label="Ảnh trước"
						disabled={safeIndex === 0}
						onClick={() => setIndex(Math.max(0, safeIndex - 1))}
					>
						<MaterialIcon name="chevron_left" className="size-5" />
					</button>
					<span>
						Ảnh {safeIndex + 1}/{urls.length} · Xem thứ tự động tác
					</span>
					<button
						type="button"
						className="comm-icon-btn"
						aria-label="Ảnh tiếp"
						disabled={safeIndex >= urls.length - 1}
						onClick={() => setIndex(Math.min(urls.length - 1, safeIndex + 1))}
					>
						<MaterialIcon name="chevron_right" className="size-5" />
					</button>
				</div>
			)}
		</div>
	);
}

function SequenceVideoDialog({
	open,
	items,
	initialIndex,
	playSequence,
	onClose,
}: {
	open: boolean;
	items: PlaybackSequenceItem[];
	initialIndex: number;
	playSequence: boolean;
	onClose: () => void;
}) {
	const [index, setIndex] = useState(initialIndex);
	const [videoError, setVideoError] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);

	useEffect(() => {
		if (open) {
			setIndex(initialIndex);
			setVideoError(false);
		}
	}, [open, initialIndex]);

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
			open={open && Boolean(current)}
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

export default function CommunicatePage() {
	const { id, request } = useAppAccount();
	const [text, setText] = useState(() => readCommunicateDraft(id));
	const [fontSize, setFontSize] = useState(24);
	const [fieldError, setFieldError] = useState<string | undefined>();
	const [segments, setSegments] = useState<SignSegmentItem[] | null>(null);
	const [loadingSequence, setLoadingSequence] = useState(false);
	const [sequenceError, setSequenceError] = useState<string | undefined>();
	const [savingHistory, setSavingHistory] = useState(false);
	const [savedConversationId, setSavedConversationId] = useState<
		string | undefined
	>();
	const [fullscreen, setFullscreen] = useState(false);
	const [dialogState, setDialogState] = useState<{
		open: boolean;
		items: PlaybackSequenceItem[];
		initialIndex: number;
		playSequence: boolean;
	}>({ open: false, items: [], initialIndex: 0, playSequence: false });

	const abortRef = useRef<AbortController | null>(null);
	const requestVersion = useRef(0);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const fullscreenButtonRef = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		return () => {
			abortRef.current?.abort();
		};
	}, []);

	function changeFontSize(delta: number) {
		setFontSize((prev) => Math.max(18, Math.min(48, prev + delta)));
	}

	async function handleLookupSequence() {
		const check = validateSignSequenceInput(text);
		if (check.error || !check.text) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		setFieldError(undefined);
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		const version = ++requestVersion.current;
		setLoadingSequence(true);
		setSequenceError(undefined);
		try {
			const data = await request(
				"/api/v1/sign-sequence",
				(raw) => decodeSignSequence(raw),
				{
					method: "POST",
					body: { text: check.text },
					signal: controller.signal,
				},
			);
			if (controller.signal.aborted || version !== requestVersion.current) return;
			setSegments(data.segments);
		} catch {
			if (controller.signal.aborted || version !== requestVersion.current) return;
			setSequenceError(
				"Không tải được ký hiệu. Văn bản của bạn vẫn được giữ nguyên.",
			);
		} finally {
			if (!controller.signal.aborted && version === requestVersion.current) {
				setLoadingSequence(false);
			}
		}
	}

	async function handleCopyText() {
		const check = validateSignSequenceInput(text);
		if (check.error) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		try {
			await navigator.clipboard.writeText(text.trim());
			notify.success("Đã sao chép văn bản.");
		} catch {
			notify.error("Không sao chép được văn bản.");
		}
	}

	async function handleSaveHistory() {
		const check = validateSignSequenceInput(text);
		if (check.error) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		if (savingHistory) return;
		setSavingHistory(true);
		try {
			const saved = await request(
				"/api/v1/conversations",
				(raw) => decodeConversation(raw),
				{
					method: "POST",
					body: { content: text.trim(), direction: "TEXT" },
				},
			);
			setSavedConversationId(saved.id);
			notify.success("Đã lưu vào lịch sử hội thoại.");
		} catch {
			notify.error("Không lưu được hội thoại.");
		} finally {
			setSavingHistory(false);
		}
	}

	const items = segments ? visibleSignSegments(segments) : null;
	const allPlaybackItems = items ? buildPlaybackItems(items) : [];

	return (
		<div className="comm-page" data-testid="communicate-page">
			<div className="comm-intro">
				<h1>Bạn muốn giao tiếp theo cách nào?</h1>
				<p>
					Nhập văn bản tiếng Việt để tra và phát chuỗi ký hiệu tương ứng ngay
					trên trình duyệt.
				</p>
			</div>

			<section
				className="comm-workspace"
				aria-labelledby="comm-text-heading"
				data-testid="communicate-text-workspace"
			>
				<div className="comm-workspace-top">
					<span className="comm-badge">
						<MaterialIcon name="check_circle" className="size-4" />
						<span id="comm-text-heading">Văn bản &amp; ký hiệu</span>
					</span>
					<div className="comm-font-tools">
						<button
							type="button"
							className="comm-icon-btn"
							aria-label="Giảm cỡ chữ"
							title="Giảm cỡ chữ"
							onClick={() => changeFontSize(-4)}
						>
							<Minus size={18} aria-hidden="true" />
						</button>
						<button
							type="button"
							className="comm-icon-btn"
							aria-label="Tăng cỡ chữ"
							title="Tăng cỡ chữ"
							onClick={() => changeFontSize(4)}
						>
							<Plus size={18} aria-hidden="true" />
						</button>
					</div>
				</div>

				<div className="comm-editor-wrap">
					<label htmlFor="comm-text-input" className="comm-editor-label">
						Văn bản cần chuyển sang ký hiệu
					</label>
					<textarea
						id="comm-text-input"
						ref={textareaRef}
						className="comm-textarea"
						style={{ fontSize: `${fontSize}px` }}
						value={text}
						placeholder="Nhập văn bản tiếng Việt để xem chuỗi ký hiệu..."
						aria-invalid={fieldError ? "true" : undefined}
						aria-describedby={
							fieldError ? "comm-text-error comm-text-count" : "comm-text-count"
						}
						data-testid="communicate-textarea"
						onChange={(event) => {
							const next = event.currentTarget.value;
							setText(next);
							writeCommunicateDraft(id, next);
							if (fieldError) setFieldError(undefined);
							setSavedConversationId(undefined);
						}}
					/>
					<div className="comm-editor-meta">
						{fieldError && (
							<p
								id="comm-text-error"
								className="comm-field-error"
								role="alert"
								data-testid="communicate-field-error"
							>
								{fieldError}
							</p>
						)}
						<span id="comm-text-count" className="comm-char-count">
							{text.length}/{maxSignSequenceTextLength} ký tự
						</span>
					</div>
				</div>

				<div className="comm-actions-primary">
					<button
						type="button"
						className="comm-btn comm-btn-primary"
						disabled={loadingSequence}
						data-testid="communicate-submit"
						onClick={() => void handleLookupSequence()}
					>
						<MaterialIcon name="sign_language_outlined" className="size-5" />
						<span>
							{loadingSequence ? "Đang tìm ký hiệu…" : "Xem ký hiệu"}
						</span>
					</button>
					<button
						type="button"
						className="comm-btn comm-btn-outline"
						onClick={() => void handleCopyText()}
					>
						<Copy size={18} aria-hidden="true" />
						<span>Sao chép</span>
					</button>
					<button
						type="button"
						className="comm-btn comm-btn-secondary"
						disabled={savingHistory}
						data-testid="communicate-save-history"
						onClick={() => void handleSaveHistory()}
					>
						<Save size={18} aria-hidden="true" />
						<span>{savingHistory ? "Đang lưu…" : "Lưu lịch sử"}</span>
					</button>
				</div>

				<div className="comm-actions-secondary">
					<button
						ref={fullscreenButtonRef}
						type="button"
						className="comm-btn comm-btn-outline"
						disabled={!text.trim()}
						onClick={() => setFullscreen(true)}
					>
						<Maximize2 size={18} aria-hidden="true" />
						<span>Toàn màn hình</span>
					</button>
					<button
						type="button"
						className="comm-btn comm-btn-outline"
						disabled={!text && !segments && !fieldError && !sequenceError}
						onClick={() => {
							abortRef.current?.abort();
							requestVersion.current++;
							setText("");
							writeCommunicateDraft(id, "");
							setSegments(null);
							setFieldError(undefined);
							setSequenceError(undefined);
							setLoadingSequence(false);
							setSavedConversationId(undefined);
							textareaRef.current?.focus();
						}}
					>
						<RotateCcw size={18} aria-hidden="true" />
						<span>Nhập lại</span>
					</button>
				</div>

				{savedConversationId && (
					<div
						className="comm-saved-banner"
						role="status"
						data-testid="communicate-saved-banner"
					>
						<span>Đã lưu văn bản vào lịch sử hội thoại.</span>
						<AppLink href={`/app/hoi-thoai/${savedConversationId}`}>
							Xem chi tiết hội thoại →
						</AppLink>
					</div>
				)}

				<div className="comm-sequence-section">
					{loadingSequence && (
						<div
							className="lib-progress"
							role="progressbar"
							aria-label="Đang tìm ký hiệu"
							data-testid="communicate-loading"
						/>
					)}

					{sequenceError && (
						<div className="lib-notice" data-testid="communicate-sequence-error">
							<div className="lib-notice-msg" role="alert">
								<MaterialIcon name="info_outline" className="size-5" />
								<span>{sequenceError}</span>
							</div>
							<button
								type="button"
								className="conv-refresh-btn"
								onClick={() => void handleLookupSequence()}
							>
								Thử lại
							</button>
						</div>
					)}

					{items !== null && (
						<div data-testid="communicate-sequence-results">
							<p className="comm-sequence-note">
								Ký hiệu theo từ/cụm từ trong văn bản. Chưa phải bản dịch ngữ
								pháp ngôn ngữ ký hiệu.
							</p>
							{items.length === 0 ? (
								<p role="status">Không có từ để tra ký hiệu.</p>
							) : (
								<>
									<button
										type="button"
										className="comm-btn comm-btn-outline comm-btn-full"
										data-testid="communicate-play-all"
										onClick={() =>
											setDialogState({
												open: true,
												items: allPlaybackItems,
												initialIndex: 0,
												playSequence: true,
											})
										}
									>
										<ListVideo size={18} aria-hidden="true" />
										<span>Xem lần lượt</span>
									</button>

									<div className="comm-segment-list">
										{items.map((item, idx) => {
											const spelling = item.type === "fingerspelling";
											const found = item.type === "sign" || spelling;
											const pictures = segmentPictures(item);
											const attribution = segmentAttribution(item);
											const hasVideo =
												Boolean(item.videoPath) ||
												(spelling &&
													item.letters.some((letter) =>
														Boolean(letter.videoPath),
													));

											return (
												<article
													key={item.id}
													className="comm-segment-card"
													data-testid="communicate-segment-card"
												>
													<h3>
														{idx + 1}. {item.text}
													</h3>

													{!found && (
														<p className="comm-segment-msg">
															{segmentStatusMessage(item.type)}
														</p>
													)}

													{spelling && (
														<div className="comm-spelling-box">
															<p className="comm-spelling-title">
																Đánh vần thay thế
															</p>
															<div className="comm-letter-chips">
																{item.letters.map((letter) => (
																	<span
																		key={letter.id}
																		className="comm-letter-chip"
																	>
																		{letter.text} (chữ{" "}
																		{letter.word.toUpperCase()})
																	</span>
																))}
															</div>
															{item.hasTone && (
																<p className="comm-segment-msg">
																	Ảnh thể hiện chữ cái cơ bản; dấu thanh được
																	giữ trong văn bản.
																</p>
															)}
														</div>
													)}

													{found && pictures.length > 0 && (
														<>
															<ReferenceImages
																urls={pictures}
																word={
																	spelling
																		? `Đánh vần ${item.text}`
																		: (item.word ?? item.text)
																}
															/>
															{!spelling && item.imagePaths.length === 0 && (
																<p className="comm-segment-msg">
																	Ảnh xem trước; xem video để theo dõi động tác.
																</p>
															)}
														</>
													)}

													{found && hasVideo && (
														<div className="comm-segment-actions">
															<button
																type="button"
																className="comm-btn comm-btn-secondary"
																onClick={() => {
																	if (spelling) {
																		setDialogState({
																			open: true,
																			items: buildPlaybackItems([item]),
																			initialIndex: 0,
																			playSequence: true,
																		});
																	} else {
																		const targetIdx = buildPlaybackItems(
																			items.slice(0, idx),
																		).length;
																		setDialogState({
																			open: true,
																			items: allPlaybackItems,
																			initialIndex: targetIdx,
																			playSequence: false,
																		});
																	}
																}}
															>
																<MaterialIcon
																	name="play_circle_outline"
																	className="size-5"
																/>
																<span>
																	{spelling ? "Xem đánh vần" : "Xem động tác"}
																</span>
															</button>
														</div>
													)}

													{found && attribution && (
														<details className="comm-source-details">
															<summary>Nguồn và giấy phép</summary>
															<p>{attribution}</p>
														</details>
													)}
												</article>
											);
										})}
									</div>
								</>
							)}
						</div>
					)}
				</div>
			</section>

			<section
				className="comm-upcoming-grid"
				aria-label="Tính năng camera và giọng nói trên ứng dụng Android"
				data-testid="communicate-upcoming-tools"
			>
				<article
					className="comm-upcoming-card"
					data-testid="communicate-camera-upcoming"
				>
					<div className="comm-upcoming-head">
						<MaterialIcon
							name="back_hand_outlined"
							className="comm-upcoming-icon size-8"
						/>
						<span className="comm-badge comm-badge-pending">
							Sẽ có trên web
						</span>
					</div>
					<h2>Ký hiệu thành giọng nói (Camera)</h2>
					<p>
						Nhận diện ký hiệu tay qua camera theo thời gian thực đang trong giai
						đoạn thử nghiệm kỹ thuật trên trình duyệt (W8) và không tự động yêu
						cầu quyền camera.
					</p>
					<div className="comm-android-guide">
						<Smartphone size={18} className="shrink-0" aria-hidden="true" />
						<span>
							Hướng dẫn: Mở ứng dụng SignVoice trên Android và chọn{" "}
							<strong>Ký hiệu → Giọng nói</strong> để dùng camera nhận diện ký
							hiệu và phát thành lời nói.
						</span>
					</div>
				</article>

				<article
					className="comm-upcoming-card"
					data-testid="communicate-speech-upcoming"
				>
					<div className="comm-upcoming-head">
						<MaterialIcon
							name="mic_none"
							className="comm-upcoming-icon size-8"
						/>
						<span className="comm-badge comm-badge-pending">
							Sẽ có trên web
						</span>
					</div>
					<h2>Giọng nói thành ký hiệu (Micro)</h2>
					<p>
						Ghi nhận giọng nói tiếng Việt qua microphone đang được thử nghiệm kỹ
						thuật cho trình duyệt web (W9) và không yêu cầu quyền microphone.
					</p>
					<div className="comm-android-guide">
						<Smartphone size={18} className="shrink-0" aria-hidden="true" />
						<span>
							Hướng dẫn: Bạn có thể nhập văn bản trực tiếp ở khung trên để xem
							ký hiệu ngay trên web, hoặc dùng ứng dụng SignVoice trên Android để
							nói qua microphone.
						</span>
					</div>
				</article>
			</section>

			<ModalDialog
				open={fullscreen}
				onClose={() => setFullscreen(false)}
				dismissOnBackdrop={false}
				ariaLabel="Văn bản toàn màn hình"
				testId="communicate-fullscreen"
				panelClassName="comm-fullscreen"
				returnFocusRef={fullscreenButtonRef}
			>
				<div className="comm-fullscreen-bar">
					<button
						type="button"
						className="comm-icon-btn"
						aria-label="Đóng toàn màn hình"
						onClick={() => setFullscreen(false)}
					>
						<MaterialIcon name="close" className="size-5" />
					</button>
					<span>Toàn màn hình</span>
					<div className="comm-font-tools">
						<button
							type="button"
							className="comm-icon-btn"
							aria-label="Giảm cỡ chữ"
							onClick={() => changeFontSize(-6)}
						>
							<Minus size={18} aria-hidden="true" />
						</button>
						<button
							type="button"
							className="comm-icon-btn"
							aria-label="Tăng cỡ chữ"
							onClick={() => changeFontSize(6)}
						>
							<Plus size={18} aria-hidden="true" />
						</button>
					</div>
				</div>
				<div
					className="comm-fullscreen-body"
					style={{ fontSize: `${Math.max(28, fontSize)}px` }}
				>
					{text}
				</div>
				<div className="comm-fullscreen-footer">
					<button
						type="button"
						className="comm-btn comm-btn-outline comm-btn-full"
						onClick={() => setFullscreen(false)}
					>
						Quay lại
					</button>
				</div>
			</ModalDialog>

			<SequenceVideoDialog
				open={dialogState.open}
				items={dialogState.items}
				initialIndex={dialogState.initialIndex}
				playSequence={dialogState.playSequence}
				onClose={() =>
					setDialogState((prev) => ({ ...prev, open: false }))
				}
			/>
		</div>
	);
}
