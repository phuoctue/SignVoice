"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { rememberCollectionOrigin } from "../bo-suu-tap/collection-return";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { useAppAccount } from "../../../../../components/app-session-guard";
import {
	MediaCredit,
	mediaSources,
	SampleMediaCredit,
} from "../../../../../components/ui/media-credit";
import { SignVideo } from "../../../../../components/ui/sign-video";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { guestConvertPath, saveToCollectionHref } from "../../../../../lib/app-routes";
import { dictionaryId, splitEntryNotes } from "../../../../../lib/dictionary-query";
import { notify } from "../../../../../lib/notify";
import {
	decodeFavoriteBatch,
	decodeLibraryDetail,
	decodeSignNote,
	favoritesPageSize,
	type LibraryEntry,
	maxFavoritesPages,
} from "../library";
import { ModalDialog } from "../library-controls";

export default function AppDictionaryDetailPage() {
	const params = useParams<{ id?: string }>();
	const entryId = dictionaryId(params?.id);
	const entryIdRef = useRef(entryId);
	entryIdRef.current = entryId;
	const { isGuest, request } = useAppAccount();
	const router = useRouter();

	const [entry, setEntry] = useState<LibraryEntry | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [favorite, setFavorite] = useState(false);
	const [savingFavorite, setSavingFavorite] = useState(false);
	const [imageIndex, setImageIndex] = useState(0);
	const swipeStart = useRef<number | null>(null);

	const [videoOpen, setVideoOpen] = useState(false);
	const videoTriggerRef = useRef<HTMLButtonElement>(null);
	const videoCloseRef = useRef<HTMLButtonElement>(null);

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
		setVideoOpen(false);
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
		if (noteOpen && noteReady) {
			noteTextareaRef.current?.focus();
		}
	}, [noteOpen, noteReady]);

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
						<Link href="/app/tu-dien/kham-pha" prefetch={false} className="lib-text-btn">
							Quay lại từ điển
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
	const { guidance, technical, licensePaths } = splitEntryNotes(entry.notes);
	const source = technical?.match(/\bNguồn:.*?(?= (?:Archive không kèm|Video bỏ âm thanh|Nhãn theo nguồn|SHA256 gốc:|Giấy phép:)|$)/iu)?.[0];
	const otherTechnical = source ? technical?.replace(source, "").trim() : technical;
	const creditNotes = source ?? entry.notes;
	const hasSourceInfo = Boolean(otherTechnical || licensePaths.length ||
		mediaSources.some(({ prefix }) => creditNotes?.startsWith(prefix)));

	return (
		<div className="app-library lib-detail" data-testid="library-detail">
			<AppHeaderContent
				title={entry.word}
				actions={<>
					<Link
						href={saveToCollectionHref(entry.id)}
						prefetch={false}
						onNavigate={() => rememberCollectionOrigin(entry.id)}
						className="app-header-action lib-icon-action"
						aria-label="Thêm vào bộ sưu tập"
						title="Thêm vào bộ sưu tập"
					>
						<MaterialIcon name="playlist_add" className="size-6" />
					</Link>
					<button
						type="button"
						className="app-header-action lib-icon-action"
						data-testid="detail-favorite"
						data-active={favorite}
						aria-label={favorite ? "Bỏ yêu thích" : "Yêu thích"}
						aria-pressed={favorite}
						disabled={savingFavorite}
						onClick={() => void toggleFavorite()}
					>
						<MaterialIcon
							name={favorite ? "favorite" : "favorite_border"}
							className="size-6"
						/>
					</button>
				</>}
			/>
			<div className="lib-badge-row">
				<span className="lib-badge">{entry.categoryName}</span>
				<button
					ref={noteTriggerRef}
					type="button"
					className="lib-text-btn"
					data-testid="detail-note-button"
					onClick={openNoteDialog}
				>
					<MaterialIcon name="edit_note" className="size-[18px]" />
					<span>Ghi chú riêng</span>
				</button>
			</div>

			<div
				className="lib-gallery-box"
				data-testid="detail-gallery"
				onTouchStart={(event) => { swipeStart.current = event.touches[0]?.clientX ?? null; }}
				onTouchEnd={(event) => {
					const start = swipeStart.current;
					swipeStart.current = null;
					const end = event.changedTouches[0]?.clientX;
					if (start === null || end === undefined || Math.abs(end - start) < 40) return;
					setImageIndex((current) => Math.max(0, Math.min(pictures.length - 1, current + (end < start ? 1 : -1))));
				}}
			>
				{currentPicture ? (
					// biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
					<img
						src={currentPicture}
						alt={`Ảnh ký hiệu ${entry.word}, ảnh ${imageIndex + 1}`}
					/>
				) : (
					<MaterialIcon name="sign_language" className="size-[72px]" />
				)}
			</div>

			{pictures.length > 1 && (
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
						Ảnh {imageIndex + 1}/{pictures.length} · Vuốt để xem thứ tự động tác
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
			)}

			<div>
				<button
					ref={videoTriggerRef}
					type="button"
					className="lib-video-cta"
					data-testid="detail-video-button"
					disabled={!entry.videoPath}
					onClick={() => setVideoOpen(true)}
				>
					<MaterialIcon name="play_circle_outline" className="size-[19px]" />
					<span>
						{entry.videoPath ? "Mở video ký hiệu" : "Chưa có video ký hiệu"}
					</span>
				</button>
			</div>

			<section className="lib-detail-section">
				<h2>Ý nghĩa</h2>
				<p>{entry.definition}</p>
			</section>

			<section className="lib-detail-section">
				<h2>Hướng dẫn thực hiện</h2>
				<p>
					{guidance || "Chưa có hướng dẫn chi tiết cho ký hiệu này."}
				</p>
				{source && <p>{source}</p>}
			</section>

			{entry.usageExample.trim() && (
				<section className="lib-detail-section">
					<h2>Ví dụ</h2>
					<p>{entry.usageExample}</p>
				</section>
			)}

			{hasSourceInfo && (
				<details className="lib-source-details">
					<summary>Thông tin nguồn &amp; giấy phép</summary>
					<MediaCredit notes={creditNotes} licensePaths={licensePaths} />
					{otherTechnical && <p className="mt-2 text-xs text-muted-foreground">{otherTechnical}</p>}
				</details>
			)}

			{entry.videoPath && (
				<div className="lib-credit" data-testid="detail-attribution">
					<SampleMediaCredit />
				</div>
			)}

			<ModalDialog
				open={Boolean(videoOpen && entry.videoPath)}
				onClose={() => setVideoOpen(false)}
				ariaLabel={`1/1: ${entry.word}`}
				testId="detail-video-dialog"
				panelClassName="lib-video-dialog"
				initialFocusRef={videoCloseRef}
				returnFocusRef={videoTriggerRef}
			>
				<div className="lib-modal-head p-0">
					<h2>1/1: {entry.word}</h2>
					<button
						ref={videoCloseRef}
						type="button"
						className="lib-field-icon-btn"
						aria-label="Đóng"
						onClick={() => setVideoOpen(false)}
					>
						<MaterialIcon name="close" className="size-5" />
					</button>
				</div>
				{entry.videoPath && (
					<SignVideo
						src={entry.videoPath}
						poster={entry.posterPath}
						label={`Video ký hiệu ${entry.word}`}
					/>
				)}
				<div className="text-xs text-muted-foreground">
					<SampleMediaCredit />
				</div>
				<div className="lib-dialog-actions">
					<button
						type="button"
						className="lib-text-btn"
						onClick={() => setVideoOpen(false)}
					>
						Đóng
					</button>
				</div>
			</ModalDialog>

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
