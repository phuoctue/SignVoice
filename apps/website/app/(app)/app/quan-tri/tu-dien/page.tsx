"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AdminResourceWorkspace } from "../admin-resource-workspace";

const allowedStatuses = new Set(["PUBLISHED", "ARCHIVED"]);

function AdminDictionaryContent() {
	const raw = (useSearchParams().get("status") ?? "").trim().toUpperCase();
	const initialStatus = allowedStatuses.has(raw) ? raw : "";
	return (
		<AdminResourceWorkspace
			key={initialStatus}
			resource="dictionary"
			initialStatus={initialStatus}
		/>
	);
}

export default function AdminDictionaryPage() {
	return (
		<Suspense fallback={null}>
			<AdminDictionaryContent />
		</Suspense>
	);
}
