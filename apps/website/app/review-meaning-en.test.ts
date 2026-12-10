import assert from "node:assert/strict";
import {test} from "node:test";
import {decodeLearningMeaningEn} from "@signvoice/api-client/dictionary-meaning";
import {decodeReviewQuiz} from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";
import {decodeMistakesList} from "../lib/learning-mistakes.ts";
import {decodeReviewQueue} from "../lib/learning-review-queue.ts";

const id = "1123456789abcdef01234567";
const approved = {text: "A greeting", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00Z"};
test("learning meaning accepts only approved plain text and strips reviewer identity", () => {
  assert.deepEqual(decodeLearningMeaningEn({...approved, updatedBy: id}), approved);
  for (const meaning of [undefined, null, {...approved, status: "DRAFT"}, {...approved, text: "<b>Hello</b>"}]) {
    assert.equal(decodeLearningMeaningEn(meaning), undefined);
  }
});
test("queue, mistakes, recall response and result decode approved, draft and legacy meanings", () => {
  for (const raw of [approved, {...approved, status: "DRAFT"}, undefined]) {
    const meaningEn = raw ? {...raw, updatedBy: id} : undefined;
    const expected = raw?.status === "APPROVED" ? approved : undefined;
    const queue = decodeReviewQueue({items: [{type: "WORD", entryId: id, topicId: id, topicTitle: "Chào", word: "Chào", stage: "REVIEW", dueAt: null, stubborn: false, meaningEn}],
      counts: {words: 1, sentences: 0, total: 1, reviewedToday: 0, remaining: 10}, dailyLimit: 10, timeZone: "Asia/Ho_Chi_Minh", date: "2026-12-11", estimatedMinutes: 1, degraded: false, message: ""});
    assert.deepEqual(queue?.items[0].type === "WORD" ? queue.items[0].meaningEn : null, expected);
    const mistakes = decodeMistakesList({items: [{entryId: id, topicId: id, topicName: "Chào", word: "Chào", attempts: 1, misses: 1, missRate: 100, resolved: false,
      lastWrongAt: null, lastReviewedAt: null, meaningEn}], windowDays: 90, counts: {total: 1, unresolved: 1, resolved: 0}, pagination: {page: 1, pageSize: 20, total: 1, totalPages: 1}});
    assert.deepEqual(mistakes?.items[0].meaningEn, expected);
    const quiz = decodeReviewQuiz({_id: id, status: "COMPLETED", kind: "VIDEO_RECALL", questions: [{entryId: id,
      response: {entryId: id, match: "EXACT", definition: "Lời chào", meaningEn}}], answers: ["Chào"],
      result: {source: "video-recall", score: 10, total: 1, items: [{entryId: id, word: "Chào", score: 10, meaningEn}]}});
    assert.ok(quiz);
    assert.deepEqual(quiz.questions[0].response?.meaningEn, expected);
    assert.deepEqual(quiz.result?.items[0].meaningEn, expected);
    assert.equal(quiz.result?.score, 10);
  }
});
