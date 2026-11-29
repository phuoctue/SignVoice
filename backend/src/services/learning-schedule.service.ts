/** Pure review-schedule and practice-threshold rules (no I/O) shared by learning routes and quizzes. */
const DAY = 86400000;
/** Ladder in days. Index = reviewStep. */
export const REVIEW_STEP_DAYS = [1, 3, 7, 14, 30] as const;
const MAX_STEP = REVIEW_STEP_DAYS.length - 1;
/** First "remembered" keeps the legacy +3 days (step 1); the 1-day rung is only reachable by explicit step 0. */
export const FIRST_REMEMBER_STEP = 1;

export function clampReviewStep(step: unknown): number {
  return typeof step === 'number' && Number.isFinite(step) ? Math.min(MAX_STEP, Math.max(0, Math.trunc(step))) : 0;
}
export function nextReviewAt(step: unknown, now = new Date()): Date {
  return new Date(now.getTime() + REVIEW_STEP_DAYS[clampReviewStep(step)] * DAY);
}
/** Correct review: climb one rung (never below the first-remember rung), capped at 30 days. */
export function stepAfterCorrect(step: unknown): number {
  return Math.min(MAX_STEP, Math.max(FIRST_REMEMBER_STEP, clampReviewStep(step) + 1));
}
/** Wrong review: fall two rungs, never below 0. */
export function stepAfterWrong(step: unknown): number {
  return Math.max(0, clampReviewStep(step) - 2);
}

export interface PracticeRow { entryId: string; direction: 'WORD_TO_VIDEO' | 'VIDEO_TO_MEANING'; correct: boolean; attempts: number }
/** One row passes only when correct on the first attempt. */
export function practiceRowPassed(row: Pick<PracticeRow, 'correct' | 'attempts'>): boolean {
  return row.correct && row.attempts === 1;
}
/** A word passes when every one of its rows (both directions, if asked) passes. */
export function practicePassedByEntry(rows: readonly PracticeRow[]): Map<string, boolean> {
  const passed = new Map<string, boolean>();
  for (const row of rows) passed.set(row.entryId, (passed.get(row.entryId) ?? true) && practiceRowPassed(row));
  return passed;
}

export interface ProgressSnapshot { stage?: string | null; nextReviewAt?: Date | null }
export function isReviewDue(progress: ProgressSnapshot | null | undefined, now = new Date()): boolean {
  return !!progress && (progress.stage === 'REVIEW' ||
    progress.stage === 'REMEMBERED' && !!progress.nextReviewAt && progress.nextReviewAt <= now);
}
/** Practice only lifts words that are still LEARNING (or untouched); REVIEW/remembered words stay quiz-gated. */
export function practicePromotes(previous: ProgressSnapshot | null | undefined, passed: boolean): boolean {
  return passed && (!previous || previous.stage === 'LEARNING');
}
