"use client";
import { useT } from "../../../../lib/i18n/client";

import {
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import type { LibraryEntry } from "./library";

let activePreviewStopper: (() => void) | null = null;

function getFocusableElements(root: HTMLElement): HTMLElement[] {
	const selector =
		'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
	return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
		(el) =>
			!el.hasAttribute("inert") &&
			el.getAttribute("aria-hidden") !== "true" &&
			(el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0),
	);
}

export function ModalDialog({
	open,
	onClose,
	canClose = true,
	dismissOnBackdrop = true,
	backdropLabel,
	ariaLabel,
	testId,
	panelClassName,
	initialFocusRef,
	returnFocusRef,
	children,
}: {
	open: boolean;
	onClose: () => void;
	canClose?: boolean;
	dismissOnBackdrop?: boolean;
	backdropLabel?: string;
	ariaLabel: string;
	testId?: string;
	panelClassName?: string;
	initialFocusRef?: RefObject<HTMLElement | null>;
	returnFocusRef?: RefObject<HTMLElement | null>;
	children: ReactNode;
}) {
	const t = useT("app");
	const wrapperRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const onCloseRef = useRef(onClose);
	const canCloseRef = useRef(canClose);
	const initialFocusRefRef = useRef(initialFocusRef);
	const returnFocusRefRef = useRef(returnFocusRef);

	onCloseRef.current = onClose;
	canCloseRef.current = canClose;
	initialFocusRefRef.current = initialFocusRef;
	returnFocusRefRef.current = returnFocusRef;

	useEffect(() => {
		if (!open) return;
		const wrapper = wrapperRef.current;
		const panel = panelRef.current;
		const previousFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;

		const madeInert: HTMLElement[] = [];
		for (const child of Array.from(document.body.children)) {
			if (
				child instanceof HTMLElement &&
				child !== wrapper &&
				!child.contains(wrapper) &&
				!child.matches("[data-react-aria-top-layer][aria-live]") &&
				!child.inert
			) {
				child.inert = true;
				madeInert.push(child);
			}
		}

		const target = initialFocusRefRef.current?.current;
		if (
			target &&
			!target.hasAttribute("disabled") &&
			panel?.contains(target)
		) {
			target.focus();
		} else if (panel) {
			const first = getFocusableElements(panel)[0];
			(first ?? panel).focus();
		}

		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				if (canCloseRef.current) {
					event.preventDefault();
					onCloseRef.current();
				}
				return;
			}
			if (event.key !== "Tab" || !panel) return;
			const focusables = getFocusableElements(panel);
			if (focusables.length === 0) {
				event.preventDefault();
				panel.focus();
				return;
			}
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			const active = document.activeElement as HTMLElement | null;
			if (event.shiftKey) {
				if (!active || active === first || !panel.contains(active)) {
					event.preventDefault();
					last.focus();
				}
			} else if (!active || active === last || !panel.contains(active)) {
				event.preventDefault();
				first.focus();
			}
		}

		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			for (const el of madeInert) {
				el.inert = false;
			}
			const restoreTarget = returnFocusRefRef.current?.current ?? previousFocus;
			if (restoreTarget?.isConnected) {
				restoreTarget.focus();
			}
		};
	}, [open]);

	if (!open || typeof document === "undefined") return null;

	return createPortal(
		<div ref={wrapperRef} className="app-ui-scope">
			<div className="app-library" style={{ containerType: "normal" }}>
				<div className="lib-modal-backdrop">
					{dismissOnBackdrop && (
						<button
							type="button"
							className="lib-backdrop-close"
							aria-label={backdropLabel ?? t("close")}
							tabIndex={-1}
							onClick={() => {
								if (canClose) onClose();
							}}
						/>
					)}
					<div
						ref={panelRef}
						tabIndex={-1}
						className={
							panelClassName
								? `lib-modal-panel ${panelClassName}`
								: "lib-modal-panel"
						}
						role="dialog"
						aria-modal="true"
						aria-label={ariaLabel}
						data-testid={testId}
					>
						{children}
					</div>
				</div>
			</div>
		</div>,
		document.body,
	);
}

