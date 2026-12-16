import { managedMedia, picture } from "@signvoice/api-client/featured";
import {decodeMeaningEn, type MeaningEn} from "@signvoice/api-client/dictionary-meaning";
export {vslDisclaimer} from "@signvoice/api-client/dictionary-meaning";
import { record } from "../../../../lib/auth-session.ts";
import {decodeCaptionRegion, type CaptionRegion} from '../../../../lib/presentation-captions.ts';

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

export type CategoryTreeNode = {
	id: string;
	name: string;
	slug: string;
	description?: string;
	imagePath?: string;
	sortOrder: number;
	wordCount: number;
	parentId?: string;
};

export type LibraryEntry = {
	captionRegion?: CaptionRegion;
	cameraExempt?: boolean;
	id: string;
	word: string;
	categoryId?: string;
	categoryName: string;
	definition: string;
  meaningEn?: MeaningEn;
	usageExample: string;
	learningGoal?: string;
	socialUse?: string;
	instructionText?: string;
	contentSource?: "AI_DRAFT" | "HUMAN";
	reviewStatus?: "UNREVIEWED" | "CHANGES_REQUESTED" | "APPROVED" | "NEEDS_EXPERT_REVIEW";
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

/**
 * Decodes GET /api/v1/categories including 0-word parent categories, parentId, and sortOrder.
 */
export function decodeCategoryTreeNodes(value: unknown): CategoryTreeNode[] | undefined {
	if (!Array.isArray(value)) return;
	const nodes: CategoryTreeNode[] = [];
	for (const raw of value) {
		const item = record(raw);
		if (!item || !isObjectId(item._id) || typeof item.name !== "string" || !item.name.trim()) {
			return;
		}
		const parentRaw =
			typeof item.parentId === "string"
				? item.parentId
				: typeof record(item.parentId)?._id === "string"
					? (record(item.parentId)?._id as string)
					: undefined;
		const parentId = parentRaw && isObjectId(parentRaw) ? parentRaw.toLowerCase() : undefined;
		const sortOrder =
			typeof item.sortOrder === "number" && Number.isFinite(item.sortOrder) ? item.sortOrder : 0;
		const wordCount =
			typeof item.wordCount === "number" && Number.isSafeInteger(item.wordCount) && item.wordCount >= 0
				? item.wordCount
				: 0;
		const description =
			typeof item.description === "string" && item.description.trim()
				? item.description.trim()
				: undefined;
		const imagePath = managedMedia(item.imageUrl, picture);
		nodes.push({
			id: item._id.toLowerCase(),
			name: item.name.trim(),
			slug: typeof item.slug === "string" ? item.slug : "",
			sortOrder,
			wordCount,
			...(parentId ? { parentId } : {}),
			...(description ? { description } : {}),
			...(imagePath ? { imagePath } : {}),
		});
	}
	return nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));
}

