import type { LibraryEntry } from "./library.ts";
import {
	type CameraPolicy,
	type CameraStatus,
	DEFAULT_CAMERA_POLICY,
	isSignTemplateAvailable,
	type SignTemplateRef,
} from "../../../../lib/camera-practice-api.ts";
import { ANSWER_MASK, type AnswerMaskBox, answerMaskRects, splitSource, usableDefinition } from "../../../../lib/learning-text.ts";

export type { CameraStatus, SignTemplateRef };
export type StudyWord = LibraryEntry & {
	stage: "LEARNING" | "REMEMBERED" | "REVIEW";
	aliases?: readonly string[];
	studyPage?: number;
	cameraStatus?: CameraStatus;
	cameraExempt?: boolean;
	unlocked?: boolean;
	signTemplate?: SignTemplateRef | null;
};

export { ANSWER_MASK };
export type { AnswerMaskBox };
export type VideoMaskRect = { left: number; top: number; width: number; height: number };

/**
 * Computes the pixel rectangle of a normalized overlay box on top of the actual
 * rendered video frame (accounting for letterboxing/pillarboxing from object-fit).
 */
export function computeVideoMaskRect(
	box: { left: number; top: number; width: number; height: number },
	media: { width: number; height: number },
	mask: AnswerMaskBox = ANSWER_MASK,
	objectFit = "contain",
): VideoMaskRect | null {
	if (box.width <= 0 || box.height <= 0) return null;
	const mediaRatio = media.width > 0 && media.height > 0 ? media.width / media.height : 16 / 9;
	const boxRatio = box.width / box.height;
	let renderW = box.width;
	let renderH = box.height;
	let offsetX = 0;
	let offsetY = 0;

	if (objectFit === "fill") {
		// Media fills the entire element box.
	} else if (objectFit === "cover") {
		if (boxRatio > mediaRatio) {
			renderW = box.width;
			renderH = box.width / mediaRatio;
			offsetY = (box.height - renderH) / 2;
		} else {
			renderH = box.height;
			renderW = box.height * mediaRatio;
			offsetX = (box.width - renderW) / 2;
		}
	} else if (boxRatio > mediaRatio) {
		renderH = box.height;
		renderW = box.height * mediaRatio;
		offsetX = (box.width - renderW) / 2;
	} else {
		renderW = box.width;
		renderH = box.width / mediaRatio;
		offsetY = (box.height - renderH) / 2;
	}

	const rawLeft = box.left + offsetX + renderW * mask.x;
	const rawTop = box.top + offsetY + renderH * mask.y;
	const rawRight = rawLeft + renderW * mask.w;
	const rawBottom = rawTop + renderH * mask.h;

	const left = Math.max(box.left, Math.floor(rawLeft));
	const top = Math.max(box.top, Math.floor(rawTop));
	const right = Math.min(box.left + box.width, Math.ceil(rawRight));
	const bottom = Math.min(box.top + box.height, Math.ceil(rawBottom));

	return {
		left,
		top,
		width: Math.max(0, right - left),
		height: Math.max(0, bottom - top),
	};
}

export function needsAnswerMask(word: Pick<StudyWord, "notes">) {
	return answerMaskRects(word).length > 0;
}

export function isWordSeen(word: Pick<StudyWord, "id" | "stage">, seenIds: ReadonlySet<string>) {
	return word.stage !== "LEARNING" || seenIds.has(word.id);
}

/** Watching is confirmed before entering camera practice; camera never marks a word remembered. */
export function lessonPhase(
	word: Pick<StudyWord, "id" | "stage" | "cameraStatus" | "cameraExempt" | "signTemplate">,
	seenIds: ReadonlySet<string>,
	policy: Pick<CameraPolicy, "allowedTemplateStatuses"> = DEFAULT_CAMERA_POLICY,
): "WATCH" | "PRACTICE" | "CLEARED" {
	if (!isWordSeen(word, seenIds)) return "WATCH";
	return isWordCameraCleared(word, policy) ? "CLEARED" : "PRACTICE";
}

/** Whether a word has a real camera practice step (has available template and is not exempt). */
export function hasCameraPracticeStep(
	word: Pick<StudyWord, "signTemplate" | "cameraExempt">,
	policy: Pick<CameraPolicy, "allowedTemplateStatuses"> = DEFAULT_CAMERA_POLICY,
): boolean {
	if (word.cameraExempt === true) return false;
	return isSignTemplateAvailable(word.signTemplate, policy.allowedTemplateStatuses);
}

