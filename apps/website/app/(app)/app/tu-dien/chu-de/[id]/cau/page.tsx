"use client";
import {Suspense} from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AppLink } from "../../../../../../../components/app-link";
import { Button } from "../../../../../../../components/ui-app/button";
import { useT } from "../../../../../../../lib/i18n/client";
import { isObjectId } from "../../../library";
import SentenceUnitScreen from "./sentence-unit-screen";
function TopicSentencesContent() {
	const t = useT("learningStudy");
	const params = useParams<{ id: string }>();
	const search = useSearchParams();
	const reviewOnly = search.get("review") === "1";
	const initialUnitId = search.get("unit") ?? undefined;
	const initialContentVersion = search.has("version") ? Number(search.get("version")) : undefined;
	const rawAssignmentId = search.get("assignmentId");
	const assignmentId = rawAssignmentId && isObjectId(rawAssignmentId) ? rawAssignmentId.toLowerCase() : undefined;
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="sentence-page">
				<section className="sentence-panel sentence-empty" role="alert">
					<ShieldAlert size={36} aria-hidden="true" />
					<h1>{t("topicNotFound")}</h1>
					<p>{t("thisSentenceLessonLinkIsn")}</p>
					<Button className="sentence-action-btn" asChild>
						<AppLink href="/app/tu-dien">{t("backToDictionary")}</AppLink>
					</Button>
				</section>
			</div>
		);
	}
	const topicId = params.id.toLowerCase();
	return (
		<SentenceUnitScreen
			key={`${topicId}:${reviewOnly}:${initialUnitId}:${initialContentVersion}:${assignmentId ?? ""}`}
			topicId={topicId}
			reviewOnly={reviewOnly}
			initialUnitId={initialUnitId}
			initialContentVersion={initialContentVersion}
			assignmentId={assignmentId}
		/>
	);
}

export default function TopicSentencesPage() {
 const t = useT("learningStudy");
 return <Suspense fallback={<p role="status">{t("loadingSentenceLesson")}</p>}><TopicSentencesContent /></Suspense>;
}
