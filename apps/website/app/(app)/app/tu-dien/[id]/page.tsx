"use client";

import {
	ArrowLeft,
	BookmarkPlus,
	CheckCircle2,
	Heart,
	Info,
	NotebookPen,
	Play,
	X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { ContentReportButton } from "../../../../../components/content-report-button";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { LearningStudyMessages } from "../../../../../components/learning-study-messages";
import {
	EnglishMeaningSection,
	VslDisclaimer,
} from "../../../../../components/ui/dictionary-meaning";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { guestConvertPath, saveToCollectionHref } from "../../../../../lib/app-routes";
import {
	defaultDictionaryBackPath,
	hasSameOriginHistory,
	safeFromPath,
} from "../../../../../lib/back-target";
import { isAiDraftContent } from "../../../../../lib/content-review-api";
import { backTargetKey } from "../../../../../lib/dictionary-meaning";
import { dictionaryId, splitEntryNotes } from "../../../../../lib/dictionary-query";
import { saveWordProgress } from "../../../../../lib/homework";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { shortSourceLabel } from "../../../../../lib/sign-source";
import { rememberCollectionOrigin } from "../bo-suu-tap/collection-return";
import {
	decodeFavoriteBatch,
	decodeLibraryDetail,
	decodeSignNote,
	favoritesPageSize,
	isObjectId,
	type LibraryEntry,
	maxFavoritesPages,
} from "../library";
import { ModalDialog } from "../library-controls";
import "./detail-media.css";

const TopicStudy = dynamic(() => import("../topic-study"), { ssr: false });

function DictionaryDetailContent() {
	const locale = useLocale();
	const t = useT("dictionary");
	const params = useParams<{ id?: string }>();
	const searchParams = useSearchParams();
	const entryId = dictionaryId(params?.id);
	const entryIdRef = useRef(entryId);
	entryIdRef.current = entryId;
	const { isGuest, request } = useAppAccount();
	const router = useRouter();

	const fromTarget = safeFromPath(searchParams.get("from"));
	const backLabel = t(backTargetKey(fromTarget));
	const rawAssignmentId = searchParams.get("assignmentId");
	const assignmentId = rawAssignmentId && isObjectId(rawAssignmentId) ? rawAssignmentId.toLowerCase() : undefined;

	const [entry, setEntry] = useState<LibraryEntry | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [favorite, setFavorite] = useState(false);
	const [savingFavorite, setSavingFavorite] = useState(false);
	const [savingAssignmentProgress, setSavingAssignmentProgress] = useState(false);
	const [assignmentMarkedDone, setAssignmentMarkedDone] = useState(false);
	const [imageIndex, setImageIndex] = useState(0);
	const swipeStart = useRef<number | null>(null);

	const [videoOpen, setVideoOpen] = useState(false);
	const [videoError, setVideoError] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);
	const videoTriggerRef = useRef<HTMLButtonElement>(null);
	const restoreVideoFocusRef = useRef(false);

	const [noteOpen, setNoteOpen] = useState(false);
	const [noteText, setNoteText] = useState("");
	const [noteLoading, setNoteLoading] = useState(false);
	const [noteReady, setNoteReady] = useState(false);
	const [noteSaving, setNoteSaving] = useState(false);
	const [noteLoadError, setNoteLoadError] = useState<string | null>(null);
	const [noteSaveError, setNoteSaveError] = useState<string | null>(null);
	const noteTriggerRef = useRef<HTMLButtonElement>(null);
	const noteTextareaRef = useRef<HTMLTextAreaElement>(null);

	const loadControllerRef = useRef<AbortController | null>(null);
	const favoritesSeqRef = useRef(0);
	const favoritesControllerRef = useRef<AbortController | null>(null);
	const noteSeqRef = useRef(0);
	const noteAbortRef = useRef<AbortController | null>(null);

	const load = useCallback(async () => {
		loadControllerRef.current?.abort();
		favoritesControllerRef.current?.abort();
		favoritesSeqRef.current++;

		setFavorite(false);
		setEntry(null);
		setImageIndex(0);

		if (!entryId) {
			setLoading(false);
			setError(t("noEntrySelected"));
			return;
		}

		const controller = new AbortController();
		loadControllerRef.current = controller;
		setLoading(true);
		setError(null);

		try {
			const response = await fetch(`/api/v1/dictionary/${entryId}`, {
				method: "GET",
				headers: { accept: "application/json" },
				credentials: "omit",
				cache: "no-store",
				redirect: "error",
				signal: controller.signal,
			});
			if (!response.ok) {
				throw new Error(t("appLoadFailed"));
			}
			const loaded = decodeLibraryDetail(
				await response.json().catch(() => null),
				t("fallbackCategory"),
			);
			if (!loaded) {
				throw new Error(t("appLoadFailed"));
			}
			if (controller.signal.aborted) return;
			setEntry(loaded);
			setLoading(false);
			if (isGuest) return;

			const favController = new AbortController();
			favoritesControllerRef.current = favController;
			const favSeq = ++favoritesSeqRef.current;
			const abortFav = () => favController.abort();
			controller.signal.addEventListener("abort", abortFav, { once: true });

			try {
				for (let page = 0; page < maxFavoritesPages; page++) {
					const batch = await request(
						`/api/v1/favorites?limit=${favoritesPageSize}&skip=${page * favoritesPageSize}`,
						decodeFavoriteBatch,
						{ signal: favController.signal },
					);
					if (favController.signal.aborted || favSeq !== favoritesSeqRef.current) return;
					if (batch.ids.has(loaded.id)) {
						setFavorite(true);
						break;
					}
					if (batch.count < favoritesPageSize) break;
				}
			} catch {
				// Initial favorite check stays silent.
			} finally {
				controller.signal.removeEventListener("abort", abortFav);
			}
		} catch {
			if (controller.signal.aborted) return;
			setError(t("appLoadFailed"));
			setLoading(false);
		}
	}, [entryId, isGuest, request, t]);

	useEffect(() => {
		noteSeqRef.current++;
		noteAbortRef.current?.abort();
		noteAbortRef.current = null;
		restoreVideoFocusRef.current = false;
		setVideoOpen(false);
		setVideoError(false);
		setNoteOpen(false);
		setNoteText("");
		setNoteLoading(false);
		setNoteReady(false);
		setNoteSaving(false);
		setNoteLoadError(null);
		setNoteSaveError(null);
		void load();
		return () => {
			loadControllerRef.current?.abort();
			favoritesControllerRef.current?.abort();
			noteAbortRef.current?.abort();
		};
	}, [load]);

	useEffect(() => {
		if (!videoOpen) {
			if (restoreVideoFocusRef.current) {
				restoreVideoFocusRef.current = false;
				videoTriggerRef.current?.focus();
			}
			return;
		}
		const video = videoRef.current;
		if (!video) return;
		const playPromise = video.play();
		if (playPromise && typeof playPromise.catch === "function") {
			playPromise.catch(() => {
				// Autoplay may be blocked by browser policy; native controls stay available.
			});
		}
	}, [videoOpen]);

	useEffect(() => {
		if (noteOpen && noteReady) {
			noteTextareaRef.current?.focus();
		}
	}, [noteOpen, noteReady]);

	const pictures = entry
		? entry.imagePaths.length
			? entry.imagePaths
			: entry.posterPath
				? [entry.posterPath]
				: []
		: [];
	const showingVideo = Boolean(videoOpen && entry?.videoPath);

	useEffect(() => {
		if (showingVideo || noteOpen || pictures.length <= 1) return;
		function onKeyDown(event: KeyboardEvent) {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const target = event.target as HTMLElement | null;
			if (
				target &&
				(target.isContentEditable ||
					target.closest("input, textarea, select, [role='dialog']"))
			) {
				return;
			}
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				setImageIndex((prev) => Math.max(0, prev - 1));
			} else if (event.key === "ArrowRight") {
				event.preventDefault();
				setImageIndex((prev) => Math.min(pictures.length - 1, prev + 1));
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [noteOpen, pictures.length, showingVideo]);

	function handleBack() {
		if (fromTarget) {
			router.push(fromTarget);
			return;
		}
		if (hasSameOriginHistory()) {
			router.back();
			return;
		}
		router.push(defaultDictionaryBackPath);
	}

	function openInlineVideo() {
		if (!entry?.videoPath) return;
		setVideoError(false);
		setVideoOpen(true);
	}

	function closeInlineVideo() {
		restoreVideoFocusRef.current = true;
		setVideoOpen(false);
		setVideoError(false);
	}

	async function toggleFavorite() {
		if (!entry || savingFavorite) return;
		if (isGuest) {
			router.push(guestConvertPath);
			return;
		}
		favoritesSeqRef.current++;
		favoritesControllerRef.current?.abort();
		const targetId = entry.id;
		const next = !favorite;
		setSavingFavorite(true);
		try {
			if (next) {
				await request("/api/v1/favorites", (v) => v, {
					method: "POST",
					body: { entryId: targetId },
				});
			} else {
				await request(`/api/v1/favorites/${targetId}`, (v) => v, {
					method: "DELETE",
				});
			}
			if (entryIdRef.current === targetId) {
				setFavorite(next);
			}
		} catch {
			notify.error(t("favoriteSaveFailed"));
		} finally {
			setSavingFavorite(false);
		}
	}

	const loadNote = useCallback(async () => {
		if (!entry) return;
		noteAbortRef.current?.abort();
		const controller = new AbortController();
		noteAbortRef.current = controller;
		const seq = ++noteSeqRef.current;
		setNoteLoading(true);
		setNoteReady(false);
		setNoteLoadError(null);
		try {
			const text = await request(
				`/api/v1/sign-notes/${entry.id}`,
				decodeSignNote,
				{ signal: controller.signal },
			);
			if (controller.signal.aborted || seq !== noteSeqRef.current) return;
			setNoteText(text);
			setNoteReady(true);
			setNoteLoading(false);
		} catch {
			if (controller.signal.aborted || seq !== noteSeqRef.current) return;
			setNoteLoadError(t("noteLoadFailed"));
			setNoteLoading(false);
		}
	}, [entry, request, t]);

	function openNoteDialog() {
		setNoteOpen(true);
		setNoteText("");
		setNoteSaveError(null);
		setNoteReady(false);
		setNoteLoading(true);
		void loadNote();
	}

	function resetAndCloseNoteDialog() {
		noteSeqRef.current++;
		noteAbortRef.current?.abort();
		noteAbortRef.current = null;
		setNoteOpen(false);
		setNoteLoading(false);
		setNoteReady(false);
		setNoteLoadError(null);
		setNoteSaveError(null);
		setNoteText("");
	}

	function closeNoteDialog() {
		if (noteSaving) return;
		resetAndCloseNoteDialog();
	}

	async function saveNote() {
		if (!entry || noteSaving || noteLoading || !noteReady || noteLoadError) return;
		setNoteSaving(true);
		setNoteSaveError(null);
		try {
			await request(`/api/v1/sign-notes/${entry.id}`, (v) => v, {
				method: "PUT",
				body: { text: noteText.trim() },
			});
			setNoteSaving(false);
			resetAndCloseNoteDialog();
			notify.success(t("noteSaved"));
		} catch {
			setNoteSaveError(t("noteSaveFailed"));
			setNoteSaving(false);
		}
	}

	if (loading) {
		return (
			<div className="app-library" data-testid="library-detail-loading">
				<div className="lib-progress" role="progressbar" aria-label={t("loadingDetail")} />
				<p className="mt-4 text-sm text-muted-foreground" role="status">
					{t("loadingDetail")}
				</p>
			</div>
		);
	}

	if (error || !entry) {
		return (
			<div className="app-library" data-testid="library-detail-error">
				<div className="lib-empty">
					<MaterialIcon name="search" className="size-[58px]" />
					<h1>{t("notFoundHeading")}</h1>
					<p>{error ?? t("appEntryUnavailable")}</p>
					<div className="mt-6 flex flex-wrap justify-center gap-3">
						<button
							type="button"
							className="lib-text-btn"
							onClick={() => void load()}
						>
							{t("retry")}
						</button>
						<AppLink
							href={fromTarget ?? defaultDictionaryBackPath}
							className="lib-text-btn"
						>
							{t("backTo", { target: backLabel })}
						</AppLink>
					</div>
				</div>
			</div>
		);
	}

	if (assignmentId && !isGuest && entry.categoryId) {
		return (
			<LearningStudyMessages>
				<TopicStudy
					key={`hw:${assignmentId}:${entry.categoryId}:${entry.id}`}
					id={entry.categoryId}
					initialWordId={entry.id}
					assignmentId={assignmentId}
				/>
			</LearningStudyMessages>
		);
	}

	async function markAssignmentRemembered() {
		if (!entry || !assignmentId || savingAssignmentProgress) return;
		setSavingAssignmentProgress(true);
		try {
			await saveWordProgress(request, entry.id, "REMEMBERED", { assignmentId });
			setAssignmentMarkedDone(true);
			notify.success(t("assignmentProgressSaved"));
		} catch {
			notify.error(t("assignmentProgressFailed"));
		} finally {
			setSavingAssignmentProgress(false);
		}
	}

	const currentPicture = pictures[imageIndex];
	const { guidance } = splitEntryNotes(entry.notes);
	const sourceLabel = shortSourceLabel(entry.notes, locale);
	const meaningLabels = {
		label: t("englishMeaningLabel"),
		machineTranslated: t("machineTranslated"),
		unavailable: t("englishMeaningUnavailable"),
	};

	return (
		<div className="app-library lib-detail" data-testid="library-detail">
			<AppHeaderContent title={entry.word} />

			<div className="lib-detail-topbar">
				<button
					type="button"
					className="lib-back-btn"
					data-testid="detail-back"
					onClick={handleBack}
				>
					<ArrowLeft size={17} aria-hidden="true" />
					<span>{t("backTo", { target: backLabel })}</span>
				</button>

				<div className="lib-detail-actions">
					{assignmentId && !isGuest && (
						<button
							type="button"
							className="lib-action-btn"
							data-testid="detail-assignment-remember"
							data-active={assignmentMarkedDone}
							disabled={savingAssignmentProgress || assignmentMarkedDone}
							onClick={() => void markAssignmentRemembered()}
						>
							<CheckCircle2 size={17} aria-hidden="true" />
							<span>{t("assignmentMarkRemembered")}</span>
						</button>
					)}
					<ContentReportButton key={entry.id} entryId={entry.id} />
					<button
						type="button"
						className="lib-action-btn"
						data-testid="detail-favorite"
						data-active={favorite}
						aria-pressed={favorite}
						disabled={savingFavorite}
						onClick={() => void toggleFavorite()}
					>
						<Heart
							size={17}
							aria-hidden="true"
							fill={favorite ? "currentColor" : "none"}
						/>
						<span>{favorite ? t("unfavorite") : t("favorite")}</span>
					</button>
					<AppLink
						href={saveToCollectionHref(entry.id)}
						onClick={() => rememberCollectionOrigin(entry.id)}
						className="lib-action-btn"
						data-testid="detail-collection-link"
					>
						<BookmarkPlus size={17} aria-hidden="true" />
						<span>{t("addToCollection")}</span>
					</AppLink>
					<button
						ref={noteTriggerRef}
						type="button"
						className="lib-action-btn"
						data-testid="detail-note-button"
						onClick={openNoteDialog}
					>
						<NotebookPen size={17} aria-hidden="true" />
						<span>{t("personalNote")}</span>
					</button>
				</div>
			</div>

			<div className="lib-detail-head">
				<span className="lib-badge" lang="vi">{entry.categoryName}</span>
				{locale === "en" && (
					<span className="lib-detail-term-eyebrow">{t("vietnameseTermLabel")}</span>
				)}
				<p className="lib-detail-word" lang="vi">{entry.word}</p>
			</div>

			<VslDisclaimer locale={locale} variant="app" />

			<div className="lib-detail-grid">
				<section className="lib-detail-card lib-media-card" aria-label={t("mediaSectionLabel")}>
					{showingVideo && entry.videoPath ? (
						<div className="lib-gallery-box lib-media-video-wrap" data-testid="detail-inline-video-wrap">
							{/* biome-ignore lint/a11y/useMediaCaption: The approved DTO has no caption track; movement guidance is displayed beside the video. */}
							<video
								ref={videoRef}
								className="lib-inline-video"
								data-testid="detail-inline-video"
								src={entry.videoPath}
								poster={entry.posterPath}
								aria-label={t("signVideoAria", { word: entry.word })}
								controls
								autoPlay
								playsInline
								onError={() => setVideoError(true)}
								onPlay={() => setVideoError(false)}
							/>
						</div>
					) : (
						<div
							className="lib-gallery-box"
							data-testid="detail-gallery"
							onTouchStart={(event) => {
								swipeStart.current = event.touches[0]?.clientX ?? null;
							}}
							onTouchEnd={(event) => {
								const start = swipeStart.current;
								swipeStart.current = null;
								const end = event.changedTouches[0]?.clientX;
								if (start === null || end === undefined || Math.abs(end - start) < 40) return;
								setImageIndex((current) =>
									Math.max(0, Math.min(pictures.length - 1, current + (end < start ? 1 : -1))),
								);
							}}
						>
							{currentPicture ? (
								// biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
								<img
									src={currentPicture}
									alt={t("photoAlt", { word: entry.word, index: imageIndex + 1 })}
									data-testid="detail-gallery-image"
								/>
							) : (
								<MaterialIcon name="sign_language" className="size-[72px]" />
							)}
						</div>
					)}

					{videoError && showingVideo && (
						<p className="lib-video-error" role="alert">
							{t("videoPlaybackError")}
						</p>
					)}

					{!showingVideo && pictures.length > 1 && (
						<>
							<div className="lib-gallery-nav">
								<button
									type="button"
									className="lib-icon-action"
									aria-label={t("previousImage")}
									disabled={imageIndex === 0}
									onClick={() => setImageIndex((prev) => Math.max(0, prev - 1))}
								>
									<MaterialIcon name="chevron_left" className="size-5" />
								</button>
								<span>
									{t("imageCounter", { current: imageIndex + 1, total: pictures.length })}
								</span>
								<button
									type="button"
									className="lib-icon-action"
									aria-label={t("nextImage")}
									disabled={imageIndex === pictures.length - 1}
									onClick={() =>
										setImageIndex((prev) => Math.min(pictures.length - 1, prev + 1))
									}
								>
									<MaterialIcon name="chevron_right" className="size-5" />
								</button>
							</div>
							<div className="lib-step-thumbs" data-testid="detail-step-thumbs">
								{pictures.map((src, idx) => (
									<button
										key={src}
										type="button"
										className="lib-step-thumb-btn"
										aria-current={idx === imageIndex ? "true" : undefined}
										aria-label={t("viewImageAria", { index: idx + 1, word: entry.word })}
										data-testid="detail-step-thumb"
										onClick={() => setImageIndex(idx)}
									>
										{/* biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express. */}
										<img
											src={src}
											alt=""
											aria-hidden="true"
											loading="lazy"
											decoding="async"
										/>
										<span>{t("imageThumbLabel", { index: idx + 1 })}</span>
									</button>
								))}
							</div>
						</>
					)}

					<div className="lib-media-actions">
						{showingVideo ? (
							<button
								type="button"
								className="lib-video-close"
								data-testid="detail-video-close"
								onClick={closeInlineVideo}
							>
								<X size={18} aria-hidden="true" />
								<span>{t("closeVideo")}</span>
							</button>
						) : (
							<button
								ref={videoTriggerRef}
								type="button"
								className="lib-video-cta"
								data-testid="detail-video-button"
								disabled={!entry.videoPath}
								onClick={openInlineVideo}
							>
								<Play size={18} aria-hidden="true" />
								<span>
									{entry.videoPath ? t("openVideo") : t("noVideoYet")}
								</span>
							</button>
						)}
					</div>
				</section>

				<div className="lib-info-col">
					<div className="lib-detail-card lib-info-card">
						{locale === "en" && (
							<EnglishMeaningSection
								meaning={entry.meaningEn}
								locale={locale}
								variant="app"
								labels={meaningLabels}
							/>
						)}

						<section className="lib-detail-section">
							<h2>{t("appMeaningLabel")}</h2>
							<p lang="vi">{entry.definition}</p>
						</section>

						{locale === "vi" && (
							<EnglishMeaningSection
								meaning={entry.meaningEn}
								locale={locale}
								variant="app"
								labels={meaningLabels}
							/>
						)}

						<section className="lib-detail-section">
							<h2>{t("howToSign")}</h2>
							<p lang={guidance ? "vi" : undefined}>
								{guidance || t("noGuidance")}
							</p>
						</section>

						{entry.usageExample.trim() && (
							<section className="lib-detail-section">
								<h2>{t("appExampleLabel")}</h2>
								<blockquote className="lib-detail-example" lang="vi">
									{entry.usageExample}
								</blockquote>
							</section>
						)}

						{isAiDraftContent(entry.contentSource) && (
							<p
								className="lib-source-line flex items-center gap-1.5"
								role="note"
								data-testid="detail-ai-draft-notice"
							>
								<Info size={14} className="shrink-0" aria-hidden="true" />
								<span>{t("aiDraftNotice")}</span>
							</p>
						)}
					</div>

					{sourceLabel && (
						<p className="lib-source-line" data-testid="detail-attribution">
							{sourceLabel}
						</p>
					)}
				</div>
			</div>

			<ModalDialog
				open={noteOpen}
				onClose={closeNoteDialog}
				canClose={!noteSaving}
				dismissOnBackdrop={false}
				ariaLabel={t("noteDialogTitle")}
				testId="detail-note-dialog"
				panelClassName="lib-video-dialog"
				returnFocusRef={noteTriggerRef}
			>
				<h2 className="text-lg font-bold">{t("noteDialogTitle")}</h2>
				<p className="text-sm text-muted-foreground">
					{t("noteDialogHint")}
				</p>
				{noteLoading && (
					<div
						className="lib-progress"
						role="progressbar"
						aria-label={t("noteLoading")}
					/>
				)}
				<textarea
					ref={noteTextareaRef}
					className="lib-note-textarea"
					aria-label={t("notePlaceholder")}
					placeholder={t("notePlaceholder")}
					maxLength={2000}
					disabled={noteLoading || noteSaving || !noteReady}
					value={noteText}
					onChange={(event) => setNoteText(event.target.value)}
				/>
				{(noteLoadError || noteSaveError) && (
					<div className="lib-notice" role="alert">
						<div className="lib-notice-msg">
							<MaterialIcon name="info_outline" className="size-[19px]" />
							<span>{noteLoadError ?? noteSaveError}</span>
						</div>
						{noteLoadError && (
							<button
								type="button"
								className="lib-text-btn"
								onClick={() => void loadNote()}
							>
								{t("reloadNote")}
							</button>
						)}
					</div>
				)}
				<div className="lib-dialog-actions">
					<button
						type="button"
						className="lib-text-btn"
						disabled={noteSaving}
						onClick={closeNoteDialog}
					>
						{t("cancel")}
					</button>
					<button
						type="button"
						className="lib-text-btn"
						disabled={noteSaving || noteLoading || !noteReady || Boolean(noteLoadError)}
						onClick={() => void saveNote()}
					>
						{noteSaving ? t("saving") : t("saveNote")}
					</button>
				</div>
			</ModalDialog>
		</div>
	);
}

export default function AppDictionaryDetailPage() {
	const t = useT("dictionary");
	return (
		<Suspense
			fallback={
				<div className="app-library" data-testid="library-detail-loading">
					<div className="lib-progress" role="progressbar" aria-label={t("loadingDetail")} />
				</div>
			}
		>
			<DictionaryDetailContent />
		</Suspense>
	);
}
