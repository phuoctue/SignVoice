"use client";

import { LearningStudyMessages } from "../../../../../../components/learning-study-messages";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import SentenceUnitScreen from "../../chu-de/[id]/cau/sentence-unit-screen";

function SentenceReviewContent() {
	const fromTodayReview = useSearchParams().get("source") === "today";
	return <SentenceUnitScreen reviewOnly fromTodayReview={fromTodayReview} />;
}

export default function SentenceReviewPage() {
	const { t } = useReviewCopy();
	return (
		<Suspense fallback={<p role="status">{t("sentenceReviewLoading")}</p>}>
			<LearningStudyMessages><SentenceReviewContent /></LearningStudyMessages>
		</Suspense>
	);
}
