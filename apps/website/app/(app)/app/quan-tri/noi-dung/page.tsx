"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StaffWorkspace } from "../staff-workspace";

const filters: Record<string, string> = {
	pending: "DRAFT",
	published: "PUBLISHED",
};

function StaffContentListContent() {
	const filter = useSearchParams().get("filter") ?? "";
	return (
		<StaffWorkspace
			key={filter}
			resource="content"
			initialStatus={filters[filter]}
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
