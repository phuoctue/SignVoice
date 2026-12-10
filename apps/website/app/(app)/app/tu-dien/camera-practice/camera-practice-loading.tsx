"use client";
import { useT } from "../../../../../lib/i18n/client";

export function CameraPracticeLoading() {
	const t = useT("learningStudy");
	return (
		<section className="study-panel" role="status" aria-label={t("preparingCameraPractice")}>
			<span className="app-skeleton-line app-skeleton-title" />
			<span className="app-skeleton-line app-skeleton-mid" />
		</section>
	);
}
