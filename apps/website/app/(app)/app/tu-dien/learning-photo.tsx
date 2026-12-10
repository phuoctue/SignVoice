"use client";

import { useState } from "react";
import { useT } from "../../../../lib/i18n/client";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";

export function LearningPhoto({
	src,
	word,
	cover = false,
	className,
}: {
	src?: string;
	word: string;
	cover?: boolean;
	className?: string;
}) {
	const t = useT("learningStudy");
	const [failedSource, setFailedSource] = useState<string>();
	const frameClass = className ?? (cover ? "learn-topic-cover" : "learn-word-photo");
	return (
		<span className={frameClass}>
			{src && src !== failedSource ? (
				// biome-ignore lint/performance/noImgElement: Express serves the decoded managed media.
				<img src={src} alt={t("signPhotoAlt", { word })} width={160} height={190} loading="lazy" decoding="async" onError={() => setFailedSource(src)} />
			) : (
				<MaterialIcon name="sign_language" className="size-8" />
			)}
		</span>
	);
}
