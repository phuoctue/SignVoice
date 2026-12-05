export const contentReportReasons = {
	INCORRECT_CONTENT: "Nội dung chưa chính xác",
	INCORRECT_VIDEO: "Video ký hiệu chưa chính xác",
	INAPPROPRIATE: "Nội dung không phù hợp",
	OTHER: "Lý do khác",
} as const;
export const contentReportStatuses = {
	OPEN: "Chưa xử lý",
	IN_REVIEW: "Đang xử lý",
	RESOLVED: "Đã xử lý",
	REJECTED: "Bỏ qua",
} as const;
export function readReportQuery(params: Pick<URLSearchParams, 'get'>) {
  const status = params.get('status');
  const page = Number(params.get('page'));
  return {
    status: status === '' || (status && Object.hasOwn(contentReportStatuses, status)) ? status : 'OPEN',
    search: (params.get('search') ?? '').slice(0, 100),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}
export function reportReturnUrl(current: string, query: {status: string; search: string; page: number}) {
  const url = new URL(current, 'http://localhost');
  url.searchParams.set('status', query.status);
  url.searchParams.set('search', query.search);
  url.searchParams.set('page', String(query.page));
  return url.pathname + url.search;
}
export type ContentReport = {
	_id: string;
	entryId: string;
	entryTitle: string;
	entryDeleted: boolean;
	reason: keyof typeof contentReportReasons;
	description: string;
	status: keyof typeof contentReportStatuses;
	reporter: { displayName: string };
	handlerName: string | null;
	handledAt: string | null;
	resolutionNote: string;
};
export function decodeContentReports(
	raw: unknown,
): { items: ContentReport[]; total: number } | undefined {
	if (
		!raw ||
		typeof raw !== "object" ||
		!("items" in raw) ||
		!Array.isArray(raw.items) ||
		!("total" in raw) ||
		typeof raw.total !== "number"
	)
		return;
	if (
		!raw.items.every(
			(item) =>
				item &&
				typeof item._id === "string" &&
				typeof item.entryId === "string" &&
				typeof item.entryTitle === "string" &&
				typeof item.entryDeleted === "boolean" &&
				Object.hasOwn(contentReportReasons, item.reason) &&
				Object.hasOwn(contentReportStatuses, item.status) &&
				typeof item.description === "string" &&
				typeof item.reporter?.displayName === "string" &&
				typeof item.resolutionNote === "string",
		)
	)
		return;
	return { items: raw.items, total: raw.total };
}
