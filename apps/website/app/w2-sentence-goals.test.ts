import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildHomeReviewModel} from '../lib/learning-today.ts';

test('sentence-only graded activity extends Home streak and review goal without inventing new words', () => {
  const today = {date: '2026-12-10', learned: 0, newWords: 0, reviewed: 2};
  const insights = {today, activity: [today], goals: {newWords: 5, reviewWords: 2}};
  const model = buildHomeReviewModel({insights, progress: {summary: {total: 0, learning: 0, remembered: 0, review: 0, sentenceReview: 1}, items: [], pagination: {page: 1, pages: 1, total: 0}}});
  assert.equal(model.goals.reviewedDone, 2);
  assert.equal(model.goals.newWordsDone, 0);
  assert.equal(model.streak.studiedToday, true);
  assert.equal(model.streak.days, 1);
});
