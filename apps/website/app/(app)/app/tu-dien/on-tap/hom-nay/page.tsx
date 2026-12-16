"use client";

import { Suspense } from "react";
import { TodayReviewScreen } from "./today-review";

export default function TodayReviewPage() {
	return (
		<Suspense fallback={null}>
			<TodayReviewScreen />
		</Suspense>
	);
}
