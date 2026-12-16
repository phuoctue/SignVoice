"use client";

import { picture } from "@signvoice/api-client/featured";
import { CheckCircle2, Heart, Layers, UsersRound } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { topicInitials } from "./learning-hub";

export type TopicPhotoStage = "optimized" | "direct" | "unavailable";

export function nextTopicPhotoStage(stage: TopicPhotoStage, src?: string): TopicPhotoStage {
	return stage === "optimized" && src && picture.test(src) ? "direct" : "unavailable";
}

export function TopicPhoto({
	src,
	title,
	orderIndex,
	completed = false,
	compact = false,
	avatar = false,
}: {
	src?: string;
	title: string;
	orderIndex: number;
	completed?: boolean;
	compact?: boolean;
	avatar?: boolean;
}) {
	const [recovery, setRecovery] = useState<{ src: string; stage: Exclude<TopicPhotoStage, "optimized"> }>();
	const stage: TopicPhotoStage = src && recovery?.src === src ? recovery.stage : "optimized";
	const hasImg = Boolean(src && stage !== "unavailable");
	const direct = stage === "direct";
	const width = avatar ? 48 : compact ? 64 : 92;
	const height = avatar ? 48 : compact ? 76 : 112;
	const tone = Math.max(0, orderIndex - 1) % 6;
	const stepBadge = String(orderIndex).padStart(2, "0");
	const initials = topicInitials(title);
	const AvatarIcon = [Layers, UsersRound, Heart, Layers, UsersRound, Heart][tone];

	return (
		<span
			className={`hub-photo${avatar ? " is-avatar" : compact ? " is-compact" : ""}${hasImg ? "" : " is-placeholder"}${completed ? " is-done" : ""}`}
			data-tone={!hasImg ? String(tone) : undefined}
			data-testid={hasImg ? "topic-card-img-wrap" : "topic-card-placeholder"}
			aria-hidden="true"
		>
			{hasImg && src ? (
				<Image
					key={`${src}:${stage}`}
					src={src}
					unoptimized={direct}
					sizes={direct ? undefined : `${width}px`}
					alt=""
					loading="lazy"
					decoding="async"
					width={width}
					height={height}
					onError={() => setRecovery((prev) => ({
						src,
						stage: nextTopicPhotoStage(prev?.src === src ? prev.stage : "optimized", src) === "direct"
							? "direct"
							: "unavailable",
					}))}
				/>
			) : (
				<span className="hub-photo-placeholder">
					{avatar ? <AvatarIcon size={24} /> : <><span className="hub-photo-step">{completed ? <CheckCircle2 size={15} /> : stepBadge}</span><span className="hub-photo-initials">{initials}</span></>}
				</span>
			)}
		</span>
	);
}
