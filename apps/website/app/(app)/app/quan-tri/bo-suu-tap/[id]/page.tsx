"use client";

import { use } from "react";
import { CollectionModerationWorkspace } from "../../collection-moderation-workspace";

export default function AdminCollectionsModerationDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = use(params);
	return <CollectionModerationWorkspace id={id} />;
}
