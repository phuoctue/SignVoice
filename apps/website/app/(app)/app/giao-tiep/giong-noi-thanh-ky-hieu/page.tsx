"use client";
import { appErrorMessage } from "../../../../../lib/i18n/errors";


import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";
import {
	BookmarkCheck,
	ChevronDown,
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
	Square,
} from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname } from "../../../../../lib/i18n/app-navigation";
import { Fragment, type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import {
	ImageLightbox,
	type LightboxImage,
	safeLightboxImageSrc,
} from "../../../../../components/ui-app/image-lightbox";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { speechToSignPath } from "../../../../../lib/app-routes";
import {
	readCommunicateDraft,
	writeCommunicateDraft,
} from "../../../../../lib/communicate-draft";
import { notify } from "../../../../../lib/notify";
import { getSpeechFailureMessages } from "../../../../../lib/speech-input";
import { CommunicateHeader } from "../communicate-header";
import {
	buildPlaybackItems,
	decodeSignSequence,
	maxSignSequenceTextLength,
	type PlaybackSequenceItem,
	type SignSegmentItem,
	segmentAttribution,
	segmentBadge,
	segmentPictures,
	segmentStatusMessage,
	validateSignSequenceInput,
	visibleSignSegments,
} from "../sign-sequence-data";
import { useSaveConversation } from "../use-save-conversation";
import {
	clearSpeechToSignState,
	readSpeechToSignState,
	type SpeechToSignSnapshot,
	writeSpeechToSignState,
} from "./speech-to-sign-state";
import { useSpeechRecognition } from "./use-speech-recognition";

const ModalDialog = dynamic(() =>
	import("../../tu-dien/library-controls").then((module) => module.ModalDialog),
);
const SequenceVideoDialog = dynamic(() =>
	import("../sequence-video-dialog").then(
		(module) => module.SequenceVideoDialog,
	),
);

function restoreScrollPosition(targetY: number) {
	if (targetY <= 0 || typeof window === "undefined") return;
	window.requestAnimationFrame(() => {
		window.requestAnimationFrame(() => {
			window.scrollTo({ top: targetY, behavior: "auto" });
		});
	});
}

/** Letters or extra pictures, then notes and credits. It opens as a full row below the cards, which keep their size. */
function SegmentMore({ id, item }: { id: string; item: SignSegmentItem }) {
  const c = useT("communication");
  const locale = useLocale();
	const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
	const spelling = item.type === "fingerspelling";
	const found = item.type === "sign" || spelling;
	const attribution = found ? segmentAttribution(item) : undefined;
	const figures = spelling
		? item.letters.map((letter) => ({
				id: letter.id,
				src: letter.posterPath ?? letter.imagePaths[0],
				alt: c("letter", { letter: letter.word.toUpperCase() }),
				caption: c("letter2", { text: letter.text, letter: letter.word.toUpperCase() }),
			}))
		: found && item.imagePaths.length > 1
			? item.imagePaths.map((src, index) => ({
					id: src,
					src,
					alt: c("image", { text: item.word ?? item.text, number: index + 1 }),
					caption: c("image2", { number: index + 1 }),
				}))
			: [];
	const lightboxImages: LightboxImage[] = [];
	const figureLightboxIndex = new Map<string, number>();
	for (const figure of figures) {
		const safeSrc = safeLightboxImageSrc(figure.src);
		if (!safeSrc) continue;
		figureLightboxIndex.set(figure.id, lightboxImages.length);
		lightboxImages.push({
			src: safeSrc,
			alt: figure.alt,
			caption: figure.caption,
		});
	}

	return (
		<section id={id} className="comm-segment-more" aria-label={c("about", { text: item.text })}>
			<h4><span lang="vi">{item.text}</span>{spelling && <span> {c("fingerspellingAlternative")}</span>}</h4>
			{!found && <p>{segmentStatusMessage(item.type, locale)}</p>}
			{figures.length > 0 && (
				<div className="comm-figures">
					{figures.map(({ id: key, src, alt, caption }) => {
						const zoomIdx = figureLightboxIndex.get(key);
						return (
							<figure key={key}>
								{src && zoomIdx !== undefined ? (
									<button
										type="button"
										className="comm-figure-btn"
										aria-label={c("enlarge", { text: alt })}
										data-testid="segment-figure-zoom"
										onClick={() => setLightboxIndex(zoomIdx)}
									>
										{/* biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express. */}
										<img src={src} alt={alt} width={160} height={90} loading="lazy" decoding="async" />
									</button>
								) : src ? (
									// biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express.
									<img src={src} alt={alt} width={160} height={90} loading="lazy" decoding="async" />
								) : null}
								<figcaption>{caption}</figcaption>
							</figure>
						);
					})}
				</div>
			)}
			{spelling && item.hasTone && (
				<p>{c("imagesShowBasicLettersToneMarksArePreservedIn")}</p>
			)}
			{found && !spelling && item.posterPath && item.imagePaths.length === 0 && (
				<p>{c("previewImageWatchTheVideoToSeeTheMovement")}</p>
			)}
			{attribution && (
				<p className="comm-credit" data-testid="segment-source">
					{attribution}
				</p>
			)}
			<ImageLightbox
				open={lightboxIndex !== null}
				images={lightboxImages}
				initialIndex={lightboxIndex ?? 0}
				title={item.text}
				onClose={() => setLightboxIndex(null)}
			/>
		</section>
	);
}

export default function SpeechToSignPage() {
  const c = useT("communication");
  const locale = useLocale();
	const { id, request } = useAppAccount();
	const pathname = usePathname() || speechToSignPath;
	const conversation = useSaveConversation("TEXT");
	const [initialSnapshot] = useState<SpeechToSignSnapshot | null>(() =>
		readSpeechToSignState(pathname, id),
	);
	const [text, setText] = useState(
		() => initialSnapshot?.text ?? readCommunicateDraft(id),
	);
	const [typed, setTyped] = useState(() => initialSnapshot?.typed ?? "");
	const [heardSpeech, setHeardSpeech] = useState(
		() => initialSnapshot?.heardSpeech ?? false,
	);
	const [fontSize, setFontSize] = useState(16);
	const [fieldError, setFieldError] = useState<string | undefined>();
	const [segments, setSegments] = useState<SignSegmentItem[] | null>(
		() => initialSnapshot?.segments ?? null,
	);
	const [openMore, setOpenMore] = useState<string | null>(
		() => initialSnapshot?.openMore ?? null,
	);
	const [lookedUp, setLookedUp] = useState(
		() => initialSnapshot?.lookedUp ?? "",
	);
	const [loadingSequence, setLoadingSequence] = useState(false);
	const [sequenceError, setSequenceError] = useState<string | undefined>();
	const [fullscreen, setFullscreen] = useState(false);
	const [dialogState, setDialogState] = useState<{
		open: boolean;
		items: PlaybackSequenceItem[];
		initialIndex: number;
		playSequence: boolean;
	}>({ open: false, items: [], initialIndex: 0, playSequence: false });

	const skipPersistRef = useRef(false);
	const scrollYRef = useRef(initialSnapshot?.scrollY ?? 0);
	const latestRef = useRef({
		pathname,
		accountId: id,
		typed,
		text,
		lookedUp,
		segments,
		openMore,
		heardSpeech,
	});
	latestRef.current = {
		pathname,
		accountId: id,
		typed,
		text,
		lookedUp,
		segments,
		openMore,
		heardSpeech,
	};

	function changeText(next: string) {
		skipPersistRef.current = false;
		setText(next);
		writeCommunicateDraft(id, next);
		setFieldError(undefined);
		conversation.forget();
	}

	const speech = useSpeechRecognition((heard) => {
		skipPersistRef.current = false;
		setHeardSpeech(true);
		changeText(heard);
	});
	const micFailure = !speech.listening && speech.failure
		? getSpeechFailureMessages(locale)[speech.failure]
		: speech.supported === false
			? c("thisBrowserDoesNotSupportSpeechRecognitionUseChrome")
			: undefined;
	const retrying = speech.failure !== undefined && !speech.listening;
	const transcribed = heardSpeech && !speech.listening && Boolean(text);
	const micTitle = speech.listening ? c("listening") : retrying ? c("noSpeechCapturedYet")
		: transcribed ? c("transcriptReceived") : c("microphoneIsOff");
	const micDescription = speech.listening ? c("speakClearlyInVietnamese")
		: transcribed || retrying ? undefined
			: c("turnOnTheMicrophoneToSpeakAndSeeMatching");
	const micButton = speech.listening ? c("stop") : retrying ? c("tryAgain") : transcribed ? c("speakAgain") : c("turnOnMicrophone");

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

	const handleLookupSequence = useCallback(
		async (
			source: string,
			restore?: { preserveOpenMore?: string | null; restoreScrollY?: number },
		) => {
			const check = validateSignSequenceInput(source, locale);
			if (check.error || !check.text) {
				setFieldError(check.error);
				textareaRef.current?.focus();
				return;
			}
			skipPersistRef.current = false;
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
				const preserved =
					restore?.preserveOpenMore &&
					data.segments.some((seg) => seg.id === restore.preserveOpenMore)
						? restore.preserveOpenMore
						: null;
				setOpenMore(preserved);
				setLookedUp(source);
				if (restore?.restoreScrollY) {
					restoreScrollPosition(restore.restoreScrollY);
				}
			} catch (error) {
				if (controller.signal.aborted || version !== requestVersion.current)
					return;
				setSequenceError(appErrorMessage(error, locale));
			} finally {
				if (!controller.signal.aborted && version === requestVersion.current) {
					setLoadingSequence(false);
				}
			}
		},
		[request, locale],
	);

	// Persist current form + translation snapshot whenever relevant state updates.
	useEffect(() => {
		if (skipPersistRef.current) return;
		writeSpeechToSignState(pathname, id, {
			typed,
			text,
			lookedUp,
			segments,
			openMore,
			scrollY: scrollYRef.current,
			heardSpeech,
		});
	}, [pathname, id, typed, text, lookedUp, segments, openMore, heardSpeech]);

	// Restore cached scroll position or re-fetch translation if segments were omitted on save.
	useEffect(() => {
		if (!initialSnapshot) return;
		if (initialSnapshot.text) {
			writeCommunicateDraft(id, initialSnapshot.text);
		}
		if (!initialSnapshot.segments && initialSnapshot.lookedUp.trim()) {
			void handleLookupSequence(initialSnapshot.lookedUp, {
				preserveOpenMore: initialSnapshot.openMore,
				restoreScrollY: initialSnapshot.scrollY,
			});
			return;
		}
		if (initialSnapshot.scrollY > 0) {
			restoreScrollPosition(initialSnapshot.scrollY);
		}
	}, [handleLookupSequence, id, initialSnapshot]);

	// Keep scroll position synced and handle bfcache/popstate restores.
	useEffect(() => {
		let scrollTimer: number | null = null;
		const persistNow = () => {
			if (skipPersistRef.current) return;
			const cur = latestRef.current;
			writeSpeechToSignState(cur.pathname, cur.accountId, {
				typed: cur.typed,
				text: cur.text,
				lookedUp: cur.lookedUp,
				segments: cur.segments,
				openMore: cur.openMore,
				scrollY: scrollYRef.current,
				heardSpeech: cur.heardSpeech,
			});
		};

		const onScroll = () => {
			if (window.location.pathname !== latestRef.current.pathname) return;
			scrollYRef.current = window.scrollY;
			if (skipPersistRef.current) return;
			if (scrollTimer !== null) window.clearTimeout(scrollTimer);
			scrollTimer = window.setTimeout(persistNow, 120);
		};

		const onRestore = () => {
			const cur = latestRef.current;
			if (window.location.pathname !== cur.pathname) return;
			const saved = readSpeechToSignState(cur.pathname, cur.accountId);
			if (!saved) return;
			const isEmpty = !cur.text && !cur.typed && !cur.segments;
			if (isEmpty) {
				skipPersistRef.current = false;
				setTyped(saved.typed);
				setText(saved.text);
				setHeardSpeech(saved.heardSpeech);
				setLookedUp(saved.lookedUp);
				setOpenMore(saved.openMore);
				scrollYRef.current = saved.scrollY;
				if (saved.segments) {
					setSegments(saved.segments);
					if (saved.scrollY > 0) restoreScrollPosition(saved.scrollY);
				} else if (saved.lookedUp.trim()) {
					void handleLookupSequence(saved.lookedUp, {
						preserveOpenMore: saved.openMore,
						restoreScrollY: saved.scrollY,
					});
				}
			} else if (saved.scrollY > 0 && window.scrollY === 0) {
				restoreScrollPosition(saved.scrollY);
			}
		};

		window.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("pagehide", persistNow);
		window.addEventListener("pageshow", onRestore);
		window.addEventListener("popstate", onRestore);
		return () => {
			if (scrollTimer !== null) window.clearTimeout(scrollTimer);
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("pagehide", persistNow);
			window.removeEventListener("pageshow", onRestore);
			window.removeEventListener("popstate", onRestore);
			persistNow();
		};
	}, [handleLookupSequence]);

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

	async function handleCopyText() {
		const check = validateSignSequenceInput(text, locale);
		if (check.error) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		try {
			await navigator.clipboard.writeText(text.trim());
			notify.success(c("textCopied"));
		} catch {
			notify.error(c("unableToCopyText"));
		}
	}

	async function handleSaveHistory() {
		const check = validateSignSequenceInput(text, locale);
		if (check.error) {
			setFieldError(check.error);
			textareaRef.current?.focus();
			return;
		}
		const saved = await conversation.save(text.trim());
		if (saved) {
			skipPersistRef.current = true;
			clearSpeechToSignState(pathname);
			writeCommunicateDraft(id, "");
		}
	}

	const items = segments ? visibleSignSegments(segments) : null;
	const allPlaybackItems = items ? buildPlaybackItems(items, locale) : [];

	return (
		<div className="comm-page" data-testid="speech-to-sign-page">
			<CommunicateHeader mode="micro" />
			{(speech.supported !== false || micFailure) && (
				<section className="comm-mic-dock" aria-label={c("speechRecognition")}>
					{speech.supported !== false && (
						<div className="comm-mic" data-testid="speech-mic-panel">
							<span className="comm-mic-icon" data-live={speech.listening}>
								<Mic size={22} aria-hidden="true" />
							</span>
							<div className="comm-mic-copy">
								<h2>{micTitle}</h2>
								{micDescription && (
									<p
										className={speech.listening ? undefined : "comm-desktop-only"}
										role="status"
									>
										{micDescription}
									</p>
								)}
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
					)}
					{micFailure && (
						<p className="comm-alert" role="alert" data-testid="speech-mic-error">
							{micFailure}
						</p>
					)}
				</section>
			)}
			<div className="comm-grid comm-grid-micro">
				<section
					className="comm-card"
					aria-label={c("speechSign")}
					data-testid="communicate-text-workspace"
				>
					<form className="comm-translate" onSubmit={translate}>
						<label htmlFor="comm-translate-input">{c("enterVietnameseTextToSeeSigns")}</label>
						<div>
							<input
								id="comm-translate-input"
								type="text"
								value={typed}
								autoComplete="off"
								placeholder={c("forExampleXinChOCMN")}
								data-testid="communicate-input"
								onChange={(event) => {
									skipPersistRef.current = false;
									setTyped(event.currentTarget.value);
								}}
							/>
							<button type="submit" className="comm-btn comm-btn-teal" disabled={loadingSequence || speech.listening} data-testid="communicate-submit">
								<Send size={16} aria-hidden="true" />
								{loadingSequence ? c("translating") : c("translate")}
							</button>
						</div>
					</form>

					<div className="comm-transcript">
						<div className="comm-transcript-head">
							<label htmlFor="comm-text-input">{c("transcript")}<span className="comm-desktop-only"> {c("editable")}</span></label>
							<div className="comm-tools">
								<button type="button" className="comm-icon-btn" aria-label={c("decreaseTextSize")} title={c("decreaseTextSize")} onClick={() => changeFontSize(-4)}>
									<Minus size={18} aria-hidden="true" />
								</button>
								<button type="button" className="comm-icon-btn" aria-label={c("increaseTextSize")} title={c("increaseTextSize")} onClick={() => changeFontSize(4)}>
									<Plus size={18} aria-hidden="true" />
								</button>
								<button type="button" className="comm-icon-btn" aria-label={c("copy")} title={c("copy")} disabled={!text.trim()} onClick={() => void handleCopyText()}>
									<Copy size={18} aria-hidden="true" />
								</button>
								<button
									ref={fullscreenButtonRef}
									type="button"
									className="comm-icon-btn"
									aria-label={c("fullScreen")}
									title={c("fullScreen")}
									disabled={!text.trim()}
									onClick={() => setFullscreen(true)}
								>
									<Maximize2 size={18} aria-hidden="true" />
								</button>
								<button
									type="button"
									className="comm-icon-btn"
									aria-label={c("clearInput")}
									title={c("clearInput")}
									disabled={speech.listening || (!text && !typed && !segments && !fieldError && !sequenceError)}
									onClick={() => {
										abortRef.current?.abort();
										requestVersion.current++;
										skipPersistRef.current = true;
										scrollYRef.current = 0;
										setText("");
										setTyped("");
										setHeardSpeech(false);
										setSegments(null);
										setOpenMore(null);
										setLookedUp("");
										setFieldError(undefined);
										setSequenceError(undefined);
										setLoadingSequence(false);
										conversation.forget();
										clearSpeechToSignState(pathname);
										writeCommunicateDraft(id, "");
										textareaRef.current?.focus();
									}}
								>
									<RotateCcw size={18} aria-hidden="true" />
								</button>
							</div>
						</div>
						<textarea
							id="comm-text-input"
                  lang="vi"
							ref={textareaRef}
							rows={3}
							className="comm-textarea"
							style={{ fontSize: `${fontSize}px` }}
							value={text}
							readOnly={speech.listening}
							placeholder={c("yourSpeechOrTextAppearsHere")}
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
								<p>{c("pressTranslateToSeeSignsForTheTranscript")}</p>
							) : null}
							<span id="comm-text-count" className="comm-char-count">
								{text.length}/{maxSignSequenceTextLength} {c("characters")}</span>
						</div>
					</div>

					<button
						type="button"
						className="comm-btn comm-btn-outline comm-btn-full"
						disabled={conversation.saving}
						data-testid="communicate-save-history"
						onClick={() => void handleSaveHistory()}
					>
						<BookmarkCheck size={17} aria-hidden="true" />
						{conversation.saving ? c("saving") : c("saveThisConversation")}
					</button>
					{conversation.savedId && (
						<div
							className="comm-saved-banner"
							role="status"
							data-testid="communicate-saved-banner"
						>
							<span>{c("textSavedToConversationHistory")}</span>
							<AppLink href={`/app/hoi-thoai/${conversation.savedId}`}>{c("viewConversationDetails")}</AppLink>
						</div>
					)}
				</section>

				<section className="comm-card" aria-labelledby="comm-result-heading">
					<div className="comm-card-head">
						<div>
							<h2 id="comm-result-heading">{c("illustrativeSignResults")}</h2>
							<p className="comm-desktop-only">{c("videosAndImagesOfSignsMatchingWhatYouSaid")}</p>
						</div>
						{items && items.length > 0 && (
							<span className="comm-badge" data-mode="micro">{items.length} {c("signs")}</span>
						)}
					</div>

					{loadingSequence && (
						<div
							className="lib-progress"
							role="progressbar"
							aria-label={c("findingSigns")}
							data-testid="communicate-loading"
						/>
					)}

					{sequenceError && (
						<div className="comm-alert" data-testid="communicate-sequence-error">
							<p role="alert">{sequenceError}</p>
							<button type="button" className="comm-btn comm-btn-outline" onClick={() => void handleLookupSequence(text)}>{c("tryAgain")}</button>
						</div>
					)}

					{items === null && !loadingSequence && !sequenceError && (
						<div className="comm-empty">
							<span><Hand size={24} aria-hidden="true" /></span>
							<p>{c("speakOrTypeVietnameseTextThenPressTranslateTo")}</p>
						</div>
					)}

					{items !== null && (
						<div className="comm-results" data-testid="communicate-sequence-results">
							{items.length === 0 ? (
								<p role="status">{c("thereAreNoWordsToLookUp")}</p>
							) : (
								<>
									<button
										type="button"
										className="comm-btn comm-btn-teal comm-btn-full"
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
										<ListVideo size={18} aria-hidden="true" />{c("playInOrder")}</button>
									<div className="comm-segment-list">
										{items.map((item, idx) => {
											const spelling = item.type === "fingerspelling";
											const found = item.type === "sign" || spelling;
											const [picture] = found ? segmentPictures(item) : [];
											const badge = segmentBadge(item.type, locale);
											const moreId = `comm-more-${idx}`;
											const open = openMore === item.id;
											const hasMore =
												!found ||
												spelling ||
												item.imagePaths.length > 1 ||
												(item.imagePaths.length === 0 && Boolean(item.posterPath)) ||
												Boolean(segmentAttribution(item));
											const hasVideo =
												found &&
												(Boolean(item.videoPath) ||
													(spelling &&
														item.letters.some((letter) =>
															Boolean(letter.videoPath),
														)));

											return (
												<Fragment key={item.id}>
													<article
														className="comm-segment-card"
														data-open={open}
														data-testid="communicate-segment-card"
													>
														<div className="comm-segment-media">
															{picture ? (
																// biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express.
																<img
																	src={picture}
																	alt={c("image1", { text: spelling ? c("spell", { text: item.text }) : (item.word ?? item.text) })}
																	width={480}
																	height={270}
																	loading="lazy"
																	decoding="async"
																/>
															) : (
																<span className="comm-segment-hand"><Hand size={24} aria-hidden="true" /></span>
															)}
															{badge && <span className="comm-segment-badge">{badge}</span>}
															{hasVideo && (
																<button
																	type="button"
																	className="comm-segment-play"
																	aria-label={`${spelling ? c("viewFingerspelling") : "Xem video"} ${item.text}`}
																	title={spelling ? c("viewFingerspelling") : "Xem video"}
																	onClick={() => {
																		if (spelling) {
																			setDialogState({
																				open: true,
																				items: buildPlaybackItems([item], locale),
																				initialIndex: 0,
																				playSequence: true,
																			});
																		} else {
																			const targetIdx = buildPlaybackItems(
																				items.slice(0, idx), locale,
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
																	<span><Play size={16} fill="currentColor" aria-hidden="true" /></span>
																</button>
															)}
														</div>
														<h3>{item.text}</h3>
														<div className="comm-segment-actions">
															{hasMore && (
																<button
																	type="button"
																	className="comm-btn comm-btn-outline comm-btn-small comm-segment-toggle"
																	aria-expanded={open}
																	aria-controls={open ? moreId : undefined}
																	onClick={() => {
																		skipPersistRef.current = false;
																		setOpenMore(open ? null : item.id);
																	}}
																>
																	<span>{c("details")}</span>
																	<span className="sr-only"> {item.text}</span>
																	<ChevronDown size={18} aria-hidden="true" />
																</button>
															)}
														</div>
													</article>
													{open && <SegmentMore id={moreId} item={item} />}
												</Fragment>
											);
										})}
									</div>
									<p className="comm-segment-msg">{c("signsFollowWordsOrPhrasesInTheTextThis")}</p>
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
					ariaLabel={c("fullScreenText")}
					testId="communicate-fullscreen"
					panelClassName="comm-fullscreen"
					returnFocusRef={fullscreenButtonRef}
				>
					<div className="comm-fullscreen-bar">
						<button
							type="button"
							className="comm-icon-btn"
							aria-label={c("closeFullScreen")}
							onClick={() => setFullscreen(false)}
						>
							<MaterialIcon name="close" className="size-5" />
						</button>
						<span>{c("fullScreen")}</span>
						<div className="comm-font-tools">
							<button
								type="button"
								className="comm-icon-btn"
								aria-label={c("decreaseTextSize")}
								onClick={() => changeFontSize(-6)}
							>
								<Minus size={18} aria-hidden="true" />
							</button>
							<button
								type="button"
								className="comm-icon-btn"
								aria-label={c("increaseTextSize")}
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
						>{c("back")}</button>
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
