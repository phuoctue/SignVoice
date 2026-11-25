"use client";

import {
	ArrowLeft,
	BookmarkPlus,
	Heart,
	NotebookPen,
	Play,
	X,
	ZoomIn,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import {
	ImageLightbox,
	type LightboxImage,
	safeLightboxImageSrc,
} from "../../../../../components/ui-app/image-lightbox";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { guestConvertPath, saveToCollectionHref } from "../../../../../lib/app-routes";
import {
	backLabelForPath,
	defaultDictionaryBackPath,
	hasSameOriginHistory,
	safeFromPath,
} from "../../../../../lib/back-target";
import { dictionaryId, splitEntryNotes } from "../../../../../lib/dictionary-query";
import { notify } from "../../../../../lib/notify";
import { shortSourceLabel } from "../../../../../lib/sign-source";
import { rememberCollectionOrigin } from "../bo-suu-tap/collection-return";
import {
	decodeFavoriteBatch,
	decodeLibraryDetail,
	decodeSignNote,
	favoritesPageSize,
	type LibraryEntry,
	maxFavoritesPages,
} from "../library";
import { ModalDialog } from "../library-controls";
import "./detail-media.css";

function DictionaryDetailContent() {
	const params = useParams<{ id?: string }>();
	const searchParams = useSearchParams();
	const entryId = dictionaryId(params?.id);
	const entryIdRef = useRef(entryId);
	entryIdRef.current = entryId;
	const { isGuest, request } = useAppAccount();
	const router = useRouter();

	const fromTarget = safeFromPath(searchParams.get("from"));
	const backLabel = backLabelForPath(fromTarget);

	const [entry, setEntry] = useState<LibraryEntry | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [favorite, setFavorite] = useState(false);
	const [savingFavorite, setSavingFavorite] = useState(false);
	const [imageIndex, setImageIndex] = useState(0);
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const swipeStart = useRef<number | null>(null);
	const galleryZoomRef = useRef<HTMLButtonElement>(null);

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
			setError("Chưa chọn mục từ điển.");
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
				throw new Error("Không tải được mục từ điển.");
			}
			const loaded = decodeLibraryDetail(
				await response.json().catch(() => null),
				"Danh mục",
			);
			if (!loaded) {
				throw new Error("Không tải được mục từ điển.");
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
			setError("Không tải được mục từ điển.");
			setLoading(false);
		}
	}, [entryId, isGuest, request]);

	useEffect(() => {
		noteSeqRef.current++;
		noteAbortRef.current?.abort();
		noteAbortRef.current = null;
		restoreVideoFocusRef.current = false;
		setLightboxOpen(false);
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
			notify.error("Không lưu được yêu thích.");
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
			setNoteLoadError("Chưa tải được ghi chú. Hãy thử lại.");
			setNoteLoading(false);
		}
	}, [entry, request]);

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
			notify.success("Đã lưu ghi chú.");
		} catch {
			setNoteSaveError("Chưa lưu được ghi chú. Hãy thử lại.");
			setNoteSaving(false);
		}
	}

	if (loading) {
		return (
			<div className="app-library" data-testid="library-detail-loading">
				<div className="lib-progress" role="progressbar" aria-label="Đang tải ký hiệu" />
				<p className="mt-4 text-sm text-muted-foreground" role="status">
					Đang tải ký hiệu…
				</p>
			</div>
		);
	}

	if (error || !entry) {
		return (
			<div className="app-library" data-testid="library-detail-error">
				<div className="lib-empty">
					<MaterialIcon name="search" className="size-[58px]" />
					<h1>Không tìm thấy ký hiệu</h1>
					<p>{error ?? "Mục từ đã bị xóa hoặc không còn được xuất bản."}</p>
					<div className="mt-6 flex flex-wrap justify-center gap-3">
						<button
							type="button"
							className="lib-text-btn"
							onClick={() => void load()}
						>
							Thử lại
						</button>
						<Link
							href={fromTarget ?? defaultDictionaryBackPath}
							prefetch={false}
							className="lib-text-btn"
						>
							Quay lại {backLabel}
						</Link>
					</div>
				</div>
			</div>
		);
	}

	const pictures = entry.imagePaths.length
		? entry.imagePaths
		: entry.posterPath
			? [entry.posterPath]
			: [];
	const currentPicture = pictures[imageIndex];
	const lightboxImages: LightboxImage[] = pictures.flatMap((src, idx) => {
		const safeSrc = safeLightboxImageSrc(src);
		return safeSrc
			? [
					{
						src: safeSrc,
						alt: `Ảnh ký hiệu ${entry.word}, ảnh ${idx + 1}`,
						caption: `Ảnh ${idx + 1}`,
					},
				]
			: [];
	});
	const canZoomCurrent = Boolean(
		currentPicture && safeLightboxImageSrc(currentPicture),
	);
	const { guidance } = splitEntryNotes(entry.notes);
	const sourceLabel = shortSourceLabel(entry.notes);
	const showingVideo = Boolean(videoOpen && entry.videoPath);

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
					<span>Quay lại {backLabel}</span>
				</button>

				<div className="lib-detail-actions">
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
						<span>{favorite ? "Bỏ yêu thích" : "Yêu thích"}</span>
					</button>
					<Link
						href={saveToCollectionHref(entry.id)}
						prefetch={false}
						onNavigate={() => rememberCollectionOrigin(entry.id)}
						className="lib-action-btn"
						data-testid="detail-collection-link"
					>
						<BookmarkPlus size={17} aria-hidden="true" />
						<span>Thêm vào bộ sưu tập</span>
					</Link>
					<button
						ref={noteTriggerRef}
						type="button"
						className="lib-action-btn"
						data-testid="detail-note-button"
						onClick={openNoteDialog}
					>
						<NotebookPen size={17} aria-hidden="true" />
						<span>Ghi chú riêng</span>
					</button>
				</div>
			</div>

			<div className="lib-detail-head">
				<span className="lib-badge">{entry.categoryName}</span>
				<p className="lib-detail-word">{entry.word}</p>
			</div>

			<div className="lib-detail-grid">
				<section className="lib-detail-card lib-media-card" aria-label="Hình ảnh và video ký hiệu">
					{showingVideo && entry.videoPath ? (
						<div className="lib-gallery-box lib-media-video-wrap" data-testid="detail-inline-video-wrap">
							{/* biome-ignore lint/a11y/useMediaCaption: The approved DTO has no caption track; movement guidance is displayed beside the video. */}
							<video
								ref={videoRef}
								className="lib-inline-video"
								data-testid="detail-inline-video"
								src={entry.videoPath}
								poster={entry.posterPath}
								aria-label={`Video ký hiệu ${entry.word}`}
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
							{currentPicture && canZoomCurrent ? (
								<button
									ref={galleryZoomRef}
									type="button"
									className="lib-gallery-zoom-btn"
									data-testid="detail-gallery-zoom"
									aria-label={`Phóng to ảnh ký hiệu ${entry.word}, ảnh ${imageIndex + 1}/${pictures.length}`}
									onClick={() => setLightboxOpen(true)}
								>
									{/* biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express. */}
									<img
										src={currentPicture}
										alt={`Ảnh ký hiệu ${entry.word}, ảnh ${imageIndex + 1}`}
									/>
									<span className="lib-gallery-zoom-hint" aria-hidden="true">
										<ZoomIn size={14} />
										<span>Phóng to</span>
									</span>
								</button>
							) : currentPicture ? (
								// biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
								<img
									src={currentPicture}
									alt={`Ảnh ký hiệu ${entry.word}, ảnh ${imageIndex + 1}`}
								/>
							) : (
								<MaterialIcon name="sign_language" className="size-[72px]" />
							)}
						</div>
					)}

					{videoError && showingVideo && (
						<p className="lib-video-error" role="alert">
							Không phát được video. Vui lòng thử lại hoặc xem ảnh ký hiệu.
						</p>
					)}

					{!showingVideo && pictures.length > 1 && (
						<>
							<div className="lib-gallery-nav">
								<button
									type="button"
									className="lib-icon-action"
									aria-label="Ảnh trước"
									disabled={imageIndex === 0}
									onClick={() => setImageIndex((prev) => Math.max(0, prev - 1))}
								>
									<MaterialIcon name="chevron_left" className="size-5" />
								</button>
								<span>
									Ảnh {imageIndex + 1}/{pictures.length}
								</span>
								<button
									type="button"
									className="lib-icon-action"
									aria-label="Ảnh tiếp"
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
										aria-label={`Phóng to ảnh ${idx + 1} của ${entry.word}`}
										data-testid="detail-step-thumb"
										onClick={() => {
											setImageIndex(idx);
											if (safeLightboxImageSrc(src)) setLightboxOpen(true);
										}}
									>
										{/* biome-ignore lint/performance/noImgElement: Managed /sign-media reference frames are served directly by Express. */}
										<img
											src={src}
											alt={`Ảnh ký hiệu ${entry.word}, ảnh ${idx + 1}`}
											loading="lazy"
											decoding="async"
										/>
										<span>Ảnh {idx + 1}</span>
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
								<span>Đóng video</span>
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
									{entry.videoPath ? "Mở video ký hiệu" : "Chưa có video ký hiệu"}
								</span>
							</button>
						)}
					</div>
				</section>

				<div className="lib-info-col">
					<div className="lib-detail-card lib-info-card">
						<section className="lib-detail-section">
							<h2>Ý nghĩa</h2>
							<p>{entry.definition}</p>
						</section>

						<section className="lib-detail-section">
							<h2>Hướng dẫn thực hiện</h2>
							<p>
								{guidance || "Chưa có hướng dẫn chi tiết cho ký hiệu này."}
							</p>
						</section>

						{entry.usageExample.trim() && (
							<section className="lib-detail-section">
								<h2>Ví dụ</h2>
								<blockquote className="lib-detail-example">
									{entry.usageExample}
								</blockquote>
							</section>
						)}
					</div>

					{sourceLabel && (
						<p className="lib-source-line" data-testid="detail-attribution">
							{sourceLabel}
						</p>
					)}
				</div>
			</div>

			<ImageLightbox
				open={lightboxOpen && !showingVideo}
				images={lightboxImages}
				initialIndex={imageIndex}
				title={entry.word}
				onClose={() => setLightboxOpen(false)}
				onIndexChange={setImageIndex}
				returnFocusRef={galleryZoomRef}
			/>

			<ModalDialog
				open={noteOpen}
				onClose={closeNoteDialog}
				canClose={!noteSaving}
				dismissOnBackdrop={false}
				ariaLabel="Ghi chú của bạn"
				testId="detail-note-dialog"
				panelClassName="lib-video-dialog"
				returnFocusRef={noteTriggerRef}
			>
				<h2 className="text-lg font-bold">Ghi chú của bạn</h2>
				<p className="text-sm text-muted-foreground">
					Chỉ bạn nhìn thấy ghi chú này, kể cả khi chia sẻ bộ.
				</p>
				{noteLoading && (
					<div
						className="lib-progress"
						role="progressbar"
						aria-label="Đang tải ghi chú"
					/>
				)}
				<textarea
					ref={noteTextareaRef}
					className="lib-note-textarea"
					aria-label="Cách nhớ, ngữ cảnh hoặc từ hay nhầm"
					placeholder="Cách nhớ, ngữ cảnh hoặc từ hay nhầm"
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
								Tải lại ghi chú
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
						Hủy
					</button>
					<button
						type="button"
						className="lib-text-btn"
						disabled={noteSaving || noteLoading || !noteReady || Boolean(noteLoadError)}
						onClick={() => void saveNote()}
					>
						{noteSaving ? "Đang lưu…" : "Lưu ghi chú"}
					</button>
				</div>
			</ModalDialog>
		</div>
	);
}

export default function AppDictionaryDetailPage() {
	return (
		<Suspense
			fallback={
				<div className="app-library" data-testid="library-detail-loading">
					<div className="lib-progress" role="progressbar" aria-label="Đang tải ký hiệu" />
				</div>
			}
		>
			<DictionaryDetailContent />
		</Suspense>
	);
}
