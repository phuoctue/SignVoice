"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import SentenceUnitScreen from "../../chu-de/[id]/cau/sentence-unit-screen";

function SentenceReviewContent() {
	const fromTodayReview = useSearchParams().get("source") === "today";
	return <SentenceUnitScreen reviewOnly fromTodayReview={fromTodayReview} />;
}

export default function SentenceReviewPage() {
	return (
		<Suspense fallback={<p role="status">Đang tải bài ôn tập câu…</p>}>
			<SentenceReviewContent />
		</Suspense>
	);
}
