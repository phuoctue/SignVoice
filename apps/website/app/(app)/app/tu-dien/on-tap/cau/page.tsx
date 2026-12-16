"use client";

import { ArrowLeft } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppLink } from "../../../../../../components/app-link";
import { LearningStudyMessages } from "../../../../../../components/learning-study-messages";
import { todayReviewRoute } from "../../../../../../lib/app-routes";
import { useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import SentenceUnitScreen from "../../chu-de/[id]/cau/sentence-unit-screen";
import { isObjectId } from "../../library";
import { CombinedReviewSession } from "../hom-nay/combined-review-session";
import { useRouter } from "../../../../../../lib/i18n/app-navigation";
import "../camera-review.css";
import "../review-quiz.css";

function SentenceReviewContent() {
	const search = useSearchParams();
	const router = useRouter();
	const { t } = useReviewCopy();
	const fromTodayReview = search.get("source") === "today";
	const initialUnitId = search.get("unit") ?? undefined;
	const initialContentVersion = search.has("version") ? Number(search.get("version")) : undefined;
	const rawAssignmentId = search.get("assignmentId");
	const assignmentId = rawAssignmentId && isObjectId(rawAssignmentId) ? rawAssignmentId.toLowerCase() : undefined;

	// Homework assignments still open the assignment-scoped sentence unit view.
	if (assignmentId) {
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

	// Regular learner sentence review uses camera/self-check sentence signing (zero multiple choice or tile arrangement).
	return (
		<div
			className="app-learning-hub review-quiz-page sentence-panel"
			data-testid="camera-sentence-review-page"
		>
			<div className="review-topbar">
				<AppLink href={todayReviewRoute.next} className="review-back-link">
					<ArrowLeft size={18} aria-hidden="true" />
					{t("qBackToday")}
				</AppLink>
			</div>
			<CombinedReviewSession
				mode="sentences_only"
				minutes={15}
				onExit={() => {
					router.push(todayReviewRoute.next);
				}}
			/>
		</div>
	);
}

export default function SentenceReviewPage() {
	const { t } = useReviewCopy();
	return (
		<Suspense fallback={<p role="status">{t("sentenceReviewLoading")}</p>}>
			<LearningStudyMessages>
				<SentenceReviewContent />
			</LearningStudyMessages>
		</Suspense>
	);
}
