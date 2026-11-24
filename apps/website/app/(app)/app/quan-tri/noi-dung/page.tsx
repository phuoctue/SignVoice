"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AdminResourceWorkspace } from "../admin-resource-workspace";

const filters: Record<string, string> = {
	published: "PUBLISHED",
	archived: "ARCHIVED",
};

function StaffContentListContent() {
	const params = useSearchParams();
	const filter = (params.get("filter") ?? "").trim().toLowerCase();
	const initialStatus = filters[filter] ?? "";
	return (
		<AdminResourceWorkspace
			key={initialStatus}
			resource="dictionary"
			initialStatus={initialStatus}
		/>
	);
}

export default function StaffContentListPage() {
	return (
		<Suspense fallback={null}>
			<StaffContentListContent />
		</Suspense>
	);
}
