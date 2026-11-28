import { boilerplateDefinition, splitEntryNotes } from "./dictionary-query.ts";
import { shortSourceLabel } from "./sign-source.ts";

const qipedcSourcePattern = /\bQIPEDC\b|Từ điển trong dataset do người vận hành cung cấp/iu;

/**
 * Returns a clean learner-facing definition, or "" when the value is empty
 * or matches the auto-generated dataset placeholder boilerplate.
 */
export function usableDefinition(def?: string | null): string {
	if (typeof def !== "string") return "";
	const trimmed = def.trim();
	if (!trimmed || boilerplateDefinition.test(trimmed)) return "";
	return trimmed;
}

export type SplitLearningSource = {
	note: string;
	source: string;
};

/**
 * Splits learner guidance notes from dataset attribution metadata.
 * `source` contains only short "Nguồn: ..." line(s) with no URLs or technical hashes.
 */
export function splitSource(notes?: string | null): SplitLearningSource {
	if (typeof notes !== "string" || !notes.trim()) {
		return { note: "", source: "" };
	}
	const { guidance } = splitEntryNotes(notes);
	const source = shortSourceLabel(notes);
	return {
		note: guidance?.trim() ?? "",
		source,
	};
}

type LearningSourceInput =
	| string
	| {
			notes?: string | null;
			attribution?: string | null;
			source?: string | null;
	  }
	| null
	| undefined;

/**
 * Detects whether an entry comes from the QIPEDC dataset whose videos burn
 * the answer label into the top-right corner (requiring a mask in quiz/practice modes).
 */
export function isQipedcSource(entry?: LearningSourceInput): boolean {
	return qipedcSourcePattern.test(learningSourceText(entry));
}

function learningSourceText(entry?: LearningSourceInput): string {
	if (!entry) return "";
	if (typeof entry === "string") return entry.normalize("NFC");
	const combined = [entry.notes, entry.attribution, entry.source]
		.filter((part): part is string => typeof part === "string" && part.length > 0)
		.join("\n");
	return combined.normalize("NFC");
}

export type AnswerMaskKind = "QIPEDC_TOP_RIGHT" | "VIESIGN_BOTTOM_RIGHT";
export type AnswerMask = boolean | AnswerMaskKind | null;

export function answerMaskKindForWord(word: LearningSourceInput): AnswerMask {
	const source = learningSourceText(word);
	if (/\bVieSign-10K\b/iu.test(source)) return "VIESIGN_BOTTOM_RIGHT";
	if (qipedcSourcePattern.test(source)) return "QIPEDC_TOP_RIGHT";
	return !/namwu\/ViSignLanguage|KhangCN\/Video_VSL/iu.test(source);
}

export type AnswerMaskBox = { x: number; y: number; w: number; h: number };
type ColoredAnswerMask = AnswerMaskBox & { color: string };

export const ANSWER_MASK = { x: 0.365, y: 0.055, w: 0.635, h: 0.082 } as const;
// The deeper right-hand region covers the second line while leaving space over the signer.
const QIPEDC_MASKS = [
	{ ...ANSWER_MASK, color: "rgb(31, 111, 139)" },
	{ ...{ x: 0.60, y: 0.137, w: 0.40, h: 0.05 }, color: "rgb(31, 111, 139)" },
];
const VIESIGN_MASKS = [
	{ x: 0.48, y: 0.79, w: 0.12, h: 0.117, color: "rgb(25, 73, 157)" },
	{ x: 0.6, y: 0.78, w: 0.38, h: 0.132, color: "rgb(25, 73, 157)" },
];
const UNKNOWN_SOURCE_MASKS = [...QIPEDC_MASKS, ...VIESIGN_MASKS];

export function answerMaskRectsForKind(mask: AnswerMask, legacyBox?: AnswerMaskBox): readonly ColoredAnswerMask[] {
	if (mask === "QIPEDC_TOP_RIGHT") return QIPEDC_MASKS;
	if (mask === "VIESIGN_BOTTOM_RIGHT") return VIESIGN_MASKS;
	if (!mask) return [];
	return legacyBox ? [{ ...legacyBox, color: QIPEDC_MASKS[0].color }, QIPEDC_MASKS[1], ...VIESIGN_MASKS] : UNKNOWN_SOURCE_MASKS;
}

export function answerMaskRects(word: LearningSourceInput): readonly ColoredAnswerMask[] {
	return answerMaskRectsForKind(answerMaskKindForWord(word));
}
