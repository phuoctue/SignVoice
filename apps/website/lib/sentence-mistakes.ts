import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import { record } from "./auth-session.ts";
import { type ReviewCopy, viCopy } from "./i18n/learning-review.ts";
import type { SessionRequest, MistakePagination } from "./learning-mistakes.ts";

export type SentenceMistakeItem = {
	unitId: string;
	topicId: string | null;
	title: string;
	topicName: string;
	exerciseTypes: string[];
	contentVersion: number;
	available: boolean;
	unavailableReason: string | null;
	resolved: boolean;
	attempts: number;
	misses: number;
	lastWrongAt: string;
	lastReviewedAt: string;
};
export type SentenceMistakesData = {
	items: SentenceMistakeItem[];
	windowDays: number;
	counts: {
		total: number;
		unresolved: number;
		resolved: number;
		unavailable: number;
	};
	pagination: MistakePagination;
};
export const sentenceMistakeUnavailableMessage = viCopy.t("smUnavailableDefault");
const integer = (v: unknown, min = 0): v is number =>
	typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const isoDate = (v: unknown): v is string =>
	typeof v === "string" &&
	/^\d{4}-\d\d-\d\dT/.test(v) &&
	Number.isFinite(Date.parse(v));
export function decodeSentenceMistakes(
	value: unknown,
): SentenceMistakesData | undefined {
	const data = record(value),
		counts = record(data?.counts),
		pagination = record(data?.pagination);
	if (
		data?.windowDays !== 7 ||
		!Array.isArray(data.items) ||
		!counts ||
		!pagination
	)
		return undefined;
	if (
		!["total", "resolved", "unresolved", "unavailable"].every((k) =>
			integer(counts[k]),
		) ||
		counts.total !== (counts.resolved as number) + (counts.unresolved as number)
	)
		return undefined;
	if (
		!integer(pagination.page, 1) ||
		pagination.page > 10000 ||
		!integer(pagination.pageSize, 1) ||
		pagination.pageSize > 50 ||
		!integer(pagination.total) ||
		pagination.total !==
			(counts.total as number) + (counts.unavailable as number) ||
		pagination.totalPages !==
			Math.ceil(pagination.total / pagination.pageSize) ||
		data.items.length > pagination.pageSize
	)
		return undefined;
	for (const value of data.items) {
		const row = record(value);
		if (
			!row ||
			!isObjectId(row.unitId) ||
			(row.topicId !== null && !isObjectId(row.topicId)) ||
			typeof row.title !== "string" ||
			typeof row.topicName !== "string" ||
			!Array.isArray(row.exerciseTypes) ||
			row.exerciseTypes.length === 0 ||
			new Set(row.exerciseTypes).size !== row.exerciseTypes.length ||
			!row.exerciseTypes.every((type) =>
				["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"].includes(type),
			) ||
			!integer(row.contentVersion, 1) ||
			typeof row.available !== "boolean" ||
			typeof row.resolved !== "boolean" ||
			!integer(row.attempts, 1) ||
			!integer(row.misses, 1) ||
			row.misses > row.attempts ||
			!isoDate(row.lastWrongAt) ||
			!isoDate(row.lastReviewedAt)
		)
			return undefined;
		if (
			row.available
				? row.unavailableReason !== null || row.topicId === null
				: ![
						"VERSION_CHANGED",
						"CONTENT_UNAVAILABLE",
						"PROGRESS_RESET",
					].includes(String(row.unavailableReason))
		)
			return undefined;
	}
	return data as unknown as SentenceMistakesData;
}
export function fetchSentenceMistakes(
	request: SessionRequest,
	page = 1,
	signal?: AbortSignal,
) {
	return request(
		`/api/v1/learning/mistakes/sentences?page=${page}&pageSize=20`,
		decodeSentenceMistakes,
		{ signal },
	);
}
export function sentenceMistakeHref(
	item: Pick<
		SentenceMistakeItem,
		"available" | "topicId" | "unitId" | "contentVersion"
	>,
) {
	if (
		!item.available ||
		!isObjectId(item.topicId) ||
		!isObjectId(item.unitId) ||
		!integer(item.contentVersion, 1)
	)
		return undefined;
	return `/app/tu-dien/chu-de/${item.topicId}/cau?unit=${item.unitId}&version=${item.contentVersion}`;
}
export function sentenceMistakeTarget(
	units: readonly { id: string; contentVersion: number }[],
	unitId: string,
	version: number,
) {
	const unit = units.find(
		(u) => u.id === unitId && u.contentVersion === version,
	);
	if (!unit) throw new Error(sentenceMistakeUnavailableMessage);
	return unit.id;
}
export function sentenceUnavailableReason(reason: string | null, copy: ReviewCopy = viCopy) {
	return reason === "VERSION_CHANGED"
		? copy.t("smReasonChanged")
		: reason === "PROGRESS_RESET"
			? copy.t("smReasonReset")
			: copy.t("smReasonArchived");
}

export function sentenceMistakeExerciseLabel(types: readonly string[], copy: ReviewCopy = viCopy) {
	return [
		types.includes("WATCH_AND_PICK_MEANING") ? copy.t("smKindHint") : "",
		types.includes("ARRANGE_SIGNS") ? copy.t("smKindArrange") : "",
	]
		.filter(Boolean)
		.join(" · ");
}