/**
 * Single policy-aware camera-clear rule:
 * - Exempt words are cleared.
 * - Available templates need PASSED or NOT_APPLICABLE from the server; the latter clears progression only.
 * - Stage REMEMBERED/REVIEW alone and legacy ACCESSIBILITY rows are never camera passes.
 * - Non-exempt words without an available template are cleared by PASSED or NO_TEMPLATE BYPASSED.
 */
export function isWordCameraCleared(
	word: Pick<StudyWord, "cameraStatus" | "cameraExempt" | "signTemplate"> & Partial<Pick<StudyWord, "stage">>,
	policy: Pick<CameraPolicy, "allowedTemplateStatuses"> = DEFAULT_CAMERA_POLICY,
): boolean {
	if (word.cameraExempt === true) return true;
	if (word.cameraStatus === "PASSED" || word.cameraStatus === "NOT_APPLICABLE") return true;
	if (hasCameraPracticeStep(word, policy)) return false;
	// No camera path: existing remembered/review progress stays valid (backend needs no camera receipt).
	return word.cameraStatus === "BYPASSED" || word.stage === "REMEMBERED" || word.stage === "REVIEW";
}

export function isLessonUnlocked(words: readonly StudyWord[], index: number, seenIds: ReadonlySet<string>) {
	return (
		index >= 0 &&
		index < words.length &&
		(isWordSeen(words[index], seenIds) || words.slice(0, index).every((word) => isWordSeen(word, seenIds)))
	);
}

/**
 * Policy-aware sequential unlock check.
 * - When requiredForProgress is false, preserves legacy local seen-based flow.
 * - When requiredForProgress is true, honors the server `unlocked` flag and never unlocks past `unlocked === false`.
 */
export function isLessonUnlockedForPolicy(
	words: readonly StudyWord[],
	index: number,
	seenIds: ReadonlySet<string>,
	requiredForProgress: boolean,
	policy: Pick<CameraPolicy, "allowedTemplateStatuses"> = DEFAULT_CAMERA_POLICY,
): boolean {
	if (index < 0 || index >= words.length) return false;
	if (!requiredForProgress) return isLessonUnlocked(words, index, seenIds);
	const target = words[index];
	if (target.unlocked === true) return true;
	if (target.unlocked === false) return false;
	if (index === 0) return true;
	return (
		isLessonUnlockedForPolicy(words, index - 1, seenIds, true, policy) &&
		isWordCameraCleared(words[index - 1], policy)
	);
}

export function firstUnseenWord(words: readonly StudyWord[], seenIds: ReadonlySet<string>) {
	return words.find((word) => !isWordSeen(word, seenIds))?.id ?? words[0]?.id ?? "";
}

export function firstLessonForPolicy(
	words: readonly StudyWord[],
	seenIds: ReadonlySet<string>,
	requiredForProgress: boolean,
	policy: Pick<CameraPolicy, "allowedTemplateStatuses"> = DEFAULT_CAMERA_POLICY,
): string {
	if (!requiredForProgress) return firstUnseenWord(words, seenIds);
	const nextActive = words.find(
		(word, idx) =>
			isLessonUnlockedForPolicy(words, idx, seenIds, true, policy) &&
			!isWordCameraCleared(word, policy),
	);
	return nextActive?.id ?? words[0]?.id ?? "";
}

export function nextLessonButtonLabel({
	isLastOnPage,
	hasPractice,
	hasNextPage,
}: {
	isLastOnPage: boolean;
	hasPractice: boolean;
	hasNextPage: boolean;
}) {
	if (!isLastOnPage) return "Bài tiếp theo";
	if (hasNextPage) return "Sang trang kế";
	if (hasPractice) return "Sang luyện tập";
	return "Hoàn thành";
}

export function seenStorageKey(accountId: string | null | undefined, topicId: string) {
	return `signvoice.study.seen.v1:${accountId || "anon"}:${topicId}`;
}

export function readSeenIds(storageKey: string): Set<string> {
	try {
		const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
		return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0) : []);
	} catch {
		return new Set();
	}
}

export function lessonCopy(word: StudyWord) {
	const meaning = usableDefinition(word.definition);
	const example = word.usageExample.trim();
	const frames = word.imagePaths.slice(0, 5);
	const source = splitSource(word.notes).source || undefined;
	return {
		...(meaning && { meaning }),
		...(example && { example }),
		frames,
		...(source && { source }),
	};
}
