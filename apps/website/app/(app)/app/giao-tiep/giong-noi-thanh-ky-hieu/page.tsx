"use client";

import {
	Copy,
	ListVideo,
	Maximize2,
	Minus,
	Plus,
	RotateCcw,
	Save,
	Shield,
	Square,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { guestConvertPath } from "../../../../../lib/app-routes";
import {
	readCommunicateDraft,
	writeCommunicateDraft,
} from "../../../../../lib/communicate-draft";
import { notify } from "../../../../../lib/notify";
import { speechFailureMessages } from "../../../../../lib/speech-input";
import { decodeConversation } from "../../hoi-thoai/conversation-data";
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
} from "../sign-sequence-data";
import "../giao-tiep.css";
import { useSpeechRecognition } from "./use-speech-recognition";

const ModalDialog = dynamic(() =>
	import("../../tu-dien/library-controls").then((module) => module.ModalDialog),
);
const SequenceVideoDialog = dynamic(() =>
	import("../sequence-video-dialog").then(
		(module) => module.SequenceVideoDialog,
	),
);

function ReferenceImages({ urls, word }: { urls: string[]; word: string }) {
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

export default function SpeechToSignPage() {
	const { id, isGuest, request } = useAppAccount();
	const router = useRouter();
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

	const speech = useSpeechRecognition((heard) => {
		setText(heard);
		writeCommunicateDraft(id, heard);
		setFieldError(undefined);
		setSavedConversationId(undefined);
	});
	const micFailure = !speech.listening && speech.failure
		? speechFailureMessages[speech.failure]
		: speech.supported === false
			? "Trình duyệt này chưa hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge, hoặc nhập văn bản ở khung bên dưới để xem ký hiệu."
			: undefined;
	const retrying = speech.failure !== undefined && !speech.listening;
	const micTitle = speech.listening ? "Đang lắng nghe…" : retrying ? "Chưa ghi nhận được" : "Cho phép sử dụng microphone";
	const micDescription = speech.listening
		? "Hãy nói rõ ràng bằng tiếng Việt. Văn bản sẽ hiện ở khung bên dưới."
		: "Bật microphone để nhận lời nói và xem ký hiệu tương ứng.";
	const micButton = speech.listening ? "Dừng ghi nhận" : retrying ? "Thử lại" : "Cho phép microphone";

	function toggleListening() {
		if (speech.listening) speech.stop();
		else speech.start(text);
	}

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
			if (controller.signal.aborted || version !== requestVersion.current)
				return;
			setSegments(data.segments);
		} catch {
			if (controller.signal.aborted || version !== requestVersion.current)
				return;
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
		if (isGuest) {
			router.push(guestConvertPath);
			return;
		}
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
		<div className="comm-page" data-testid="speech-to-sign-page">
			<AppHeaderContent title="Giọng nói thành ký hiệu" />

			<div className="comm-perm-wrap" data-testid="speech-mic-panel">
				<div className="comm-orb comm-orb-teal" aria-hidden="true">
					<span className={`comm-orb-ring comm-orb-ring-outer${speech.listening ? " comm-orb-live" : ""}`} />
					<span className={`comm-orb-ring comm-orb-ring-mid${speech.listening ? " comm-orb-live" : ""}`} />
					<span className="comm-orb-core">
						<MaterialIcon name="mic_none" className="size-8" />
					</span>
				</div>

				<h2 className="comm-perm-title">{micTitle}</h2>
				<p className="comm-perm-desc" role="status">{micDescription}</p>

				{micFailure && (
					<div
						className="comm-perm-notice comm-perm-notice-red"
						role="alert"
						data-testid="speech-mic-error"
					>
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{micFailure}</span>
					</div>
				)}

				<div className="comm-perm-notice comm-perm-notice-teal">
					<Shield size={19} className="shrink-0" aria-hidden="true" />
					<span>
						Khi trình duyệt hỏi quyền truy cập, hãy chọn Cho phép. Bạn có thể
						thay đổi quyền bất cứ lúc nào.
					</span>
				</div>

				<p className="comm-perm-subnote">
					Nhận giọng nói có thể cần kết nối Internet. Âm thanh không được lưu
					và không gửi lên máy chủ SignVoice.
				</p>

				<div className="comm-perm-actions">
					{speech.supported && (
						<button
							type="button"
							className={`comm-btn comm-btn-full ${speech.listening ? "comm-btn-stop" : "comm-btn-teal"}`}
							data-testid="speech-mic-toggle"
							onClick={toggleListening}
						>
							{speech.listening ? <Square size={18} aria-hidden="true" /> : <MaterialIcon name="mic_none" className="size-5" />}
							<span>{micButton}</span>
						</button>
					)}
					<button
						type="button"
						className="comm-perm-type-btn"
						onClick={() => textareaRef.current?.focus()}
					>
						<MaterialIcon name="keyboard" className="size-5 shrink-0" />
						<span>Nhập văn bản để xem ký hiệu</span>
					</button>
					<AppLink href="/app/giao-tiep" className="comm-perm-later">
						Để sau
					</AppLink>
				</div>
			</div>

			<section
				className="comm-workspace"
				aria-labelledby="comm-text-heading"
				data-testid="communicate-text-workspace"
			>
				<div className="comm-workspace-top">
					<span className="comm-badge">
						<MaterialIcon name="check_circle" className="size-4" />
						<span id="comm-text-heading">Văn bản ghi nhận</span>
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
						Văn bản &amp; ký hiệu
					</label>
					<textarea
						id="comm-text-input"
						ref={textareaRef}
						className="comm-textarea"
						style={{ fontSize: `${fontSize}px` }}
						value={text}
						readOnly={speech.listening}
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

			{fullscreen && (
				<ModalDialog
					open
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
			)}

			{dialogState.open && (
				<SequenceVideoDialog
					items={dialogState.items}
					initialIndex={dialogState.initialIndex}
					playSequence={dialogState.playSequence}
					onClose={() =>
						setDialogState((prev) => ({ ...prev, open: false }))
					}
				/>
			)}
		</div>
	);
}
