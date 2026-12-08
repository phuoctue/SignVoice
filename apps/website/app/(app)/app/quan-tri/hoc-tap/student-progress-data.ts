import type { ApiPath } from "../../../../../lib/app-session.ts";

export type WordStage = "LEARNING" | "REVIEW" | "REMEMBERED";
export type StudentWord = {
	entryId: string;
	word: string;
	stage: WordStage | null;
	reviewStep: number;
	nextReviewAt: string | null;
};
export type StudentWords = {
	items: StudentWord[];
	page: number;
	limit: number;
	total: number;
};
export type StudentWordPatch = {
	stage: WordStage;
	reviewStep: number;
	nextReviewAt: string | null;
};
export type StudentReset = {
	scope: "ALL" | "TOPIC";
	topicId?: string;
	includeRewards: boolean;
	confirmEmail: string;
};
export type StudentResetResult = {
	backupId: string;
	counts: Record<string, number>;
};
export const wordStages: WordStage[] = ["LEARNING", "REVIEW", "REMEMBERED"];
export const stageLabels = {
	LEARNING: "Đang học",
	REVIEW: "Ôn tập",
	REMEMBERED: "Đã nhớ",
};
export function canManageStudent(
	auth: { role: string; permissions: string[] } | null,
) {
	return auth?.role === "ADMIN";
}
export function canConfirmReset(
	email: string | null,
	typed: string,
	busy: boolean,
) {
	return !busy && !!email && email === typed;
}
export function studentPath(userId: string, suffix: string): ApiPath {
	return `/api/v1/admin/learning/students/${encodeURIComponent(userId.trim())}/${suffix}`;
}
function record(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}
export function studentResponse(value: unknown) {
	const root = record(value);
	return record(root?.data) ?? root;
}
export function decodeStudentWords(value: unknown): StudentWords | undefined {
	const data = studentResponse(value);
	if (
		!data ||
		!Array.isArray(data.items) ||
		!Number.isInteger(data.total) ||
		Number(data.total) < 0 ||
		!Number.isInteger(data.page) ||
		Number(data.page) < 1 ||
		!Number.isInteger(data.limit) ||
		Number(data.limit) < 1
	)
		return;
	const items: StudentWord[] = [];
	for (const raw of data.items) {
		const row = record(raw);
		if (
			!row ||
			typeof row.entryId !== "string" ||
			typeof row.word !== "string" ||
			(row.stage !== null && !wordStages.includes(row.stage as WordStage))
		)
			return;
		items.push({
			entryId: row.entryId,
			word: row.word,
			stage: row.stage as WordStage | null,
			reviewStep: typeof row.reviewStep === "number" ? row.reviewStep : 0,
			nextReviewAt:
				typeof row.nextReviewAt === "string" ? row.nextReviewAt : null,
		});
	}
	return {
		items,
		total: Number(data.total),
		page: Number(data.page),
		limit: Number(data.limit),
	};
}
export function wordPatch(
	stage: WordStage,
	step: string,
	date: string,
): StudentWordPatch {
	const reviewStep = Number(step),
		instant = date ? new Date(date) : null;
	if (
		!wordStages.includes(stage) ||
		!Number.isInteger(reviewStep) ||
		reviewStep < 0 ||
		reviewStep > 4 ||
		(instant && Number.isNaN(+instant))
	)
		throw new Error("Kiểm tra trạng thái, bước ôn (0–4) và lịch ôn.");
	return { stage, reviewStep, nextReviewAt: instant?.toISOString() ?? null };
}
export function localReviewDate(value: string | null) {
	if (!value) return "";
	const date = new Date(value);
	return new Date(+date - date.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 16);
}
