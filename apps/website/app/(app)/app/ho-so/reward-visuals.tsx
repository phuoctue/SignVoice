"use client";
import { useAppLabel } from "../../../../lib/i18n/app-label";

import { Award } from "lucide-react";
import type { CSSProperties } from "react";
import { AvatarWithFrame } from "../../../../components/avatar-with-frame";
import { useMemberCosmetics } from "../../../../components/reward-cosmetics";
import { useAvatarImage } from "../../../../lib/use-avatar-image";
import {
	badgeSvgSrc,
	resolveRewardTier,
	TIER_META,
	type RewardTier,
} from "./profile-rewards-helpers";

/** Reads the member's equipped cosmetics from Q3's shared rewardEquipment store. */
export function useEquippedCosmetics() {
	return useMemberCosmetics();
}

function BadgeSvgImage({
	src,
	size,
	fallback,
}: {
	src: string;
	size: number;
	fallback: React.ReactNode;
}) {
	const state = useAvatarImage(src);
	if (state.failed) return <>{fallback}</>;
	return (
		// biome-ignore lint/performance/noImgElement: Local badge SVG served from /rewards/badges/.
		<img
			key={state.attempt}
			src={src}
			alt=""
			aria-hidden="true"
			width={size}
			height={size}
			className="a2-badge-svg"
			onError={state.onError}
		/>
	);
}

/**
 * Renders a badge/title icon:
 * - When `icon` matches ^badge-\d\d$, loads `/rewards/badges/<icon>.svg` (with non-latching fallback).
 * - Otherwise renders the fallback glyph/emoji or crisp lucide Award icon inside a tier medallion.
 */
export function RewardBadgeVisual({
	icon,
	tier = "COMMON",
	size = 56,
	className = "",
}: {
	icon?: string;
	tier?: RewardTier;
	size?: number;
	className?: string;
}) {
	const svgUrl = badgeSvgSrc(icon);
	const meta = TIER_META[tier];
	const trimmed = (icon ?? "").trim();
	const fallbackGlyph =
		trimmed && !svgUrl ? (
			<span className="a2-badge-glyph" aria-hidden="true">
				{trimmed}
			</span>
		) : (
			<Award
				size={Math.round(size * 0.5)}
				strokeWidth={1.8}
				aria-hidden="true"
				style={{ color: meta.accent }}
			/>
		);

	return (
		<span
			className={className ? `a2-badge-visual ${className}` : "a2-badge-visual"}
			data-tier={tier}
			aria-hidden="true"
			style={
				{
					"--a2-visual-size": `${size}px`,
					"--a2-tier-accent": meta.accent,
					"--a2-tier-soft": meta.softBg,
					"--a2-tier-border": meta.border,
					"--a2-tier-glow": meta.glow,
				} as CSSProperties
			}
		>
			{svgUrl ? (
				<BadgeSvgImage
					src={svgUrl}
					size={Math.round(size * 0.86)}
					fallback={fallbackGlyph}
				/>
			) : (
				fallbackGlyph
			)}
		</span>
	);
}

/** Unified visual renderer for any reward kind (badge, title, avatar frame, avatar picture, voucher). */
export function RewardVisual({
	kind,
	icon,
	frameStyle,
	avatarKey,
	name,
	tier,
	size = 64,
	userInitial = "S",
	userAvatarSrc,
}: {
	kind: string;
	icon?: string;
	frameStyle?: string;
	avatarKey?: string;
	name?: string;
	tier?: RewardTier;
	size?: number;
	userInitial?: string;
	userAvatarSrc?: string;
}) {
	const resolvedTier = resolveRewardTier({
		tier,
		avatarKey,
		frameStyle,
		icon,
	});
	if (kind === "AVATAR_FRAME") {
		return (
			<AvatarWithFrame
				avatarSrc={userAvatarSrc}
				initial={userInitial}
				name={name}
				frameStyle={frameStyle}
				size={size}
				decorative
			/>
		);
	}
	if (kind === "AVATAR_PICTURE") {
		return (
			<AvatarWithFrame
				avatarKey={avatarKey}
				name={name}
				size={size}
				decorative
			/>
		);
	}
	return (
		<RewardBadgeVisual icon={icon} tier={resolvedTier} size={size} />
	);
}

export function TierChip({ tier }: { tier: RewardTier }) {
  const label = useAppLabel();
	const meta = TIER_META[tier];
	return (
		<span
			className="a2-tier-chip"
			data-tier={tier}
			style={
				{
					"--a2-tier-accent": meta.accent,
					"--a2-tier-soft": meta.softBg,
					"--a2-tier-border": meta.border,
				} as CSSProperties
			}
		>
			{label(meta.label)}
		</span>
	);
}
