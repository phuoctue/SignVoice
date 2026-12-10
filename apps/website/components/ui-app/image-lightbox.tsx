"use client";

import { useT } from "../../lib/i18n/client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./image-lightbox.css";

const safeSignMediaImagePattern =
	/^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.(?:jpg|jpeg|png|webp)$/i;

export function safeLightboxImageSrc(
	src: string | null | undefined,
): string | undefined {
	if (typeof src !== "string") return undefined;
	const trimmed = src.trim();
	return safeSignMediaImagePattern.test(trimmed) ? trimmed : undefined;
}

export type LightboxImage = {
	src: string;
	alt: string;
	caption?: string;
};

export type ImageLightboxProps = {
	open: boolean;
	images: readonly LightboxImage[];
	initialIndex: number;
	title?: string;
	onClose: () => void;
	onIndexChange?: (index: number) => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
};

function getFocusableElements(root: HTMLElement): HTMLElement[] {
	const selector =
		'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
	return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
		(el) =>
			!el.hasAttribute("inert") &&
			el.getAttribute("aria-hidden") !== "true" &&
			(el.offsetWidth > 0 ||
				el.offsetHeight > 0 ||
				el.getClientRects().length > 0),
	);
}

export function ImageLightbox({
	open,
	images,
	initialIndex,
	title,
	onClose,
	onIndexChange,
	returnFocusRef,
}: ImageLightboxProps) {
  const c = useT("communication");
	const safeImages = useMemo(
		() =>
			images.flatMap((img) => {
				const safeSrc = safeLightboxImageSrc(img.src);
				return safeSrc ? [{ ...img, src: safeSrc }] : [];
			}),
		[images],
	);

	const [index, setIndex] = useState(() =>
		Math.max(0, Math.min(Math.max(0, safeImages.length - 1), initialIndex)),
	);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const closeBtnRef = useRef<HTMLButtonElement>(null);
	const touchStartRef = useRef<{ x: number; y: number } | null>(null);
	const onCloseRef = useRef(onClose);
	const onIndexChangeRef = useRef(onIndexChange);
	const returnFocusRefRef = useRef(returnFocusRef);

	onCloseRef.current = onClose;
	onIndexChangeRef.current = onIndexChange;
	returnFocusRefRef.current = returnFocusRef;

	useEffect(() => {
		if (open) {
			setIndex(
				Math.max(0, Math.min(Math.max(0, safeImages.length - 1), initialIndex)),
			);
		}
	}, [open, initialIndex, safeImages.length]);

	const active = open && safeImages.length > 0;
	const current = safeImages[Math.min(index, Math.max(0, safeImages.length - 1))];

	function move(delta: number) {
		setIndex((prev) => {
			const next = Math.max(0, Math.min(safeImages.length - 1, prev + delta));
			if (next !== prev) onIndexChangeRef.current?.(next);
			return next;
		});
	}

	const moveRef = useRef(move);
	moveRef.current = move;

	useEffect(() => {
		if (!active) return;
		const wrapper = wrapperRef.current;
		const panel = panelRef.current;
		const previousFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;

		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";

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

		(closeBtnRef.current ?? panel)?.focus();

		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				moveRef.current(-1);
				return;
			}
			if (event.key === "ArrowRight") {
				event.preventDefault();
				moveRef.current(1);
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
			const focused = document.activeElement as HTMLElement | null;
			if (event.shiftKey) {
				if (!focused || focused === first || !panel.contains(focused)) {
					event.preventDefault();
					last.focus();
				}
			} else if (!focused || focused === last || !panel.contains(focused)) {
				event.preventDefault();
				first.focus();
			}
		}

		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.body.style.overflow = previousOverflow;
			for (const el of madeInert) {
				el.inert = false;
			}
			const restoreTarget = returnFocusRefRef.current?.current ?? previousFocus;
			if (restoreTarget?.isConnected) {
				restoreTarget.focus();
			}
		};
	}, [active]);

	if (!active || !current || typeof document === "undefined") return null;

	const countText = `${index + 1}/${safeImages.length}`;
	const dialogLabel = title
		? c("enlargedImage", { title: title, position: countText })
		: c("enlargedImage2", { position: countText });

	return createPortal(
		<div ref={wrapperRef} className="app-ui-scope">
			<div className="img-lb-backdrop">
				<button
					type="button"
					className="img-lb-scrim-btn"
					aria-label={c("closeImageViewer")}
					tabIndex={-1}
					onClick={onClose}
				/>
				<div
					ref={panelRef}
					tabIndex={-1}
					className="img-lb-panel"
					role="dialog"
					aria-modal="true"
					aria-label={dialogLabel}
					data-testid="image-lightbox"
				>
					<div className="img-lb-header">
						<div className="img-lb-heading">
							{title && <h2 className="img-lb-title">{title}</h2>}
							{current.caption && (
								<p className="img-lb-caption">{current.caption}</p>
							)}
						</div>
						<button
							ref={closeBtnRef}
							type="button"
							className="img-lb-close"
							aria-label={c("closeImageViewer")}
							data-testid="lightbox-close"
							onClick={onClose}
						>
							<X size={20} aria-hidden="true" />
						</button>
					</div>

					<div
						className="img-lb-stage"
						data-testid="lightbox-stage"
						onTouchStart={(event) => {
							const touch = event.touches[0];
							touchStartRef.current = touch
								? { x: touch.clientX, y: touch.clientY }
								: null;
						}}
						onTouchEnd={(event) => {
							const start = touchStartRef.current;
							touchStartRef.current = null;
							const end = event.changedTouches[0];
							if (!start || !end) return;
							const dx = end.clientX - start.x;
							const dy = end.clientY - start.y;
							if (Math.abs(dx) < 40 || Math.abs(dy) > Math.abs(dx)) return;
							move(dx < 0 ? 1 : -1);
						}}
					>
						{/* biome-ignore lint/performance/noImgElement: Same-origin /sign-media reference frames are served directly by Express. */}
						<img
							src={current.src}
							alt={current.alt}
							draggable={false}
							data-testid="lightbox-image"
						/>
					</div>

					<div className="img-lb-footer">
						{safeImages.length > 1 && (
							<button
								type="button"
								className="img-lb-nav-btn"
								aria-label={c("previousImage")}
								data-testid="lightbox-prev"
								disabled={index <= 0}
								onClick={() => move(-1)}
							>
								<ChevronLeft size={18} aria-hidden="true" />
								<span>{c("previous")}</span>
							</button>
						)}
						<span
							className="img-lb-counter"
							aria-live="polite"
							aria-atomic="true"
							data-testid="lightbox-counter"
						>
							{countText}
						</span>
						{safeImages.length > 1 && (
							<button
								type="button"
								className="img-lb-nav-btn"
								aria-label={c("nextImage")}
								data-testid="lightbox-next"
								disabled={index >= safeImages.length - 1}
								onClick={() => move(1)}
							>
								<span>{c("nextImageButton")}</span>
								<ChevronRight size={18} aria-hidden="true" />
							</button>
						)}
					</div>
				</div>
			</div>
		</div>,
		document.body,
	);
}