export function SignPreview({ entry }: { entry: LibraryEntry }) {
	const t = useT("appDictionary");
	const [hover, setHover] = useState(false);
	const [playingVideo, setPlayingVideo] = useState(false);
	const [videoLoading, setVideoLoading] = useState(false);
	const [videoError, setVideoError] = useState<string | null>(null);
	const hoverTimer = useRef<number | null>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const imgRef = useRef<HTMLImageElement>(null);
	const stopRef = useRef<() => void>(() => {});

	const alternate =
		hover && entry.imagePaths.length > 1 ? entry.imagePaths[1] : undefined;
	const photoSrc = alternate ?? entry.posterPath ?? entry.imagePaths[0];
	const [photoState, setPhotoState] = useState<"loading" | "ready" | "missing">(
		photoSrc ? "loading" : "missing",
	);

	useEffect(() => {
		if (!photoSrc) {
			setPhotoState("missing");
			return;
		}
		const img = imgRef.current;
		if (img?.complete) {
			setPhotoState(img.naturalWidth > 0 ? "ready" : "missing");
			return;
		}
		setPhotoState("loading");
	}, [photoSrc]);

	function stopPreview() {
		if (hoverTimer.current !== null) {
			window.clearTimeout(hoverTimer.current);
			hoverTimer.current = null;
		}
		setPlayingVideo(false);
		setVideoLoading(false);
		if (activePreviewStopper === stopRef.current) {
			activePreviewStopper = null;
		}
	}

	stopRef.current = stopPreview;

	useEffect(() => {
		return () => {
			if (hoverTimer.current !== null) {
				window.clearTimeout(hoverTimer.current);
			}
			if (activePreviewStopper === stopRef.current) {
				activePreviewStopper = null;
			}
		};
	}, []);

	function startPreview() {
		if (!entry.videoPath || playingVideo) return;
		if (activePreviewStopper && activePreviewStopper !== stopRef.current) {
			activePreviewStopper();
		}
		activePreviewStopper = stopRef.current;
		setVideoError(null);
		setVideoLoading(true);
		setPlayingVideo(true);
	}

	useEffect(() => {
		const node = containerRef.current;
		if (!node) return;
		const hoverTarget = node.closest(".lib-card") ?? node;
		const onEnter = () => {
			const reduced =
				typeof window !== "undefined" &&
				window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			setHover(true);
			if (reduced || !entry.videoPath) return;
			hoverTimer.current = window.setTimeout(() => {
				if (activePreviewStopper && activePreviewStopper !== stopRef.current) {
					activePreviewStopper();
				}
				activePreviewStopper = stopRef.current;
				setVideoError(null);
				setVideoLoading(true);
				setPlayingVideo(true);
			}, 320);
		};
		const onLeave = () => {
			setHover(false);
			stopRef.current();
		};
		hoverTarget.addEventListener("mouseenter", onEnter);
		hoverTarget.addEventListener("mouseleave", onLeave);
		return () => {
			hoverTarget.removeEventListener("mouseenter", onEnter);
			hoverTarget.removeEventListener("mouseleave", onLeave);
		};
	}, [entry.videoPath]);

	return (
		<div ref={containerRef}>
			<div className="lib-preview-media">
				{photoSrc && photoState !== "missing" && (
					// biome-ignore lint/performance/noImgElement: Managed media posters are served and cached by Express.
					<img
						ref={imgRef}
						src={photoSrc}
						alt={t("signPhotoAlt", { word: entry.word })}
						loading="lazy"
						decoding="async"
						data-ready={photoState === "ready"}
						onLoad={() => setPhotoState("ready")}
						onError={() => setPhotoState("missing")}
					/>
				)}
				{photoState !== "ready" && (
					<>
						<MaterialIcon name="sign_language_outlined" className="size-8" />
						<small>
							{photoState === "loading" ? t("loadingPhoto") : t("noPhotoYet")}
						</small>
					</>
				)}
				{playingVideo && entry.videoPath && (
					<video
						src={entry.videoPath}
						poster={entry.posterPath}
						aria-label={t("previewVideoAria", { word: entry.word })}
						muted
						loop
						autoPlay
						playsInline
						onCanPlay={() => setVideoLoading(false)}
						onError={() => {
							stopPreview();
							setVideoError(t("previewVideoError"));
						}}
					/>
				)}
				{videoLoading && (
					<div
						className="lib-progress lib-preview-loading"
						role="progressbar"
						aria-label={t("loadingVideoAria", { word: entry.word })}
					/>
				)}
				{videoError && <div className="lib-preview-error">{videoError}</div>}
			</div>
			<div className="lib-preview-controls">
				{entry.videoPath && (
					<button
						type="button"
						className="lib-preview-btn"
						aria-label={
							playingVideo
								? t("stopPreviewAria", { word: entry.word })
								: t("previewVideoAria", { word: entry.word })
						}
						onClick={() => {
							if (playingVideo) stopPreview();
							else startPreview();
						}}
					>
						<MaterialIcon
							name={playingVideo ? "pause" : "play_arrow"}
							className="size-[18px]"
						/>
						<span>{playingVideo ? t("stopPreviewButton") : t("previewButton")}</span>
					</button>
				)}
			</div>
		</div>
	);
}
