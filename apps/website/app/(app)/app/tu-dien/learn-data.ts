import { record } from "../../../../lib/auth-session.ts";
import { type CameraPolicy, type CameraStatus, decodeSignTemplate } from "../../../../lib/camera-practice-api.ts";
import { decodeLibraryEntry, isObjectId } from "./library.ts";
import {
	firstLessonForPolicy,
	isLessonUnlockedForPolicy,
	type StudyWord,
} from "./study-model.ts";

export function count(value: unknown) {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function text(value: unknown) {
	return typeof value === "string" ? value : "";
}

export function pagination(value: unknown) {
	const page = record(value);
	return { page: count(page?.page) || 1, pageSize: count(page?.pageSize) || 20, pages: count(page?.pages) || 1, total: count(page?.total) };
}

export function summary(value: unknown) {
	const data = record(value);
	return {
		learning: count(data?.learning),
		remembered: count(data?.remembered),
		review: count(data?.review),
		total: count(data?.total),
	};
}

export function decodeStudying(value: unknown) {
	const data = record(value);
	if (!Array.isArray(data?.items)) return;
	const items = data.items.flatMap((item: unknown) => {
		const row = record(item);
		const topic = record(row?.topic);
		if (!isObjectId(topic?._id) || typeof topic.name !== "string") return [];
		return [{ id: topic._id, name: topic.name, summary: summary(row?.summary) }];
	});
	if (data.items.length && !items.length) return;
	return { items, summary: summary(data.summary), ...pagination(data.pagination) };
}

export const stageLabels = { ALL: "Tất cả", LEARNING: "Đang học", REMEMBERED: "Đã nhớ", REVIEW: "Cần ôn" } as const;
export type Stage = keyof typeof stageLabels;

export function topicPageUrl(
	id: string,
	page: number,
	stage: Stage = "ALL",
	assignmentId?: string,
): `/api/v1/${string}` {
	const suffix = assignmentId && isObjectId(assignmentId) ? `&assignmentId=${assignmentId.toLowerCase()}` : "";
	return `/api/v1/learning/topics/${id}?page=${page}&stage=${stage}&inlineThumbs=0${suffix}`;
}

export function decodeTopic(value: unknown) {
	const data = record(value);
	const topic = record(data?.topic);
	if (!isObjectId(topic?._id) || typeof topic.name !== "string" || !Array.isArray(data?.items)) return;
	const items = data.items.flatMap((item: unknown) => {
		const entry = decodeLibraryEntry(item, topic.name as string);
		if (!entry) return [];
		const raw = record(item);
		const stage = raw?.stage;
		const aliases = Array.isArray(raw?.aliases) ? raw.aliases.filter((alias): alias is string => typeof alias === "string") : [];
		const cameraStatus: CameraStatus =
			raw?.cameraStatus === "PASSED" || raw?.cameraStatus === "BYPASSED" || raw?.cameraStatus === "NOT_APPLICABLE" ? raw.cameraStatus : "NONE";
		const unlocked = typeof raw?.unlocked === "boolean" ? raw.unlocked : undefined;
		const signTemplate = raw?.signTemplate !== undefined ? decodeSignTemplate(raw.signTemplate) : null;
		return [
			{
				...entry,
				aliases,
				studyPage: count(raw?.studyPage) || undefined,
				stage: stage === "REMEMBERED" || stage === "REVIEW" ? stage : "LEARNING",
				cameraStatus,
				...(unlocked !== undefined ? { unlocked } : {}),
				signTemplate,
				cameraExempt: raw?.cameraExempt === true,
			} as const,
		];
	});
	if (data.items.length && !items.length) return;
	const rawResumePage = data.resumePage;
	const resumePage =
		typeof rawResumePage === "number" && Number.isSafeInteger(rawResumePage) && rawResumePage >= 1
			? rawResumePage
			: rawResumePage === null
				? null
				: undefined;
	return {
		items,
		name: topic.name,
		learners: count(topic.learnerCount),
		enrolled: data.enrolled === true,
		summary: summary(data.summary),
		...pagination(data.pagination),
		resumePage,
	};
}

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

function normalizedAccountId(accountId: string | null | undefined) {
	return accountId || "anon";
}

function validIdString(value: unknown): value is string {
	return typeof value === "string" && value.length > 0 && value.length <= 64;
}

export type StudyPosition = {
	accountId: string;
	page: number;
	wordId: string;
	pageSize?: number;
	pending?: boolean;
};

export function studyPositionKey(accountId: string | null | undefined, topicId: string) {
	return `signvoice.study.position.v1:${normalizedAccountId(accountId)}:${topicId}`;
}

export function decodeStudyPosition(
	raw: unknown,
	expectedAccountId: string | null | undefined,
): StudyPosition | undefined {
	const data = record(raw);
	if (!data) return undefined;
	const expected = normalizedAccountId(expectedAccountId);
	if (data.accountId !== expected) return undefined;
	if (typeof data.page !== "number" || !Number.isSafeInteger(data.page) || data.page < 1) return undefined;
	if (!validIdString(data.wordId)) return undefined;
	return { accountId: expected, page: data.page, wordId: data.wordId,
		...(data.pending === true ? {pending: true} : {}),
		...(typeof data.pageSize === 'number' && Number.isSafeInteger(data.pageSize) && data.pageSize > 0 ? {pageSize: data.pageSize} : {}) };
}

export function readStudyPosition(
	key: string,
	expectedAccountId: string | null | undefined,
	storage?: StorageReader,
): StudyPosition | undefined {
	const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
	if (!store) return undefined;
	try {
		return decodeStudyPosition(JSON.parse(store.getItem(key) ?? "null"), expectedAccountId);
	} catch {
		return undefined;
	}
}

export function writeStudyPosition(key: string, position: StudyPosition, storage?: StorageWriter) {
	const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
	if (!store) return;
	try {
		store.setItem(key, JSON.stringify(position));
	} catch {
		// Best-effort when storage is restricted.
	}
}

export type ResumeDecision =
	| { action: "select"; wordId: string }
	| { action: "redirect"; page: number };

type StudyPage = { items: readonly {id: string}[]; pages: number; pageSize: number; total: number };

export async function locateStudyPosition<T extends StudyPage>(
	position: { wordId?: string; legacyPage?: number },
	page: number,
	topic: T,
	loadPage: (page: number) => Promise<T>,
	locateWord?: (wordId: string) => Promise<{page: number; entryId: string | null}>,
): Promise<{ page: number; topic: T; wordId: string } | undefined> {
	if (position.wordId) {
		const local = topic.items.find((item) => item.id === position.wordId);
		if (local) return { page, topic, wordId: local.id };
		if (!locateWord) return;
		const location = await locateWord(position.wordId);
		if (location.entryId !== position.wordId) return;
		const candidate = location.page === page ? topic : await loadPage(location.page);
		return candidate.items.some(item => item.id === position.wordId)
			? {page: location.page, topic: candidate, wordId: position.wordId} : undefined;
	}
	const legacyPage = position.legacyPage;
	if (!Number.isSafeInteger(legacyPage) || !legacyPage || legacyPage < 1 || legacyPage > 10000) return;
	// Page-only legacy links refer to ten-word pages; word-ID links take priority.
	const ordinal = (legacyPage - 1) * 10;
	if (ordinal >= topic.total || topic.pageSize < 1) return;
	const targetPage = Math.floor(ordinal / topic.pageSize) + 1;
	const target = targetPage === page ? topic : await loadPage(targetPage);
	const word = target.items[ordinal % topic.pageSize];
	return word ? { page: targetPage, topic: target, wordId: word.id } : undefined;
}

export function resolveResumeTarget({
	items,
	page,
	pages,
	resumePage,
	savedPosition,
	seenIds,
	requiredForProgress = false,
	cameraPolicy,
}: {
	items: readonly StudyWord[];
	page: number;
	pages: number;
	resumePage: number | null | undefined;
	savedPosition?: StudyPosition;
	seenIds: ReadonlySet<string>;
	requiredForProgress?: boolean;
	cameraPolicy?: Pick<CameraPolicy, "allowedTemplateStatuses">;
}): ResumeDecision {
	const fallbackPage =
		typeof resumePage === "number" && Number.isSafeInteger(resumePage) && resumePage >= 1 && resumePage <= pages
			? resumePage
			: 1;

	if (savedPosition) {
		const savedIndex = items.findIndex((item) => item.id === savedPosition.wordId);
		if (savedIndex >= 0 && isLessonUnlockedForPolicy(items, savedIndex, seenIds, requiredForProgress, cameraPolicy)) {
			return { action: "select", wordId: savedPosition.wordId };
		}
		if (fallbackPage !== page) {
			return { action: "redirect", page: fallbackPage };
		}
		return { action: "select", wordId: firstLessonForPolicy(items, seenIds, requiredForProgress, cameraPolicy) };
	}

	if (typeof resumePage === "number" && Number.isSafeInteger(resumePage) && resumePage >= 1 && resumePage <= pages && resumePage !== page) {
		return { action: "redirect", page: resumePage };
	}

	return { action: "select", wordId: firstLessonForPolicy(items, seenIds, requiredForProgress, cameraPolicy) };
}
