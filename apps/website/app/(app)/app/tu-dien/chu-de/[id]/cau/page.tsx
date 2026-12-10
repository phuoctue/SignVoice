"use client";
import {Suspense} from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AppLink } from "../../../../../../../components/app-link";
import { Button } from "../../../../../../../components/ui-app/button";
import { isObjectId } from "../../../library";
import SentenceUnitScreen from "./sentence-unit-screen";
function TopicSentencesContent() {
	const params = useParams<{ id: string }>();
	const search = useSearchParams();
	const reviewOnly = search.get("review") === "1";
	const initialUnitId = search.get("unit") ?? undefined;
	const initialContentVersion = search.has("version") ? Number(search.get("version")) : undefined;
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="sentence-page">
				<section className="sentence-panel sentence-empty" role="alert">
					<ShieldAlert size={36} aria-hidden="true" />
					<h1>Không tìm thấy chủ đề</h1>
					<p>Đường dẫn bài học câu không hợp lệ.</p>
					<Button className="sentence-action-btn" asChild>
						<AppLink href="/app/tu-dien">Về trang Từ điển</AppLink>
					</Button>
				</section>
			</div>
		);
	}
	const topicId = params.id.toLowerCase();
	return (
		<SentenceUnitScreen
			key={`${topicId}:${reviewOnly}:${initialUnitId}:${initialContentVersion}`}
			topicId={topicId}
			reviewOnly={reviewOnly}
			initialUnitId={initialUnitId}
			initialContentVersion={initialContentVersion}
		/>
	);
}

export default function TopicSentencesPage() {
 return <Suspense fallback={<p role="status">Đang tải bài học câu…</p>}><TopicSentencesContent /></Suspense>;
}
