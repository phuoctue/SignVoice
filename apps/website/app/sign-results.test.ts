import assert from "node:assert/strict";
import { test } from "node:test";
import { readSignCandidates } from "../lib/sign-candidates.ts";
import { nextSignSuggestions } from "../lib/sign-suggestions.ts";
import { decide } from "../lib/asl/decision.ts";

test("shortlists keep real ranked scores, reject malformed entries and support old services", () => {
  assert.deepEqual(readSignCandidates([{ label: "hai", score: .2 }, { label: "một", score: .8 }, { label: "hai", score: .3 }, { label: "bad", score: 2 }, null], "một", .8), [
    { label: "một", score: .8 }, { label: "hai", score: .2 },
  ]);
  assert.deepEqual(readSignCandidates(null, " a ", undefined), [{ label: "a", score: null }]);
  assert.deepEqual(readSignCandidates([{ label: "bad", score: Number.NaN }], null, null), []);
});

test("ASL exposes three shipped candidates without bypassing the uncertainty threshold", () => {
  const result = decide([1, 2, 3, 100], [true, true, true, false], { temperature: 1, notSureBelow: .99 });
  assert.equal(result.kind, "not-sure");
  assert.deepEqual(result.top.map(guess => guess.index), [2, 1, 0]);
  assert.ok(result.top.every(guess => guess.probability >= 0 && guess.probability <= 1));
});

test("local suggestions preserve Vietnamese phrases and work with English dictionary entries", () => {
  assert.deepEqual(nextSignSuggestions([], "vi"), []);
  assert.ok(nextSignSuggestions(["cảm ơn"], "vi").includes("bạn"));
  assert.ok(nextSignSuggestions(["nhà"], "vi").includes("bạn"));
  const english = nextSignSuggestions(["thank you"], "en");
  assert.ok(english.length > 0);
  assert.ok(english.every(word => !/[àáạảãăâđêôơư]/i.test(word)));
  const fallback = nextSignSuggestions(["unknown"], "vi");
  assert.deepEqual(fallback, []);
  assert.deepEqual(nextSignSuggestions(["xin chào", "cảm ơn"], "vi"), nextSignSuggestions(["cảm ơn"], "vi"));
  assert.equal(new Set(fallback).size, fallback.length);
  assert.ok(nextSignSuggestions(["cảm ơn"], "vi").includes("bạn"));
});
