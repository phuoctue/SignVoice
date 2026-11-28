import { record } from "../../../../lib/auth-session.ts";
import { decodeLibraryEntry, isObjectId } from "./library.ts";
import {
  firstUnseenWord,
  isLessonUnlocked,
  type PracticeDirection,
  type PracticeQuestion,
  type PracticeResult,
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
  return { page: count(page?.page) || 1, pages: count(page?.pages) || 1, total: count(page?.total) };
}

export function summary(value: unknown) {
  const data = record(value);
  return { learning: count(data?.learning), remembered: count(data?.remembered), review: count(data?.review), total: count(data?.total) };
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

export function topicPageUrl(id: string, page: number, stage: Stage = "ALL"): `/api/v1/${string}` {
  return `/api/v1/learning/topics/${id}?page=${page}&stage=${stage}&inlineThumbs=0`;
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
    return [{ ...entry, aliases, studyPage: count(raw?.studyPage) || undefined, stage: stage === "REMEMBERED" || stage === "REVIEW" ? stage : "LEARNING" } as const];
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
    items, name: topic.name, learners: count(topic.learnerCount),
    enrolled: data.enrolled === true, summary: summary(data.summary), ...pagination(data.pagination),
    resumePage,
  };
}

export type PracticeUpdatedWord = {
  entryId: string;
  stage: "LEARNING" | "REMEMBERED" | "REVIEW";
  nextReviewAt: string | null;
  promoted: boolean;
};

export type PracticeSubmitResult = {
  replayed: boolean;
  updated: PracticeUpdatedWord[];
};

export function decodePracticeSubmitResult(value: unknown): PracticeSubmitResult | undefined {
  const data = record(value);
  if (!data || !Array.isArray(data.updated)) return;
  const updated: PracticeUpdatedWord[] = [];
  for (const raw of data.updated) {
    const row = record(raw);
    if (!row || !isObjectId(row.entryId)) return;
    const stage = row.stage === "REMEMBERED" || row.stage === "REVIEW" ? row.stage : "LEARNING";
    updated.push({
      entryId: row.entryId.toLowerCase(),
      stage,
      nextReviewAt: typeof row.nextReviewAt === "string" ? row.nextReviewAt : null,
      promoted: row.promoted === true,
    });
  }
  return { replayed: data.replayed === true, updated };
}

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;
type StorageRemover = Pick<Storage, "removeItem">;

const PRACTICE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_MISSED_IDS = 50;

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
  return { accountId: expected, page: data.page, wordId: data.wordId };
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

export function resolveResumeTarget({
  items,
  page,
  pages,
  resumePage,
  savedPosition,
  seenIds,
}: {
  items: readonly StudyWord[];
  page: number;
  pages: number;
  resumePage: number | null | undefined;
  savedPosition?: StudyPosition;
  seenIds: ReadonlySet<string>;
}): ResumeDecision {
  const fallbackPage =
    typeof resumePage === "number" && Number.isSafeInteger(resumePage) && resumePage >= 1 && resumePage <= pages
      ? resumePage
      : 1;

  if (savedPosition && savedPosition.page === page) {
    const savedIndex = items.findIndex((item) => item.id === savedPosition.wordId);
    if (savedIndex >= 0 && isLessonUnlocked(items, savedIndex, seenIds)) {
      return { action: "select", wordId: savedPosition.wordId };
    }
    if (fallbackPage !== page) {
      return { action: "redirect", page: fallbackPage };
    }
    return { action: "select", wordId: firstUnseenWord(items, seenIds) };
  }

  if (typeof resumePage === "number" && Number.isSafeInteger(resumePage) && resumePage >= 1 && resumePage <= pages && resumePage !== page) {
    return { action: "redirect", page: resumePage };
  }

  return { action: "select", wordId: firstUnseenWord(items, seenIds) };
}

export type SerializedPracticeQuestion = {
  targetId: string;
  choiceIds: string[];
  direction: PracticeDirection;
};

