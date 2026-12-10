import assert from "node:assert/strict";
import { test } from "node:test";
import { createTranslator } from "use-intl/core";
import enMessages from "../messages/en/learningReview.ts";
import viMessages from "../messages/vi/learningReview.ts";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import { enCopy, serverText, viCopy } from "../lib/i18n/learning-review.ts";
import { formatMistakeDate, mapMistakesError } from "../lib/learning-mistakes.ts";
import { mapReviewQueueError } from "../lib/learning-review-queue.ts";
import { sentenceMistakeExerciseLabel, sentenceUnavailableReason } from "../lib/sentence-mistakes.ts";
import { ladderStatusLabel, localizedServerText, quizErrorMessage } from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";

test("every learningReview message compiles and renders in both locales", () => {
  for (const [locale, messages] of [["vi", viMessages], ["en", enMessages]] as const) {
    const errors: string[] = [];
    const t = createTranslator({ locale, messages: { learningReview: messages }, namespace: "learningReview", onError: (error: { message: string }) => errors.push(error.message) } as never) as unknown as {
      rich: (key: string, values: Record<string, unknown>) => unknown;
    };
    for (const [key, text] of Object.entries(messages)) {
      const values: Record<string, unknown> = {};
      for (const match of text.matchAll(/\{\s*(\w+)\s*[,}]/g)) values[match[1]] = 2;
      for (const match of text.matchAll(/<(\w+)>/g)) values[match[1]] = (chunks: unknown) => chunks;
      assert.doesNotThrow(() => t.rich(key, values), `${locale}.${key}`);
    }
    assert.deepEqual(errors, [], `${locale} formatting errors`);
  }
});

test("Vietnamese copy keeps the original text for the shared helpers", () => {
  assert.equal(viCopy.t("hrLiveWords", { count: 3 }), "Ôn hôm nay: có 3 từ đến hạn.");
  assert.equal(viCopy.t("hrStreakCapped", { days: 30 }), "30+ ngày liên tiếp");
  assert.equal(viCopy.t("gRemaining", { count: 4 }), "Còn 4 từ để hoàn thành");
  assert.equal(viCopy.t("trStepWords", { count: 5, of: " / 8 từ đến hạn" }), "Ôn từ (5 từ / 8 từ đến hạn)");
});

test("English copy pluralizes and keeps numbers", () => {
  assert.equal(enCopy.t("hrLiveWords", { count: 1 }), "Review today: 1 word due.");
  assert.equal(enCopy.t("hrLiveWords", { count: 3 }), "Review today: 3 words due.");
  assert.equal(enCopy.t("hrStreakDays", { days: 5 }), "5-day streak");
  assert.equal(enCopy.t("hrStreakCapped", { days: 30 }), "30+ days in a row");
  assert.equal(enCopy.t("gRemaining", { count: 1 }), "1 word to go");
  assert.equal(enCopy.t("gRemaining", { count: 1000 }), "1,000 words to go");
  assert.equal(enCopy.t("insMissLine", { misses: 2, attempts: 5, rate: 40 }), "2 of 5 attempts missed (40%)");
});

test("English quiz and queue errors never show Vietnamese server text", () => {
  const error = new ApiError(409, "CUSTOM_CONFLICT", undefined, "Cần luyện camera trước.");
  assert.equal(quizErrorMessage(error, "fallback"), "Cần luyện camera trước.");
  assert.equal(quizErrorMessage(error, "fallback", enCopy), "fallback (Error code: CUSTOM_CONFLICT)");
  assert.equal(quizErrorMessage(new ApiError(409, "REVIEW_DAILY_LIMIT"), "x", enCopy), enCopy.t("qErrDailyLimit"));
  assert.equal(quizErrorMessage(new ApiError(401, "AUTH_TOKEN_EXPIRED"), "x", enCopy), "Your session has expired. Please sign in again.");
  assert.equal(quizErrorMessage(new ApiError(401, "AUTH_TOKEN_EXPIRED"), "x"), sessionExpired);
  const message = new ApiError(500, "BOOM", undefined, "Lỗi máy chủ nội bộ");
  assert.equal(mapReviewQueueError(message, "x", enCopy), "x".length ? enCopy.t("rqErrServerBusy") : "");
  assert.equal(mapMistakesError(message, "x", enCopy), enCopy.t("mkErrServerBusy"));
  assert.equal(mapMistakesError(new ApiError(409, "MISTAKES_CHANGED"), "x", enCopy), "The Mistakes notebook just changed. Reload the list and try again.");
  assert.equal(serverText(enCopy, "Tiếng Việt"), undefined);
  assert.equal(serverText(viCopy, "Tiếng Việt"), "Tiếng Việt");
});

test("known server prompts and feedback are translated while unknown text keeps lang=vi", () => {
  assert.deepEqual(localizedServerText("Ký hiệu này có nghĩa là gì?", "prompt", enCopy), { text: "What does this sign mean?" });
  assert.deepEqual(localizedServerText("Ký hiệu này có nghĩa là gì?", "prompt"), { text: "Ký hiệu này có nghĩa là gì?" });
  assert.deepEqual(localizedServerText("Câu mới", "feedback", enCopy), { text: "Câu mới", lang: "vi" });
  assert.equal(localizedServerText("Bạn đã chọn đúng nghĩa của ký hiệu.", "feedback", enCopy).text, "You picked the correct meaning of the sign.");
});

test("dates, ladder labels and sentence labels follow the UI locale", () => {
  const now = new Date("2026-12-08T10:00:00.000Z");
  assert.equal(formatMistakeDate("2026-12-08T05:00:00.000Z", now, enCopy), "Today");
  assert.equal(formatMistakeDate("2026-12-07T05:00:00.000Z", now, enCopy), "Yesterday");
  assert.equal(formatMistakeDate(null, now, enCopy), "Date unknown");
  assert.equal(formatMistakeDate("2026-11-01T05:00:00.000Z", now, enCopy), "11/01/2026");
  assert.equal(formatMistakeDate("2026-11-01T05:00:00.000Z", now), "01/11/2026");
  const item = { score: 10, stage: "REMEMBERED", reviewStep: 2 } as never;
  assert.equal(ladderStatusLabel(item, 0, enCopy), "Solid · Review again in 7 days");
  assert.equal(sentenceMistakeExerciseLabel(["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"], enCopy), "Understand meaning · Arrange");
  assert.equal(sentenceUnavailableReason("VERSION_CHANGED", enCopy), "The content changed version.");
  assert.equal(viCopy.t("smCountUnresolved", { count: 2 }), "Cần ôn: 2");
  assert.equal(viCopy.t("smCountResolved", { count: 1 }), "Đã khắc phục: 1");
  assert.equal(viCopy.t("smCountUnavailable", { count: 1 }), "Không còn khả dụng: 1");
  assert.equal(enCopy.t("smCountUnresolved", { count: 2 }), "To review: 2");
  assert.equal(enCopy.t("smCountResolved", { count: 1 }), "Resolved: 1");
  assert.equal(enCopy.t("smCountUnavailable", { count: 1 }), "Unavailable: 1");
});
