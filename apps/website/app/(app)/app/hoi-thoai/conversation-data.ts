import { leftoverCopy } from "../../../../lib/i18n/leftover-copy.ts";
import type { Locale } from "../../../../lib/i18n/types.ts";
import type { MaterialIconName } from "../../../../components/ui-app/material-icon";
import { record } from "../../../../lib/auth-session.ts";
import { lazyDateFormat } from "../../../../lib/lazy-date-format.ts";

export type ConversationDirection = "SIGN_TO_SPEECH" | "SPEECH_TO_TEXT" | "TEXT";
export type ConversationFilter = "ALL" | ConversationDirection | "FAVORITE";
export type ConversationSortColumn = "content" | "direction" | "createdAt";

export type ConversationItem = {
	id: string;
	content: string;
	direction: ConversationDirection;
	label: string;
	icon: MaterialIconName;
	favorite: boolean;
	createdAt: Date;
	shortContent: string;
	relativeTime: string;
	tableTime: string;
};

export type ConversationPage = {
	items: ConversationItem[];
	total: number;
	page: number;
	pages: number;
};

export const conversationPageSizes = [10, 20, 50] as const;
const objectIdPattern = /^[a-f\d]{24}$/i;

const dayMonthFormat = lazyDateFormat({
	day: "2-digit",
	month: "2-digit",
});

const fullDateFormat = lazyDateFormat({
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
});

const timeFormat = lazyDateFormat({
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

export function getConversationFilters(locale: Locale = "vi") {
const c = leftoverCopy("conversation", locale);
const filters: readonly {
	id: ConversationFilter;
	label: string;
}[] = [
	{ id: "ALL", label: c("all") },
	{ id: "SIGN_TO_SPEECH", label: c("sign") },
	{ id: "SPEECH_TO_TEXT", label: c("speech") },
	{ id: "TEXT", label: c("text") },
	{ id: "FAVORITE", label: c("favorite") },
 ];
return filters;
}
export const conversationFilters = getConversationFilters();

export function isConversationId(value: unknown): value is string {
	return typeof value === "string" && objectIdPattern.test(value);
}

export function directionMeta(direction: unknown, locale: Locale = "vi"): {
	direction: ConversationDirection;
	label: string;
	icon: MaterialIconName;
} {
  const c = leftoverCopy("conversation", locale);
	if (direction === "SIGN_TO_SPEECH") {
		return {
			direction: "SIGN_TO_SPEECH",
			label: c("signSpeech"),
			icon: "back_hand_outlined",
		};
	}
	if (direction === "SPEECH_TO_TEXT") {
		return {
			direction: "SPEECH_TO_TEXT",
			label: c("speechSign"),
			icon: "mic_none",
		};
	}
	return {
		direction: "TEXT",
		label: c("text"),
		icon: "text_fields",
	};
}

export function formatRelativeConversationTime(
	createdAt: Date,
	nowMs = Date.now(),
  locale: Locale = "vi",
): string {
  const c = leftoverCopy("conversation", locale);
	if (nowMs - createdAt.getTime() < 60_000) return c("justNow");
	return `${timeFormat(locale).format(createdAt)} • ${dayMonthFormat(locale).format(createdAt)}`;
}

export function formatTableConversationTime(createdAt: Date, locale: Locale = "vi"): string {
	return `${fullDateFormat(locale).format(createdAt)} ${timeFormat(locale).format(createdAt)}`;
}

export function formatShortConversationContent(content: string, locale: Locale = "vi"): string {
  const c = leftoverCopy("conversation", locale);
	return Array.from(content.trim()).length < 4
		? c("shortConversation", { content: content })
		: content;
}

export function decodeConversation(
	value: unknown,
	nowMs = Date.now(),
  locale: Locale = "vi",
): ConversationItem | undefined {
	const item = record(value);
	if (
		!item ||
		!isConversationId(item._id) ||
		typeof item.content !== "string" ||
		typeof item.createdAt !== "string"
	) {
		return;
	}
	const timestamp = Date.parse(item.createdAt);
	if (!Number.isFinite(timestamp)) return;
	const createdAt = new Date(timestamp);
	const meta = directionMeta(item.direction, locale);
	return {
		id: item._id.toLowerCase(),
		content: item.content,
		direction: meta.direction,
		label: meta.label,
		icon: meta.icon,
		favorite: item.favorite === true,
		createdAt,
		shortContent: formatShortConversationContent(item.content, locale),
		relativeTime: formatRelativeConversationTime(createdAt, nowMs, locale),
		tableTime: formatTableConversationTime(createdAt, locale),
	};
}

export function decodeConversationPage(
	value: unknown,
	nowMs = Date.now(),
  locale: Locale = "vi",
): ConversationPage | undefined {
	const data = record(value);
	if (!data || !Array.isArray(data.items)) return;
	const items: ConversationItem[] = [];
	for (const raw of data.items) {
		const decoded = decodeConversation(raw, nowMs, locale);
		if (!decoded) return;
		items.push(decoded);
	}
	const rawTotal = data.total;
	const total =
		typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal >= 0
			? Math.trunc(rawTotal)
			: items.length;
	const rawPage = data.page;
	const page =
		typeof rawPage === "number" && Number.isFinite(rawPage) && rawPage >= 1
			? Math.trunc(rawPage)
			: 1;
	const rawPages = data.pages;
	const pages =
		typeof rawPages === "number" && Number.isFinite(rawPages) && rawPages >= 1
			? Math.min(1_000_000, Math.trunc(rawPages))
			: 1;
	return { items, total, page, pages };
}

export function normalizeConversationSearch(value: string): string {
	return Array.from(value.trim()).slice(0, 200).join("");
}

export function buildConversationsUrl({
	page = 1,
	limit = 20,
	search = "",
	filter = "ALL",
}: {
	page?: number;
	limit?: number;
	search?: string;
	filter?: ConversationFilter;
}): `/api/v1/conversations?${string}` {
	const safePage = Math.max(1, Math.min(100_000, Math.trunc(page)));
	const safeLimit = conversationPageSizes.includes(
		limit as (typeof conversationPageSizes)[number],
	)
		? limit
		: 20;
	const params = new URLSearchParams({
		page: String(safePage),
		limit: String(safeLimit),
	});
	const normalizedSearch = normalizeConversationSearch(search);
	if (normalizedSearch) params.set("search", normalizedSearch);
	if (
		filter === "SIGN_TO_SPEECH" ||
		filter === "SPEECH_TO_TEXT" ||
		filter === "TEXT"
	) {
		params.set("direction", filter);
	} else if (filter === "FAVORITE") {
		params.set("favorite", "true");
	}
	return `/api/v1/conversations?${params.toString()}`;
}

export function sortConversationsPage(
	items: readonly ConversationItem[],
	column: ConversationSortColumn,
	ascending: boolean,
): ConversationItem[] {
	return [...items].sort((a, b) => {
		const order =
			column === "content"
				? a.content.localeCompare(b.content, "vi")
				: column === "direction"
					? a.label.localeCompare(b.label, "vi")
					: a.createdAt.getTime() - b.createdAt.getTime();
		return ascending ? order : -order;
	});
}