export function decodeLibraryEntry(
	value: unknown,
	fallbackCategory = "Ký hiệu công khai",
): LibraryEntry | undefined {
	const item = record(value);
	if (!item || !isObjectId(item._id) || typeof item.word !== "string") return;
	const category = record(item.categoryId);
	const rawCategoryId =
		typeof item.categoryId === "string"
			? item.categoryId
			: typeof category?._id === "string"
				? category._id
				: undefined;
	const categoryId = isObjectId(rawCategoryId) ? rawCategoryId.toLowerCase() : undefined;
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
		...(decodeCaptionRegion(item.captionRegion) ? {captionRegion: decodeCaptionRegion(item.captionRegion)} : {}),
		cameraExempt: item.cameraExempt === true,
		...(categoryId ? { categoryId } : {}),
		categoryName,
		definition: typeof item.definition === "string" ? item.definition : "",
    meaningEn: decodeMeaningEn(item.meaningEn),
		usageExample: typeof item.usageExample === "string" ? item.usageExample : "",
		...(typeof item.learningGoal === "string" && item.learningGoal.trim() ? {learningGoal: item.learningGoal.trim()} : {}),
		...(typeof item.socialUse === "string" && item.socialUse.trim() ? {socialUse: item.socialUse.trim()} : {}),
		...(typeof item.instructionText === "string" && item.instructionText.trim() ? {instructionText: item.instructionText.trim()} : {}),
		...(contentSource ? { contentSource } : {}),
		...(item.reviewStatus === "UNREVIEWED" || item.reviewStatus === "CHANGES_REQUESTED" || item.reviewStatus === "APPROVED" || item.reviewStatus === "NEEDS_EXPERT_REVIEW" ? { reviewStatus: item.reviewStatus } as const : {}),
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

export function decodeLibraryPage(
	payload: unknown,
	fallbackCategory = "Ký hiệu công khai",
): LibraryPage | undefined {
	const root = record(payload);
	if (root?.success !== true || !Array.isArray(root.data)) return;
	const pagination = record(root.pagination);
	const total = pagination?.total;
	if (typeof total !== "number" || !Number.isFinite(total) || total < 0) return;
	const items: LibraryEntry[] = [];
	for (const raw of root.data) {
		const entry = decodeLibraryEntry(raw, fallbackCategory);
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

export function decodeFavoriteEntries(
	value: unknown,
	fallbackCategory = "Ký hiệu công khai",
): LibraryEntry[] | undefined {
	if (!Array.isArray(value)) return;
	const items: LibraryEntry[] = [];
	for (const raw of value) {
		const entry = decodeLibraryEntry(record(raw)?.entry, fallbackCategory);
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

export type WordDisplayStage = "UNSEEN" | "LEARNING" | "REMEMBERED" | "REVIEW";

/**
 * Splits backend LEARNING into UNSEEN ("Chưa học") vs LEARNING ("Đang học")
 * using existing server progress/cameraStatus plus local seenIds.
 */
export function deriveWordDisplayStage(
	word: {
		id: string;
		stage: "LEARNING" | "REMEMBERED" | "REVIEW";
		cameraStatus?: string;
		displayStage?: WordDisplayStage;
	},
	seenIds: ReadonlySet<string>,
	hasServerProgress = false,
): WordDisplayStage {
	if (word.displayStage) return word.displayStage;
	if (word.stage === "REMEMBERED") return "REMEMBERED";
	if (word.stage === "REVIEW") return "REVIEW";
	if (
		hasServerProgress ||
		seenIds.has(word.id) ||
		word.cameraStatus === "PASSED" ||
		word.cameraStatus === "BYPASSED" || word.cameraStatus === "NOT_APPLICABLE"
	) {
		return "LEARNING";
	}
	return "UNSEEN";
}

export type TopicProgressMeta = {
	progressedIds: Set<string>;
	displayStages: Map<string, WordDisplayStage>;
	unseen?: number;
	nextReviewById: Map<string, string>;
	sortOrder?: number;
	description?: string;
};

/**
 * Extracts optional progress & topic metadata already emitted by GET /api/v1/learning/topics/:id
 * without altering shared learn-data.ts contracts.
 */
export function decodeTopicProgressMeta(value: unknown): TopicProgressMeta {
	const progressedIds = new Set<string>();
	const displayStages = new Map<string, WordDisplayStage>();
	const nextReviewById = new Map<string, string>();
	const data = record(value);
	const rawUnseen = record(data?.summary)?.unseen;
	const unseen = typeof rawUnseen === "number" && Number.isSafeInteger(rawUnseen) && rawUnseen >= 0 ? rawUnseen : undefined;
	const topic = record(data?.topic);
	const sortOrder =
		typeof topic?.sortOrder === "number" && Number.isFinite(topic.sortOrder)
			? topic.sortOrder
			: undefined;
	const description =
		typeof topic?.description === "string" && topic.description.trim()
			? topic.description.trim()
			: undefined;
	if (Array.isArray(data?.items)) {
		for (const raw of data.items) {
			const item = record(raw);
			const id = typeof item?._id === "string" ? item._id.toLowerCase() : "";
			if (!isObjectId(id)) continue;
			if (item?.displayStage === "UNSEEN" || item?.displayStage === "LEARNING" || item?.displayStage === "REMEMBERED" || item?.displayStage === "REVIEW") {
				displayStages.set(id, item.displayStage);
			}
			const progress = record(item?.progress);
			if (progress) {
				progressedIds.add(id);
				if (typeof progress.nextReviewAt === "string" && progress.nextReviewAt) {
					nextReviewById.set(id, progress.nextReviewAt);
				}
			}
		}
	}
	return {
		progressedIds,
		displayStages,
		...(unseen !== undefined ? { unseen } : {}),
		nextReviewById,
		...(sortOrder !== undefined ? { sortOrder } : {}),
		...(description ? { description } : {}),
	};
}

export function normalizeViSearch(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/đ/g, "d")
		.replace(/\s+/g, " ");
}

export function matchesTopicWord(
	word: { word: string; definition: string; aliases?: readonly string[] },
	query: string,
): boolean {
	const needle = normalizeViSearch(query);
	if (!needle) return true;
	if (normalizeViSearch(word.word).includes(needle)) return true;
	if (word.definition && normalizeViSearch(word.definition).includes(needle)) return true;
	if (word.aliases?.some((alias) => normalizeViSearch(alias).includes(needle))) return true;
	return false;
}

export type TopicHierarchy = {
	group: string | null;
	shortTitle: string;
	explicitIndex?: number;
	explicitTotal?: number;
};

const topicFractionPattern = /\s*\((\d{1,3})\s*\/\s*(\d{1,3})\)\s*$/;
const topicDelimiterPattern = /^(.+?)\s*(?:—|–|:|\||\/|\s-\s)\s*(.+)$/;
const topicPartParenPattern = /^(.+?)\s*\(((?:phần|bài|nhóm|mục|chủ đề)\s*\d+|#?\d+)\)\s*$/i;
const topicTrailingNumberPattern = /^(.+?)\s+((?:phần|bài|nhóm|mục)\s*\d+|\d{1,2})$/i;

/**
 * Parses split sub-topic names like "Giao tiếp — Chào hỏi", "Giao tiếp: Phần 2",
 * "Giao tiếp (3/12)", or "Giao tiếp 2" into parent group + concise sub-title.
 */
export function parseTopicHierarchy(rawName: string): TopicHierarchy {
	const trimmed = rawName.trim();
	if (!trimmed) return { group: null, shortTitle: "" };

	let working = trimmed;
	let explicitIndex: number | undefined;
	let explicitTotal: number | undefined;

	const fractionMatch = topicFractionPattern.exec(working);
	if (fractionMatch) {
		const idx = Number.parseInt(fractionMatch[1], 10);
		const total = Number.parseInt(fractionMatch[2], 10);
		if (idx >= 1 && total >= idx) {
			explicitIndex = idx;
			explicitTotal = total;
			working = working.slice(0, fractionMatch.index).trim();
		}
	}

	const delimiterMatch = topicDelimiterPattern.exec(working);
	if (delimiterMatch) {
		const group = delimiterMatch[1].trim();
		const shortTitle = delimiterMatch[2].trim();
		if (group.length >= 2 && shortTitle.length >= 1) {
			return {
				group,
				shortTitle,
				...(explicitIndex !== undefined ? { explicitIndex, explicitTotal } : {}),
			};
		}
	}

	const parenMatch = topicPartParenPattern.exec(working);
	if (parenMatch) {
		const group = parenMatch[1].trim();
		const shortTitle = parenMatch[2].trim();
		if (group.length >= 2) {
			const numMatch = /\d+/.exec(shortTitle);
			const parsedIdx = numMatch ? Number.parseInt(numMatch[0], 10) : undefined;
			return {
				group,
				shortTitle: /^\d+$/.test(shortTitle) ? `Phần ${shortTitle}` : shortTitle,
				...(explicitIndex !== undefined
					? { explicitIndex, explicitTotal }
					: parsedIdx && parsedIdx >= 1
						? { explicitIndex: parsedIdx }
						: {}),
			};
		}
	}

	const trailingMatch = topicTrailingNumberPattern.exec(working);
	if (trailingMatch) {
		const group = trailingMatch[1].trim();
		const suffix = trailingMatch[2].trim();
		if (group.length >= 2) {
			const numMatch = /\d+/.exec(suffix);
			const parsedIdx = numMatch ? Number.parseInt(numMatch[0], 10) : undefined;
			return {
				group,
				shortTitle: /^\d+$/.test(suffix) ? `Phần ${suffix}` : suffix,
				...(explicitIndex !== undefined
					? { explicitIndex, explicitTotal }
					: parsedIdx && parsedIdx >= 1
						? { explicitIndex: parsedIdx }
						: {}),
			};
		}
	}

	if (explicitIndex !== undefined && explicitTotal !== undefined && working.length >= 2) {
		return {
			group: working,
			shortTitle: `Phần ${explicitIndex}`,
			explicitIndex,
			explicitTotal,
		};
	}

	return { group: null, shortTitle: trimmed };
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
