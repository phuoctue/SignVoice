"use client";

import {
	BookmarkCheck,
	Copy,
	Hand,
	ListVideo,
	Maximize2,
	Mic,
	Minus,
	Play,
	Plus,
	RotateCcw,
	Send,
	Shield,
	Square,
} from "lucide-react";
import dynamic from "next/dynamic";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import {
	readCommunicateDraft,
	writeCommunicateDraft,
} from "../../../../../lib/communicate-draft";
import { notify } from "../../../../../lib/notify";
import { speechFailureMessages } from "../../../../../lib/speech-input";
import { CommunicateHeader } from "../communicate-header";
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
import { useSaveConversation } from "../use-save-conversation";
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
					width={480}
					height={270}
					loading="lazy"
					decoding="async"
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
					<span>Ảnh {safeIndex + 1}/{urls.length}</span>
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
	const { id, request } = useAppAccount();
	const conversation = useSaveConversation("TEXT");
	const [text, setText] = useState(() => readCommunicateDraft(id));
	const [typed, setTyped] = useState("");
	const [heardSpeech, setHeardSpeech] = useState(false);
	const [fontSize, setFontSize] = useState(16);
	const [fieldError, setFieldError] = useState<string | undefined>();
	const [segments, setSegments] = useState<SignSegmentItem[] | null>(null);
	const [lookedUp, setLookedUp] = useState("");
	const [loadingSequence, setLoadingSequence] = useState(false);
	const [sequenceError, setSequenceError] = useState<string | undefined>();
	const [fullscreen, setFullscreen] = useState(false);
	const [dialogState, setDialogState] = useState<{
		open: boolean;
		items: PlaybackSequenceItem[];
		initialIndex: number;
		playSequence: boolean;
	}>({ open: false, items: [], initialIndex: 0, playSequence: false });

	function changeText(next: string) {
		setText(next);
		writeCommunicateDraft(id, next);
		setFieldError(undefined);
		conversation.forget();
	}

	const speech = useSpeechRecognition((heard) => {
		setHeardSpeech(true);
		changeText(heard);
	});
	const micFailure = !speech.listening && speech.failure
		? speechFailureMessages[speech.failure]
		: speech.supported === false
			? "Trình duyệt này chưa hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge, hoặc nhập văn bản ở khung bên dưới để xem ký hiệu."
			: undefined;
	const retrying = speech.failure !== undefined && !speech.listening;
	const transcribed = heardSpeech && !speech.listening && Boolean(text);
	const micTitle = speech.listening ? "Đang nghe giọng nói…" : retrying ? "Chưa ghi nhận được"
		: transcribed ? "Đã nhận bản chép lời" : "Micro chưa bật";
	const micDescription = speech.listening ? "Hãy nói rõ ràng bằng tiếng Việt"
		: transcribed && !retrying ? "Bạn có thể chỉnh sửa trực tiếp bên dưới"
			: "Bật micro để nói và xem ký hiệu tương ứng";
	const micButton = speech.listening ? "Dừng" : retrying ? "Thử lại" : transcribed ? "Nói lại" : "Bật micro";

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
		setFontSize((prev) => Math.max(16, Math.min(48, prev + delta)));
	}

	function translate(event: FormEvent) {
		event.preventDefault();
		const next = typed.trim();
		if (!next) {
			void handleLookupSequence(text);
			return;
		}
		changeText(next);
		setTyped("");
		void handleLookupSequence(next);
	}

	async function handleLookupSequence(source: string) {
		const check = validateSignSequenceInput(source);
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
			setLookedUp(source);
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

	function handleSaveHistory() {
		const check = validateSignSequenceInput(text);
		if (check.error) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		void conversation.save(text.trim());
	}

	const items = segments ? visibleSignSegments(segments) : null;
	const allPlaybackItems = items ? buildPlaybackItems(items) : [];

	return (
		<div className="comm-page" data-testid="speech-to-sign-page">
			<CommunicateHeader mode="micro" />
			<div className="comm-grid comm-grid-micro">
				<section
					className="comm-card"
					aria-label="Giọng nói và văn bản"
					data-testid="communicate-text-workspace"
				>
					<div className="comm-mic" data-testid="speech-mic-panel">
						<span className="comm-mic-icon" data-live={speech.listening}>
							<Mic size={22} aria-hidden="true" />
						</span>
						<div className="comm-mic-copy">
							<h2>{micTitle}</h2>
							<p role="status">{micDescription}</p>
						</div>
						{speech.supported && (
							<button
								type="button"
								className={`comm-btn ${speech.listening ? "comm-btn-stop" : "comm-btn-teal"}`}
								data-testid="speech-mic-toggle"
								onClick={toggleListening}
							>
								{speech.listening ? <Square size={14} fill="currentColor" aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
								{micButton}
							</button>
						)}
					</div>
					{micFailure && (
						<p className="comm-alert" role="alert" data-testid="speech-mic-error">
							{micFailure}
						</p>
					)}
					<p className="comm-note">
						<Shield size={16} aria-hidden="true" />
						<span>Âm thanh không được lưu hay gửi lên máy chủ SignVoice; bạn có thể đổi quyền bất cứ lúc nào.</span>
					</p>

					<form className="comm-translate" onSubmit={translate}>
						<label htmlFor="comm-translate-input">Hoặc nhập văn bản để dịch sang ký hiệu</label>
						<div>
							<input
								id="comm-translate-input"
								type="text"
								value={typed}
								autoComplete="off"
								placeholder="Ví dụ: Xin chào, tôi cần giúp đỡ..."
								data-testid="communicate-input"
								onChange={(event) => setTyped(event.currentTarget.value)}
							/>
							<button type="submit" className="comm-btn comm-btn-teal" disabled={loadingSequence || speech.listening} data-testid="communicate-submit">
								<Send size={16} aria-hidden="true" />
								{loadingSequence ? "Đang dịch…" : "Dịch"}
							</button>
						</div>
					</form>

					<div className="comm-transcript">
						<div className="comm-transcript-head">
							<label htmlFor="comm-text-input">Bản chép lời (có thể chỉnh sửa)</label>
							<div className="comm-tools">
								<button type="button" className="comm-icon-btn" aria-label="Giảm cỡ chữ" title="Giảm cỡ chữ" onClick={() => changeFontSize(-4)}>
									<Minus size={18} aria-hidden="true" />
								</button>
								<button type="button" className="comm-icon-btn" aria-label="Tăng cỡ chữ" title="Tăng cỡ chữ" onClick={() => changeFontSize(4)}>
									<Plus size={18} aria-hidden="true" />
								</button>
								<button type="button" className="comm-icon-btn" aria-label="Sao chép" title="Sao chép" disabled={!text.trim()} onClick={() => void handleCopyText()}>
									<Copy size={18} aria-hidden="true" />
								</button>
								<button
									ref={fullscreenButtonRef}
									type="button"
									className="comm-icon-btn"
									aria-label="Toàn màn hình"
									title="Toàn màn hình"
									disabled={!text.trim()}
									onClick={() => setFullscreen(true)}
								>
									<Maximize2 size={18} aria-hidden="true" />
								</button>
								<button
									type="button"
									className="comm-icon-btn"
									aria-label="Nhập lại"
									title="Nhập lại"
									disabled={speech.listening || (!text && !segments && !fieldError && !sequenceError)}
									onClick={() => {
										abortRef.current?.abort();
										requestVersion.current++;
										changeText("");
										setHeardSpeech(false);
										setSegments(null);
										setSequenceError(undefined);
										setLoadingSequence(false);
										textareaRef.current?.focus();
									}}
								>
									<RotateCcw size={18} aria-hidden="true" />
								</button>
							</div>
						</div>
						<textarea
							id="comm-text-input"
							ref={textareaRef}
							rows={3}
							className="comm-textarea"
							style={{ fontSize: `${fontSize}px` }}
							value={text}
							readOnly={speech.listening}
							placeholder="Lời nói hoặc văn bản của bạn hiện ở đây."
							aria-invalid={fieldError ? "true" : undefined}
							aria-describedby={
								fieldError ? "comm-text-error comm-text-count" : "comm-text-count"
							}
							data-testid="communicate-textarea"
							onChange={(event) => changeText(event.currentTarget.value)}
						/>
						<div className="comm-editor-meta">
							{fieldError ? (
								<p
									id="comm-text-error"
									className="comm-field-error"
									role="alert"
									data-testid="communicate-field-error"
								>
									{fieldError}
								</p>
							) : text.trim() && text !== lookedUp && !speech.listening && !loadingSequence ? (
								<p>Nhấn “Dịch” để xem ký hiệu của bản chép lời.</p>
							) : null}
							<span id="comm-text-count" className="comm-char-count">
								{text.length}/{maxSignSequenceTextLength} ký tự
							</span>
						</div>
					</div>

					<button
						type="button"
						className="comm-btn comm-btn-outline comm-btn-full"
						disabled={conversation.saving}
						data-testid="communicate-save-history"
						onClick={handleSaveHistory}
					>
						<BookmarkCheck size={17} aria-hidden="true" />
						{conversation.saving ? "Đang lưu…" : "Lưu hội thoại này"}
					</button>
					{conversation.savedId && (
						<div
							className="comm-saved-banner"
							role="status"
							data-testid="communicate-saved-banner"
						>
							<span>Đã lưu văn bản vào lịch sử hội thoại.</span>
							<AppLink href={`/app/hoi-thoai/${conversation.savedId}`}>
								Xem chi tiết hội thoại →
							</AppLink>
						</div>
					)}
				</section>

				<section className="comm-card" aria-labelledby="comm-result-heading">
					<div className="comm-card-head">
						<div>
							<h2 id="comm-result-heading">Kết quả ký hiệu minh họa</h2>
							<p>Hiển thị video và hình ảnh ký hiệu tương ứng với nội dung vừa nói/nhập.</p>
						</div>
						{items && items.length > 0 && (
							<span className="comm-badge" data-mode="micro">{items.length} ký hiệu</span>
						)}
					</div>

					{loadingSequence && (
						<div
							className="lib-progress"
							role="progressbar"
							aria-label="Đang tìm ký hiệu"
							data-testid="communicate-loading"
						/>
					)}

					{sequenceError && (
						<div className="comm-alert" data-testid="communicate-sequence-error">
							<p role="alert">{sequenceError}</p>
							<button type="button" className="comm-btn comm-btn-outline" onClick={() => void handleLookupSequence(text)}>
								Thử lại
							</button>
						</div>
					)}

					{items === null && !loadingSequence && !sequenceError && (
						<div className="comm-empty">
							<span><Hand size={24} aria-hidden="true" /></span>
							<p>Nói hoặc nhập văn bản rồi nhấn “Dịch” để xem ký hiệu.</p>
						</div>
					)}

					{items !== null && (
						<div className="comm-results" data-testid="communicate-sequence-results">
							{items.length === 0 ? (
								<p role="status">Không có từ để tra ký hiệu.</p>
							) : (
								<>
									<div className="comm-segment-list">
										{items.map((item, idx) => {
											const spelling = item.type === "fingerspelling";
											const found = item.type === "sign" || spelling;
											const pictures = found ? segmentPictures(item) : [];
											const attribution = segmentAttribution(item);
											const hasVideo =
												found &&
												(Boolean(item.videoPath) ||
													(spelling &&
														item.letters.some((letter) =>
															Boolean(letter.videoPath),
														)));

											return (
												<article
													key={item.id}
													className="comm-segment-card"
													data-testid="communicate-segment-card"
												>
													<div className="comm-segment-media">
														{pictures.length > 0 ? (
															<ReferenceImages
																urls={pictures}
																word={
																	spelling
																		? `Đánh vần ${item.text}`
																		: (item.word ?? item.text)
																}
															/>
														) : (
															<span className="comm-segment-hand"><Hand size={24} aria-hidden="true" /></span>
														)}
														{hasVideo && (
															<button
																type="button"
																className="comm-segment-play"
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
																<Play size={12} fill="currentColor" aria-hidden="true" />
																{spelling ? "Xem đánh vần" : "Video"}
																<span className="sr-only"> {item.text}</span>
															</button>
														)}
													</div>
													<div className="comm-segment-body">
														<div className="comm-segment-title">
															<h3>{item.text}</h3>
															{item.entryId && (
																<AppLink href={`/app/tu-dien/${item.entryId}`} className="comm-btn comm-btn-outline comm-btn-small">
																	Chi tiết<span className="sr-only"> {item.text}</span>
																</AppLink>
															)}
														</div>
														{!found && (
															<p className="comm-segment-msg">
																{segmentStatusMessage(item.type)}
															</p>
														)}
														{spelling && (
															<>
																<p className="comm-segment-msg">Đánh vần thay thế</p>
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
															</>
														)}
														{found && !spelling && pictures.length > 0 && item.imagePaths.length === 0 && (
															<p className="comm-segment-msg">
																Ảnh xem trước; xem video để theo dõi động tác.
															</p>
														)}
														{found && attribution && (
															<details className="comm-details">
																<summary>Nguồn và giấy phép</summary>
																<p>{attribution}</p>
															</details>
														)}
													</div>
												</article>
											);
										})}
									</div>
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
										Xem lần lượt
									</button>
									<p className="comm-segment-msg">
										Ký hiệu theo từ/cụm từ trong văn bản. Chưa phải bản dịch ngữ
										pháp ngôn ngữ ký hiệu.
									</p>
								</>
							)}
						</div>
					)}
				</section>
			</div>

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
