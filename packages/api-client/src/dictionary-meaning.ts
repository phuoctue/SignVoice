export type MeaningEnSource = "AI_DRAFT" | "EDITOR" | "IMPORT";
export type MeaningEnStatus = "DRAFT" | "APPROVED";
export type MeaningEnInput = {
	text: string;
	source: MeaningEnSource;
	status: MeaningEnStatus;
};
export type MeaningEn = MeaningEnInput & {
	updatedAt: string;
	updatedBy?: string;
};

export const vslDisclaimer = {
	en: "Vietnamese Sign Language (VSL) signs may differ from ASL, BSL or other countries' sign languages.",
	vi: "Ký hiệu trong SignVoice là Ngôn ngữ ký hiệu Việt Nam (VSL), có thể khác với ký hiệu của các nước khác.",
} as const;

export function validateMeaningText(text: string): string | undefined {
	return !text.trim() ||
		text.trim().length > 300 ||
		/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|&(?:#x?[\da-f]+|[a-z]+);/iu.test(text)
		? "Nghĩa tiếng Anh cần 1–300 ký tự văn bản thuần, không HTML hoặc ký tự điều khiển."
		: undefined;
}

export function decodeMeaningEn(value: unknown): MeaningEn | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value))
		return undefined;
	const row = value as Record<string, unknown>;
	if (
		typeof row.text !== "string" ||
		validateMeaningText(row.text) ||
		!["AI_DRAFT", "EDITOR", "IMPORT"].includes(String(row.source)) ||
		!["DRAFT", "APPROVED"].includes(String(row.status)) ||
		typeof row.updatedAt !== "string" ||
		!Number.isFinite(Date.parse(row.updatedAt))
	)
		return undefined;
	return {
		text: row.text,
		source: row.source as MeaningEnSource,
		status: row.status as MeaningEnStatus,
		updatedAt: row.updatedAt,
		...(typeof row.updatedBy === "string" ? { updatedBy: row.updatedBy } : {}),
	};
}

/** Learning views accept approved meanings without reviewer identity. */
export function decodeLearningMeaningEn(value: unknown): MeaningEn | undefined {
	const meaning = decodeMeaningEn(value);
	if (meaning?.status !== "APPROVED") return undefined;
	return {text: meaning.text, source: meaning.source, status: meaning.status, updatedAt: meaning.updatedAt};
}
