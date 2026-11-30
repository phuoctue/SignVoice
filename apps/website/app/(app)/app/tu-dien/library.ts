import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../lib/auth-session.ts";

export const libraryPageSize = 20;
export const favoritesPageSize = 100;
// shortcut: scan up to 5,000 favorites, switch to a membership endpoint if more are needed.
export const maxFavoritesPages = 50;
export const videoMediaPattern = /^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.mp4$/;
const objectIdPattern = /^[a-f\d]{24}$/i;
const priorityTopicPattern = /giao tiếp|gia đình|cảm xúc|đời sống/i;

export type LibraryTopic = {
	id: string;
	name: string;
	slug: string;
};

export type LibraryEntry = {
	cameraExempt?: boolean;
	id: string;
	word: string;
	categoryName: string;
	definition: string;
	usageExample: string;
	contentSource?: "AI_DRAFT" | "HUMAN";
	notes?: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
};

export type LibraryPage = {
	items: LibraryEntry[];
	total: number;
	pages: number;
};

export type LibrarySort = "" | "word_asc" | "word_desc";

export function isObjectId(value: unknown): value is string {
	return typeof value === "string" && objectIdPattern.test(value);
}

export function decodeCategories(value: unknown): LibraryTopic[] | undefined {
	if (!Array.isArray(value)) return;
	const topics: LibraryTopic[] = [];
	for (const raw of value) {
		const item = record(raw);
		if (
			!item ||
			!isObjectId(item._id) ||
			typeof item.name !== "string" ||
			!item.name.trim()
		) {
			return;
		}
		if (item.wordCount === 0) continue;
		topics.push({
			id: item._id.toLowerCase(),
			name: item.name,
			slug: typeof item.slug === "string" ? item.slug : "",
		});
	}
	return topics;
}

export function decodeLibraryEntry(
	value: unknown,
	fallbackCategory = "Ký hiệu công khai",
): LibraryEntry | undefined {
	const item = record(value);
	if (!item || !isObjectId(item._id) || typeof item.word !== "string") return;
	const category = record(item.categoryId);
	const categoryName =
		typeof category?.name === "string" && category.name.trim()
			? category.name
			: fallbackCategory;
	const imagePaths = Array.isArray(item.imageUrls)
		? item.imageUrls.flatMap((image: unknown) => managedMedia(image, picture) ?? [])
		: [];
	const contentSource =
		item.contentSource === "AI_DRAFT" || item.contentSource === "HUMAN"
			? item.contentSource
			: undefined;
	return {
		id: item._id.toLowerCase(),
		word: item.word,
		cameraExempt: item.cameraExempt === true,
		categoryName,
		definition: typeof item.definition === "string" ? item.definition : "",
		usageExample: typeof item.usageExample === "string" ? item.usageExample : "",
		...(contentSource ? { contentSource } : {}),
		...(typeof item.notes === "string" ? { notes: item.notes } : {}),
		...(managedMedia(item.videoUrl, videoMediaPattern)
			? { videoPath: managedMedia(item.videoUrl, videoMediaPattern) }
			: {}),
		...(managedMedia(item.thumbnailUrl, picture)
			? { posterPath: managedMedia(item.thumbnailUrl, picture) }
			: {}),
		imagePaths,
	};
}

export function decodeLibraryDetail(
	payload: unknown,
	fallbackCategory = "Danh mục",
): LibraryEntry | undefined {
	const root = record(payload);
	if (root?.success !== true) return;
	return decodeLibraryEntry(root.data, fallbackCategory);
}

export function decodeLibraryPage(payload: unknown): LibraryPage | undefined {
	const root = record(payload);
	if (root?.success !== true || !Array.isArray(root.data)) return;
	const pagination = record(root.pagination);
	const total = pagination?.total;
	if (typeof total !== "number" || !Number.isFinite(total) || total < 0) return;
	const items: LibraryEntry[] = [];
	for (const raw of root.data) {
		const entry = decodeLibraryEntry(raw);
		if (!entry) return;
		items.push(entry);
	}
	const safeTotal = Math.trunc(total);
	return {
		items,
		total: safeTotal,
		pages: Math.max(1, Math.ceil(safeTotal / libraryPageSize)),
	};
}

export function decodeFavoriteBatch(
	value: unknown,
): { ids: Set<string>; count: number } | undefined {
	if (!Array.isArray(value)) return;
	const ids = new Set<string>();
	for (const raw of value) {
		const item = record(raw);
		if (!item) return;
		const entryId =
			typeof item.entryId === "string"
				? item.entryId
				: typeof record(item.entry)?._id === "string"
					? (record(item.entry)?._id as string)
					: undefined;
		if (isObjectId(entryId)) ids.add(entryId.toLowerCase());
	}
	return { ids, count: value.length };
}

export function decodeFavoriteIds(value: unknown): Set<string> | undefined {
	return decodeFavoriteBatch(value)?.ids;
}

export function decodeFavoriteEntries(value: unknown): LibraryEntry[] | undefined {
	if (!Array.isArray(value)) return;
	const items: LibraryEntry[] = [];
	for (const raw of value) {
		const entry = decodeLibraryEntry(record(raw)?.entry);
		if (!entry) return;
		items.push(entry);
	}
	return items;
}

export function decodeSignNote(value: unknown): string | undefined {
	const item = record(value);
	if (!item) return;
	return typeof item.text === "string" ? item.text : "";
}

export function prioritizeTopicChips(topics: readonly LibraryTopic[]): LibraryTopic[] {
	return [...topics]
		.sort((a, b) => {
			const rankA = priorityTopicPattern.test(a.name) ? 0 : 1;
			const rankB = priorityTopicPattern.test(b.name) ? 0 : 1;
			return rankA - rankB;
		})
		.slice(0, 5);
}

export function paginationNumbers(page: number, pages: number): number[] {
	const numbers = new Set<number>([1, page, pages]);
	if (page > 2) numbers.add(page - 1);
	if (page < pages - 1) numbers.add(page + 1);
	return [...numbers].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
}

export function buildDictionaryApiUrl({
	page,
	search,
	categoryId,
	sort,
}: {
	page: number;
	search: string;
	categoryId?: string;
	sort: LibrarySort;
}): string {
	const params = new URLSearchParams({
		limit: String(libraryPageSize),
		skip: String(Math.max(0, page - 1) * libraryPageSize),
	});
	const trimmed = search.trim();
	if (trimmed) params.set("search", trimmed.slice(0, 200));
	if (categoryId && isObjectId(categoryId)) params.set("categoryId", categoryId.toLowerCase());
	if (sort === "word_asc" || sort === "word_desc") params.set("sort", sort);
	return `/api/v1/dictionary?${params.toString()}`;
}