export type PracticeDraft = {
  accountId: string;
  topicId: string;
  page: number;
  practiceId: string;
  seed: string;
  attempt: number;
  dateKey: string;
  queue: SerializedPracticeQuestion[];
  cursor: number;
  selected: string;
  checked: boolean;
  records: PracticeResult[];
  requeuedIds: string[];
  score: number;
};

export type HydratedPracticeDraft = {
  practiceId: string;
  seed: string;
  attempt: number;
  dateKey: string;
  queue: PracticeQuestion[];
  cursor: number;
  selected: string;
  checked: boolean;
  records: Record<string, PracticeResult>;
  requeuedIds: string[];
};

export function practiceDraftKey(accountId: string | null | undefined, topicId: string, page: number) {
  return `signvoice.study.practice.draft.v1:${normalizedAccountId(accountId)}:${topicId}:${page}`;
}

export function decodePracticeDraft(
  raw: unknown,
  expected: { accountId: string | null | undefined; topicId: string; page: number },
): PracticeDraft | undefined {
  const data = record(raw);
  if (!data) return undefined;
  const expectedAccount = normalizedAccountId(expected.accountId);
  if (data.accountId !== expectedAccount || data.topicId !== expected.topicId || data.page !== expected.page) {
    return undefined;
  }
  if (typeof data.practiceId !== "string" || !PRACTICE_ID_RE.test(data.practiceId)) return undefined;
  if (typeof data.seed !== "string" || data.seed.length === 0 || data.seed.length > 200) return undefined;
  if (typeof data.attempt !== "number" || !Number.isSafeInteger(data.attempt) || data.attempt < 0) return undefined;
  if (typeof data.dateKey !== "string" || data.dateKey.length === 0 || data.dateKey.length > 32) return undefined;
  if (!Array.isArray(data.queue) || data.queue.length < 1 || data.queue.length > 30) return undefined;

  const queue: SerializedPracticeQuestion[] = [];
  for (const rawQ of data.queue) {
    const q = record(rawQ);
    if (
      !q ||
      !validIdString(q.targetId) ||
      (q.direction !== "WORD_TO_VIDEO" && q.direction !== "VIDEO_TO_MEANING") ||
      !Array.isArray(q.choiceIds) ||
      q.choiceIds.length !== 4 ||
      !q.choiceIds.every(validIdString)
    ) {
      return undefined;
    }
    queue.push({ targetId: q.targetId, choiceIds: [...q.choiceIds], direction: q.direction });
  }

  if (typeof data.cursor !== "number" || !Number.isSafeInteger(data.cursor) || data.cursor < 0 || data.cursor >= queue.length) {
    return undefined;
  }
  if (typeof data.selected !== "string" || data.selected.length > 64) return undefined;
  if (typeof data.checked !== "boolean") return undefined;
  if (!Array.isArray(data.records) || data.records.length > 30) return undefined;

  const records: PracticeResult[] = [];
  for (const rawR of data.records) {
    const row = record(rawR);
    if (
      !row ||
      !validIdString(row.entryId) ||
      (row.direction !== "WORD_TO_VIDEO" && row.direction !== "VIDEO_TO_MEANING") ||
      typeof row.correct !== "boolean" ||
      typeof row.attempts !== "number" ||
      !Number.isSafeInteger(row.attempts) ||
      row.attempts < 1 ||
      row.attempts > 5
    ) {
      return undefined;
    }
    records.push({
      entryId: row.entryId,
      direction: row.direction,
      correct: row.correct,
      attempts: row.attempts,
    });
  }

  if (!Array.isArray(data.requeuedIds) || data.requeuedIds.length > 30 || !data.requeuedIds.every(validIdString)) {
    return undefined;
  }
  const score =
    typeof data.score === "number" && Number.isSafeInteger(data.score) && data.score >= 0 ? data.score : 0;

  return {
    accountId: expectedAccount,
    topicId: expected.topicId,
    page: expected.page,
    practiceId: data.practiceId,
    seed: data.seed,
    attempt: data.attempt,
    dateKey: data.dateKey,
    queue,
    cursor: data.cursor,
    selected: data.selected,
    checked: data.selected ? data.checked : false,
    records,
    requeuedIds: [...data.requeuedIds],
    score,
  };
}

