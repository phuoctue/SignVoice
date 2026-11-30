import { lessonPhase } from "./(app)/app/tu-dien/study-model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { decodePracticeSession, decodePracticeAnswerVerdict, applyAnswerVerdict, buildPracticeQueue, submitPracticeCameraResult } from "../lib/practice-session-api.ts";
const fixture = {
  sessionId: "0123456789abcdef01234567", status: "OPEN", page: 1,
  expiresAt: "2026-12-01T00:00:00Z", remaining: 1,
  questions: [{ questionId: "00000000-0000-4000-8000-000000000001", type: "camera", direction: "CAMERA",
    entryId: "0123456789abcdef01234568", required: true, prompt: { label: "Xin chào" },
    signTemplate: { status: "READY", version: "1", url: `/sign-media/tpl/${"a".repeat(64)}.json` },
    sample: { videoUrl: `/sign-media/${"a".repeat(64)}.mp4`, posterUrl: "", answerMaskKind: null, answerMasked: false },
    options: [], attempts: 8, lastCorrect: false, solved: false, exhausted: false }],
};
test("decodes camera session items with unlimited retries and preserves the camera queue", () => {
  const session = decodePracticeSession(fixture);
  assert.ok(session);
  assert.equal(session.questions[0].direction === "CAMERA" && session.questions[0].sample?.videoUrl, fixture.questions[0].sample.videoUrl);
  const verdict = decodePracticeAnswerVerdict({ correct: false, attempts: 9, remaining: 1, requeue: true }, true);
  assert.ok(verdict);
  assert.equal(applyAnswerVerdict(session, session.questions[0].questionId, verdict).questions[0].exhausted, false);
});
test("rejects a camera item without a valid entry or template shape", () => {
  assert.equal(decodePracticeSession({ ...fixture, questions: [{ ...fixture.questions[0], entryId: "forged" }] }), undefined);
});

test("posts only a receipt reference to camera-results and accepts a retry beyond five", async () => {
  const calls: unknown[] = [];
  const request = async (url: string, decode: (value: unknown) => unknown, options: { body: unknown }) => {
    calls.push({ url, body: options.body });
    return decode({ correct: false, attempts: 7, remaining: 1, requeue: true });
  };
  const payload = { questionId: fixture.questions[0].questionId, attemptId: "recorded_attempt" };
  const verdict = await submitPracticeCameraResult(request as Parameters<typeof submitPracticeCameraResult>[0], fixture.sessionId, payload);
  assert.equal(verdict.attempts, 7);
  assert.deepEqual(calls, [{ url: `/api/v1/learning/practice-sessions/${fixture.sessionId}/camera-results`, body: payload }]);
});

test("watch confirmation precedes camera practice and camera clearance never changes the word stage", () => {
  const word = { id: "word", stage: "LEARNING" as const, cameraStatus: "NONE" as const };
  assert.equal(lessonPhase(word, new Set()), "WATCH");
  assert.equal(lessonPhase(word, new Set([word.id])), "PRACTICE");
  assert.equal(lessonPhase({ ...word, cameraStatus: "PASSED" }, new Set([word.id])), "CLEARED");
  assert.equal(word.stage, "LEARNING");
});

test("locked camera DTO stays opaque and out of the active queue until a fresh server response", () => {
  const hidden = { questionId: fixture.questions[0].questionId, type: "camera", direction: "CAMERA", locked: true };
  const session = decodePracticeSession({ ...fixture, cameraRequired: true, questions: [hidden] });
  assert.ok(session);
  assert.equal(session.cameraRequired, true);
  assert.deepEqual(buildPracticeQueue(session.questions), []);
  for (const secret of ["entryId", "prompt", "sample", "signTemplate"]) {
    assert.equal(decodePracticeSession({ ...fixture, questions: [{ ...hidden, [secret]: (fixture.questions[0] as Record<string, unknown>)[secret] }] }), undefined);
  }
});
