"use client";

import type { CSSProperties } from "react";
import {
	avatarSvgSrc,
	extractInitials,
	frameOverlaySrc,
	getFrameStyleMeta,
} from "../app/(app)/app/ho-so/profile-rewards-helpers";
import { useAvatarImage } from "../lib/use-avatar-image";
import { AvatarImage } from "./reward-cosmetics";
import "./avatar-with-frame.css";

export type AvatarWithFrameProps = {
	/** Direct image URL (uploaded raster, data URL preview, or /avatars/avatar-NN.svg). */
	avatarSrc?: string;
	/** Optional companion avatar key (avatar-01 .. avatar-24). Used when avatarSrc is empty. */
	avatarKey?: string;
	/** Fallback initial(s) when image is absent or unavailable. */
	initial?: string;
	/** Accessible label and source for auto-derived initial if `initial` is omitted. */
	name?: string;
	/** Optional frameStyle key from the 16-style S0 contract. */
	frameStyle?: string;
	/** Outer box size in pixels (24, 40, 64, 96, 128, ...). Never clipped. */
	size?: number;
	/** Background color for the fallback initial circle. */
	backgroundColor?: string;
	className?: string;
	/** Mark true when rendered inside an already-labelled button or card. */
	decorative?: boolean;
};

function FrameOverlay({
	src,
	size,
	gradient,
	glow,
}: {
	src: string;
	size: number;
	gradient: string;
	glow: string;
}) {
	const overlay = useAvatarImage(src);
	if (overlay.failed) {
		return (
			<span
				aria-hidden="true"
				className="avatar-with-frame__fallback-ring"
				style={
					{
						"--awf-fallback-gradient": gradient,
						"--awf-fallback-glow": glow,
					} as CSSProperties
				}
			/>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: Local 512x512 SVG frame overlay served from /rewards/frames/.
		<img
			key={overlay.attempt}
			src={src}
			alt=""
			aria-hidden="true"
			width={size}
			height={size}
			className="avatar-with-frame__overlay"
			onError={overlay.onError}
		/>
	);
}

/**
 * Reusable framed avatar renderer.
 * - Reuses Q3's non-latching `AvatarImage` + `useAvatarImage` (never forks fallback logic).
 * - Sizes the outer wrapper to the 512x512 overlay with `overflow: visible` and places the
 *   circular avatar in the exact centre 70%, eliminating ring clipping/offset at every size.
 */
export function AvatarWithFrame({
	avatarSrc,
	avatarKey,
	initial,
	name = "",
	frameStyle,
	size = 64,
	backgroundColor = "#245de9",
	className = "",
	decorative = false,
}: AvatarWithFrameProps) {
	const frameMeta = getFrameStyleMeta(frameStyle);
	const overlayUrl = frameOverlaySrc(frameStyle);
	const hasFrame = Boolean(overlayUrl && frameMeta);
	const resolvedSrc = (avatarSrc?.trim() || avatarSvgSrc(avatarKey)) ?? "";
	const coreSize = Math.max(14, Math.round(hasFrame ? size * 0.7 : size));
	const fontSize = Math.max(10, Math.round(coreSize * 0.42));
	const letter = (initial?.trim() || extractInitials(name, 1)).slice(0, 2);
	const fallback = (
		<span className="avatar-with-frame__initial" aria-hidden="true">
			{letter}
		</span>
	);

	const sharedClass = className
		? `avatar-with-frame ${className}`
		: "avatar-with-frame";
	const sharedStyle = {
		"--awf-size": `${size}px`,
		"--awf-bg": backgroundColor,
		"--awf-font-size": `${fontSize}px`,
	} as CSSProperties;
	const inner = (
		<>
			<span className="avatar-with-frame__core">
				{resolvedSrc ? (
					<AvatarImage src={resolvedSrc} size={coreSize} fallback={fallback} />
				) : (
					fallback
				)}
			</span>
			{hasFrame && overlayUrl && frameMeta && (
				<FrameOverlay
					src={overlayUrl}
					size={size}
					gradient={frameMeta.gradient}
					glow={frameMeta.glow}
				/>
			)}
		</>
	);

	if (decorative) {
		return (
			<span
				className={sharedClass}
				data-has-frame={hasFrame ? "true" : "false"}
				data-frame-style={frameMeta?.key ?? ""}
				aria-hidden="true"
				style={sharedStyle}
			>
				{inner}
			</span>
		);
	}

	return (
		<span
			className={sharedClass}
			data-has-frame={hasFrame ? "true" : "false"}
			data-frame-style={frameMeta?.key ?? ""}
			role="img"
			aria-label={name || "Ảnh đại diện"}
			style={sharedStyle}
		>
			{inner}
		</span>
	);
}
