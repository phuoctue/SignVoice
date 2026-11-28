import type { LibraryEntry } from "./library.ts";
import { ANSWER_MASK, type AnswerMaskBox, answerMaskRects, splitSource, usableDefinition } from "../../../../lib/learning-text.ts";

export type StudyWord = LibraryEntry & { stage: "LEARNING" | "REMEMBERED" | "REVIEW"; aliases?: readonly string[]; studyPage?: number };

export type PracticeDirection = "WORD_TO_VIDEO" | "VIDEO_TO_MEANING";
export type PracticeQuestion = {
	target: StudyWord;
	choices: StudyWord[];
	direction: PracticeDirection;
	correctIndex: number;
};
export type PracticeResult = { entryId: string; correct: boolean; attempts: number; direction: PracticeDirection };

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

function hashSeed(value: string) {
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
	return hash >>> 0;
}

function seededRandom(seed: number) {
	let state = seed >>> 0;
	return () => {
		state += 0x6d2b79f5;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffle<T>(values: readonly T[], random: () => number): T[] {
	const result = [...values];
	for (let index = result.length - 1; index > 0; index -= 1) {
		const other = Math.floor(random() * (index + 1));
		[result[index], result[other]] = [result[other], result[index]];
	}
	return result;
}

function normalizeWord(value: string) {
	return value.normalize("NFC").toLocaleLowerCase("vi").replace(/[_\s]+/gu, " ").trim();
}

function practiceLabels(word: StudyWord) {
	return [word.word, ...(word.aliases ?? [])].map(normalizeWord).filter(Boolean);
}

function pickDistractors(candidates: readonly StudyWord[], used: readonly StudyWord[]): StudyWord[] | undefined {
	if (used.length === 4) return used.slice(1);
	const labels = new Set(used.flatMap(practiceLabels));
	for (let index = 0; index <= candidates.length - (4 - used.length); index += 1) {
		const candidate = candidates[index];
		if (used.some((word) => word.videoPath === candidate.videoPath) || practiceLabels(candidate).some((label) => labels.has(label))) continue;
		const selected = pickDistractors(candidates.slice(index + 1), [...used, candidate]);
		if (selected) return selected;
	}
}

function distractorRank(target: StudyWord, candidate: StudyWord) {
	const left = normalizeWord(target.word);
	const right = normalizeWord(candidate.word);
	const firstTokenMatch = left.split(/\s+/u)[0] === right.split(/\s+/u)[0];
	return Number(firstTokenMatch) * 100 - Math.abs(left.length - right.length);
}

function rankedShuffle(target: StudyWord, candidates: readonly StudyWord[], random: () => number) {
	const groups = new Map<number, StudyWord[]>();
	for (const candidate of candidates) {
		const rank = distractorRank(target, candidate);
		groups.set(rank, [...(groups.get(rank) ?? []), candidate]);
	}
	return [...groups.keys()].sort((a, b) => b - a).flatMap((rank) => shuffle(groups.get(rank) ?? [], random));
}

/** Build a deterministic, full-coverage set; callers provide their user/date/topic/page seed. */
export function generatePracticeQuestions(
	pageWords: readonly StudyWord[],
	seed: string,
	previousWords: readonly StudyWord[] = [],
	priorIncorrectIds: readonly string[] = [],
): PracticeQuestion[] {
	const targets = pageWords.filter((word) => word.videoPath);
	const byId = new Map([...previousWords, ...pageWords].filter((word) => word.videoPath).map((word) => [word.id, word]));
	const allCandidates = [...byId.values()];
	if (new Set(allCandidates.map((word) => word.videoPath)).size < 4) return [];
	const random = seededRandom(hashSeed(seed));
	const pageIds = new Set(pageWords.map(({ id }) => id));
	const missedIds = new Set(priorIncorrectIds);
	const missedReview =
		missedIds.size > 0
			? shuffle(
					allCandidates.filter((word) => !pageIds.has(word.id) && missedIds.has(word.id)),
					random,
				)
			: [];
	const rememberedReview = shuffle(
		allCandidates.filter((word) => word.stage !== "LEARNING" && !pageIds.has(word.id) && !missedIds.has(word.id)),
		random,
	);
	const reviewTargets = [...missedReview, ...rememberedReview].slice(0, 3);
	const pageTargets =
		missedIds.size > 0
			? [
					...shuffle(
						targets.filter((word) => missedIds.has(word.id)),
						random,
					),
					...shuffle(
						targets.filter((word) => !missedIds.has(word.id)),
						random,
					),
				]
			: shuffle(targets, random);
	const scheduled: StudyWord[] = [];
	for (let index = 0; index < pageTargets.length; index += 1) {
		scheduled.push(pageTargets[index]);
		if (reviewTargets[index]) scheduled.push(reviewTargets[index]);
	}
	scheduled.push(...reviewTargets.slice(pageTargets.length));
	const questions: PracticeQuestion[] = [];
	for (const target of scheduled) {
		const preferred = rankedShuffle(target, allCandidates.filter((candidate) => pageIds.has(candidate.id)), random);
		const mixed = rankedShuffle(target, allCandidates.filter((candidate) => !pageIds.has(candidate.id)), random);
		const distractors = pickDistractors([...preferred, ...mixed], [target]);
		if (!distractors) continue;
		const choices = shuffle([target, ...distractors], random);
		const sharedVideo = allCandidates.some((candidate) => candidate.id !== target.id && candidate.videoPath === target.videoPath);
		questions.push({
			target,
			choices,
			direction: questions.length % 2 === 0 || sharedVideo ? "WORD_TO_VIDEO" : "VIDEO_TO_MEANING",
			correctIndex: choices.findIndex((choice) => choice.id === target.id),
		});
	}
	return questions.some(({ target }) => pageIds.has(target.id)) ? questions : [];
}

/** Keep missed questions at the end of the current pass, preserving the retry count. */
export function retryIncorrectQuestions(questions: readonly PracticeQuestion[], incorrectIds: readonly string[]) {
	const incorrect = new Set(incorrectIds);
	return [...questions.filter((question) => !incorrect.has(question.target.id)), ...questions.filter((question) => incorrect.has(question.target.id))];
}

export type PracticeWordResult = {
	entryId: string;
	correctFirstTry: boolean;
	attempts: number;
	remembered: boolean;
	results: PracticeResult[];
};
export type PracticeSummary = { score: number; total: number; words: PracticeWordResult[]; payload: PracticeResult[] };

/** Produce UI scoring and the worker LEARN-D POST body without changing its contract. */
export function summarizePracticeResults(results: readonly PracticeResult[]): PracticeSummary {
	const grouped = new Map<string, PracticeResult[]>();
	for (const result of results) grouped.set(result.entryId, [...(grouped.get(result.entryId) ?? []), result]);
	const words = [...grouped].map(([entryId, attempts]) => {
		const count = attempts.reduce((total, result) => total + result.attempts, 0);
		const correctFirstTry = attempts.every((result) => result.correct && result.attempts === 1);
		return { entryId, correctFirstTry, attempts: count, remembered: correctFirstTry, results: attempts };
	});
	return { score: words.filter((word) => word.correctFirstTry).length, total: words.length, words, payload: words.flatMap((word) => word.results) };
}

/** Stable easy-first ordering; missing metadata keeps the original order. */
export function sortStudyWordsByDifficulty<T extends StudyWord & { difficulty?: string; duration?: number; videoDuration?: number }>(words: readonly T[]): T[] {
	const rank: Record<string, number> = { BEGINNER: 0, EASY: 0, INTERMEDIATE: 1, MEDIUM: 1, ADVANCED: 2, HARD: 2 };
	return words.map((word, index) => ({ word, index })).sort((a, b) =>
		(rank[a.word.difficulty ?? ""] ?? 3) - (rank[b.word.difficulty ?? ""] ?? 3)
		|| (a.word.videoDuration ?? a.word.duration ?? Number.POSITIVE_INFINITY) - (b.word.videoDuration ?? b.word.duration ?? Number.POSITIVE_INFINITY)
		|| a.index - b.index,
	).map(({ word }) => word);
}

export function studyQuestions(words: readonly StudyWord[]) {
  const videos = words.filter((word) => word.videoPath);
  // One video cannot represent two different choices in the same question.
  const unique = videos.filter((word, index) => videos.findIndex((other) => other.videoPath === word.videoPath) === index);
  if (unique.length < 2) return [];
  return unique.slice(0, 5).map((target, index) => {
    const others = unique.filter((word) => word.id !== target.id).slice(0, 3);
    const choices = [...others];
    choices.splice((index + 1) % (others.length + 1), 0, target);
    return { target, choices };
  });
}

export function firstStudyWord(words: readonly StudyWord[]) {
  return words.find((word) => word.stage === "LEARNING")?.id ?? words[0]?.id ?? "";
}

export function isStudyWordOpen(words: readonly StudyWord[], index: number) {
  return index >= 0 && index < words.length && (words[index].stage !== "LEARNING" || words.slice(0, index).every((word) => word.stage !== "LEARNING"));
}

export function isWordSeen(word: Pick<StudyWord, "id" | "stage">, seenIds: ReadonlySet<string>) {
  return word.stage !== "LEARNING" || seenIds.has(word.id);
}

export function isLessonUnlocked(words: readonly StudyWord[], index: number, seenIds: ReadonlySet<string>) {
  return index >= 0 && index < words.length
    && (isWordSeen(words[index], seenIds) || words.slice(0, index).every((word) => isWordSeen(word, seenIds)));
}

export function firstUnseenWord(words: readonly StudyWord[], seenIds: ReadonlySet<string>) {
  return words.find((word) => !isWordSeen(word, seenIds))?.id ?? words[0]?.id ?? "";
}

export function nextLessonButtonLabel({ isLastOnPage, hasPractice, hasNextPage }: {
  isLastOnPage: boolean;
  hasPractice: boolean;
  hasNextPage: boolean;
}) {
  if (!isLastOnPage) return "Bài tiếp theo";
  if (hasPractice) return "Sang luyện tập";
  if (hasNextPage) return "Sang trang kế";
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

export function makePracticeSeed({ accountId, date, topicId, page, attempt = 0 }: {
  accountId: string | null | undefined;
  date: string;
  topicId: string;
  page: number;
  attempt?: number;
}) {
  return `${accountId || "anon"}|${date}|${topicId}|${page}|${attempt}`;
}

export function createPracticeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `prac_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
  }
  return `prac_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function lessonCopy(word: StudyWord) {
	const meaning = usableDefinition(word.definition);
	const example = word.usageExample.trim();
	const frames = word.imagePaths.slice(0, 5);
	const source = splitSource(word.notes).source || undefined;
	return {
		...(meaning && { meaning }), ...(example && { example }), frames, ...(source && { source }),
		// The existing TSX caller is replaced in the follow-up UI task.
		...(meaning && { objective: meaning }), ...(example && { application: example }),
		steps: [] as Array<{ title: string; text: string }>,
	};
}
