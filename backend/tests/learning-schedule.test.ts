import { describe, it, expect } from 'vitest';
import {
  REVIEW_STEP_DAYS, nextReviewAt, stepAfterCorrect, stepAfterWrong, clampReviewStep,
  practiceRowPassed, practicePassedByEntry, practicePromotes, isReviewDue, PracticeRow,
} from '../src/services/learning-schedule.service';
import { resumePageFromStages } from '../src/services/learning.service';

const DAY = 86400000;
const now = new Date('2026-11-28T00:00:00Z');
const row = (entryId: string, correct: boolean, attempts: number, direction: PracticeRow['direction'] = 'WORD_TO_VIDEO'): PracticeRow => ({ entryId, direction, correct, attempts });

describe('review ladder', () => {
  it('maps steps to 1/3/7/14/30 days and clamps out-of-range input', () => {
    expect(REVIEW_STEP_DAYS).toEqual([1, 3, 7, 14, 30]);
    REVIEW_STEP_DAYS.forEach((days, step) => expect(nextReviewAt(step, now).getTime() - now.getTime()).toBe(days * DAY));
    expect(clampReviewStep(99)).toBe(4); expect(clampReviewStep(-3)).toBe(0);
    expect(clampReviewStep(undefined)).toBe(0); expect(clampReviewStep(NaN)).toBe(0);
    expect(nextReviewAt(99, now).getTime() - now.getTime()).toBe(30 * DAY);
  });
  it('climbs one rung on a correct review (legacy/missing step keeps the old +3 days)', () => {
    expect(stepAfterCorrect(undefined)).toBe(1);
    expect(stepAfterCorrect(0)).toBe(1);
    expect([1, 2, 3, 4].map(stepAfterCorrect)).toEqual([2, 3, 4, 4]);
  });
  it('falls two rungs on a wrong review but never below 0', () => {
    expect([4, 3, 2, 1, 0].map(stepAfterWrong)).toEqual([2, 1, 0, 0, 0]);
    expect(stepAfterWrong(undefined)).toBe(0);
  });
});

describe('practice threshold', () => {
  it('passes only when correct on the first attempt', () => {
    expect(practiceRowPassed({ correct: true, attempts: 1 })).toBe(true);
    expect(practiceRowPassed({ correct: true, attempts: 2 })).toBe(false);
    expect(practiceRowPassed({ correct: true, attempts: 3 })).toBe(false);
    expect(practiceRowPassed({ correct: false, attempts: 1 })).toBe(false);
    expect(practiceRowPassed({ correct: true, attempts: 0 })).toBe(false);
  });
  it('requires every direction of a word to pass', () => {
    const passed = practicePassedByEntry([
      row('a', true, 1), row('a', true, 1, 'VIDEO_TO_MEANING'),
      row('b', true, 1), row('b', true, 2, 'VIDEO_TO_MEANING'),
      row('c', true, 3),
    ]);
    expect([...passed]).toEqual([['a', true], ['b', false], ['c', false]]);
  });
  it('promotes only LEARNING or untouched words', () => {
    expect(practicePromotes(null, true)).toBe(true);
    expect(practicePromotes({ stage: 'LEARNING' }, true)).toBe(true);
    expect(practicePromotes({ stage: 'LEARNING' }, false)).toBe(false);
    expect(practicePromotes({ stage: 'REVIEW' }, true)).toBe(false);
    expect(practicePromotes({ stage: 'REMEMBERED', nextReviewAt: new Date(+now + DAY) }, true)).toBe(false);
    expect(practicePromotes({ stage: 'REMEMBERED', nextReviewAt: new Date(+now - DAY) }, true)).toBe(false);
  });
  it('detects due words', () => {
    expect(isReviewDue({ stage: 'REVIEW' }, now)).toBe(true);
    expect(isReviewDue({ stage: 'REMEMBERED', nextReviewAt: new Date(+now - 1) }, now)).toBe(true);
    expect(isReviewDue({ stage: 'REMEMBERED', nextReviewAt: new Date(+now + DAY) }, now)).toBe(false);
    expect(isReviewDue({ stage: 'LEARNING' }, now)).toBe(false);
    expect(isReviewDue(null, now)).toBe(false);
  });
});

describe('resume page', () => {
  it('is the page of the first LEARNING word, or null when none is left', () => {
    const done = (n: number) => Array<string>(n).fill('REMEMBERED');
    expect(resumePageFromStages([])).toBeNull();
    expect(resumePageFromStages(done(12))).toBeNull();
    expect(resumePageFromStages(['LEARNING', ...done(11)])).toBe(1);
    expect(resumePageFromStages([...done(9), 'LEARNING', ...done(5)])).toBe(1);
    expect(resumePageFromStages([...done(10), 'LEARNING'])).toBe(1);
    expect(resumePageFromStages([...done(10), 'REVIEW', ...done(9), 'LEARNING'])).toBe(2);
  });
});
