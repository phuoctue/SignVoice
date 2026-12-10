import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { decodeSentenceExercise, decodeTopicSentences } from "../lib/sentence-api.ts";
import { decodePracticeSession } from "../lib/practice-session-api.ts";

const require = createRequire(import.meta.url);
const { fixture, topic, oid } = require("../e2e/p2b1-screenshots.cjs");

test("P2B1 sentence fixtures satisfy the screen decoders and actual endpoint", () => {
  const list = decodeTopicSentences(fixture(`/api/v1/learning/topics/${topic}/sentences`, "GET"));
  assert.ok(list);
  assert.equal(list.units.filter(unit => !unit.locked).length, 2);
  const exercise = decodeSentenceExercise(fixture(`/api/v1/learning/sentences/${oid(1)}/exercises`, "POST"));
  assert.ok(exercise);
  assert.equal(exercise.unitId, list.units[0].id);
  assert.equal(exercise.options.length, 4);
});

test("P2B1 quiz fixture satisfies the server session decoder", () => {
  assert.ok(decodePracticeSession(fixture(`/api/v1/learning/topics/${topic}/practice-sessions`, "POST")));
});