export function hydratePracticeDraft(
  draft: PracticeDraft | undefined,
  wordLookup: ReadonlyMap<string, StudyWord>,
): HydratedPracticeDraft | undefined {
  if (!draft) return undefined;
  const queue: PracticeQuestion[] = [];
  for (const item of draft.queue) {
    const target = wordLookup.get(item.targetId);
    if (!target) return undefined;
    const choices: StudyWord[] = [];
    for (const choiceId of item.choiceIds) {
      const choice = wordLookup.get(choiceId);
      if (!choice) return undefined;
      choices.push(choice);
    }
    const correctIndex = choices.findIndex((choice) => choice.id === target.id);
    if (correctIndex < 0) return undefined;
    queue.push({ target, choices, direction: item.direction, correctIndex });
  }
  const activeQuestion = queue[draft.cursor];
  if (!activeQuestion) return undefined;
  const validSelected =
    draft.selected && activeQuestion.choices.some((choice) => choice.id === draft.selected) ? draft.selected : "";
  return {
    practiceId: draft.practiceId,
    seed: draft.seed,
    attempt: draft.attempt,
    dateKey: draft.dateKey,
    queue,
    cursor: draft.cursor,
    selected: validSelected,
    checked: validSelected ? draft.checked : false,
    records: Object.fromEntries(draft.records.map((row) => [`${row.entryId}|${row.direction}`, row])),
    requeuedIds: draft.requeuedIds,
  };
}

export function readPracticeDraft(
  key: string,
  expected: { accountId: string | null | undefined; topicId: string; page: number },
  storage?: StorageReader,
): PracticeDraft | undefined {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (!store) return undefined;
  try {
    return decodePracticeDraft(JSON.parse(store.getItem(key) ?? "null"), expected);
  } catch {
    return undefined;
  }
}

export function writePracticeDraft(key: string, draft: PracticeDraft, storage?: StorageWriter) {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(draft));
  } catch {
    // Best-effort when sessionStorage is restricted.
  }
}

export function clearPracticeDraft(key: string, storage?: StorageRemover) {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Best-effort when sessionStorage is restricted.
  }
}

export function practiceMissedKey(accountId: string | null | undefined, topicId: string) {
  return `signvoice.study.missed.v1:${normalizedAccountId(accountId)}:${topicId}`;
}

export function readMissedWordIds(
  key: string,
  expectedAccountId: string | null | undefined,
  storage?: StorageReader,
): string[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return [];
  try {
    const data = record(JSON.parse(store.getItem(key) ?? "null"));
    if (!data || data.accountId !== normalizedAccountId(expectedAccountId) || !Array.isArray(data.ids)) return [];
    return [...new Set(data.ids.filter(validIdString))].slice(0, MAX_MISSED_IDS);
  } catch {
    return [];
  }
}

export function mergeMissedWordIds(
  existing: readonly string[],
  words: readonly { entryId: string; correctFirstTry: boolean }[],
): string[] {
  const passed = new Set(words.filter((item) => item.correctFirstTry).map((item) => item.entryId));
  const newlyMissed = words.filter((item) => !item.correctFirstTry).map((item) => item.entryId);
  const kept = existing.filter((id) => !passed.has(id) && !newlyMissed.includes(id));
  return [...new Set([...newlyMissed, ...kept])].slice(0, MAX_MISSED_IDS);
}

export function writeMissedWordIds(
  key: string,
  accountId: string | null | undefined,
  ids: readonly string[],
  storage?: StorageWriter,
) {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(
      key,
      JSON.stringify({ accountId: normalizedAccountId(accountId), ids: [...new Set(ids)].slice(0, MAX_MISSED_IDS) }),
    );
  } catch {
    // Best-effort when storage is restricted.
  }
}
