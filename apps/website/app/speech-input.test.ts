import assert from "node:assert/strict";
import test from "node:test";
import { mergeSpeech, speechFailure } from "../lib/speech-input.ts";

test("maps recognizer errors and ignores our own abort", () => {
  assert.equal(speechFailure("not-allowed"), "denied");
  assert.equal(speechFailure("service-not-allowed"), "denied");
  assert.equal(speechFailure("no-speech"), "no-speech");
  assert.equal(speechFailure("audio-capture"), "no-mic");
  assert.equal(speechFailure("network"), "network");
  assert.equal(speechFailure("aborted"), undefined);
  assert.equal(speechFailure("language-not-supported"), "other");
});

test("appends heard text to the typed text within 2,000 characters", () => {
  assert.equal(mergeSpeech("", "  xin chào "), "xin chào");
  assert.equal(mergeSpeech("Tôi tên là  ", "Lan"), "Tôi tên là Lan");
  assert.equal(mergeSpeech("a".repeat(1990), "b".repeat(50)).length, 2000);
});
