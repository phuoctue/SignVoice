"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StaffWorkspace } from "../staff-workspace";

function StaffContentListContent() {
	const searchParams = useSearchParams();
	const filter = searchParams.get("filter");
	return (
		<StaffWorkspace
			resource="content"
			initialFilterPending={filter === "pending"}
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
