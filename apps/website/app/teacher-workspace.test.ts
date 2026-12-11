import assert from "node:assert/strict";
import { test } from "node:test";
import { canTeach, selectLessonWords } from "../lib/teacher-workspace.ts";
import { presentationStudentHref } from "../lib/presentation-data.ts";

test("teacher access requires the exact session permission", () => {
  for (const permissions of [[], ["ADMIN"], ["teacher:use:all"], ["teacher:use"]]) {
    assert.equal(canTeach(permissions), permissions.includes("teacher:use"));
  }
});

test("lesson selection preserves collection order and cannot introduce unknown words", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(selectLessonWords(items, ["c", "a", "private"]), [items[0], items[2]]);
  assert.deepEqual(selectLessonWords(items, []), []);
  assert.deepEqual(selectLessonWords(items, undefined), items);
});

test("quiz links carry answer masking to students without altering normal follow links", () => {
  assert.equal(presentationStudentHref("/bo-suu-tap/chia-se/code?present=1", 2, true), "/bo-suu-tap/chia-se/code?follow=1&sign=2&mode=quiz");
  assert.equal(presentationStudentHref("/tu-dien/trinh-chieu?categoryId=abc&mode=quiz", 1, false), "/tu-dien/trinh-chieu?categoryId=abc&follow=1&sign=1");
});
