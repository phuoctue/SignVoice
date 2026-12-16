"use client";

import { LearningStudyMessages } from "../../../../../../components/learning-study-messages";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import { isObjectId } from "../../library";
import SentenceUnitScreen from "../../chu-de/[id]/cau/sentence-unit-screen";

function SentenceReviewContent() {
	const search = useSearchParams();
	const fromTodayReview = search.get("source") === "today";
	const initialUnitId = search.get("unit") ?? undefined;
	const initialContentVersion = search.has("version") ? Number(search.get("version")) : undefined;
	const rawAssignmentId = search.get("assignmentId");
	const assignmentId = rawAssignmentId && isObjectId(rawAssignmentId) ? rawAssignmentId.toLowerCase() : undefined;
	return (
		<SentenceUnitScreen
			reviewOnly
			fromTodayReview={fromTodayReview}
			initialUnitId={initialUnitId}
			initialContentVersion={initialContentVersion}
			assignmentId={assignmentId}
		/>
	);
}

export default function SentenceReviewPage() {
	const { t } = useReviewCopy();
	return (
		<Suspense fallback={<p role="status">{t("sentenceReviewLoading")}</p>}>
			<LearningStudyMessages><SentenceReviewContent /></LearningStudyMessages>
		</Suspense>
	);
}
