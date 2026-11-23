"use client";

import { use } from "react";
import { StaffWorkspace } from "../../staff-workspace";

export default function StaffUserDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = use(params);
	return <StaffWorkspace resource="users" id={id} />;
}
