import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { canTeach, collectionInitials, selectLessonWords, teacherCardDestinations, teacherLessonView } from "../lib/teacher-workspace.ts";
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

test("missing or invalid collection IDs route prepare/present tabs to their dedicated pickers instead of overview", () => {
  for (const bad of [null, undefined, "", "invalid", "123", "z".repeat(24), "a".repeat(23), "a".repeat(25)]) {
    assert.equal(teacherLessonView(bad, false), "prepare-picker");
    assert.equal(teacherLessonView(bad, true), "present-picker");
  }
  for (const valid of ["a".repeat(24), "0123456789abcdefABCDEF01"]) {
    assert.equal(teacherLessonView(valid, false), "lesson");
    assert.equal(teacherLessonView(valid, true), "lesson");
  }
});

test("owned and granted card destinations expose distinct permitted actions without owner-only links on granted sets", () => {
  const id = "a".repeat(24);
  const ownedOverview = teacherCardDestinations(id, "overview", "owned");
  assert.equal(ownedOverview.primary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
  assert.equal(ownedOverview.primary.labelKey, "teacherTeachThis");
  assert.equal(ownedOverview.secondary.href, `/app/tu-dien/bo-suu-tap/${id}`);
  assert.equal(ownedOverview.secondary.labelKey, "teacherPrepare");

  const grantedOverview = teacherCardDestinations(id, "overview", "granted");
  assert.equal(grantedOverview.primary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
  assert.equal(grantedOverview.primary.labelKey, "teacherTeachThis");
  assert.equal(grantedOverview.secondary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
  assert.equal(grantedOverview.secondary.labelKey, "teacherPrepare");
  assert.notEqual(grantedOverview.primary.href, grantedOverview.secondary.href);
  assert.doesNotMatch(grantedOverview.primary.href, /\/bo-suu-tap\//);
  assert.doesNotMatch(grantedOverview.secondary.href, /\/bo-suu-tap\//);

  for (const ownership of ["owned", "granted"] as const) {
    const prepare = teacherCardDestinations(id, "prepare", ownership);
    assert.equal(prepare.primary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
    assert.equal(prepare.primary.labelKey, "teacherPrepare");
    assert.equal(prepare.secondary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
    assert.equal(prepare.secondary.labelKey, "presentAction");

    const present = teacherCardDestinations(id, "present", ownership);
    assert.equal(present.primary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
    assert.equal(present.primary.labelKey, "teacherStartPresentation");
    assert.equal(present.secondary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
    assert.equal(present.secondary.labelKey, "teacherPrepare");
  }
});

test("collectionInitials produces clean uppercase Vietnamese initials for fallback covers", () => {
  assert.equal(collectionInitials("Gia đình thân yêu"), "GĐ");
  assert.equal(collectionInitials("Bộ dạy 1"), "BD");
  assert.equal(collectionInitials("  Toán  "), "TO");
  assert.equal(collectionInitials("A"), "A");
  assert.equal(collectionInitials("   "), "");
});

test("owned teacher collection cards read cover art from the list payload without per-card detail GETs", () => {
  const source = readFileSync(new URL("../components/teacher-workspace.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\/api\/v1\/sign-collections\/\$\{item\.id\}/);
  assert.match(source, /<TeacherCollectionCover name=\{item\.name\} thumbnail=\{item\.thumbnail\} avatar=\{item\.avatar\} \/>/);
});

test("teacher picker renders distinct headings and granted cards reuse the compact card structure", () => {
  const source = readFileSync(new URL("../components/teacher-workspace.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(teacherLessonView\(id, presenting\) !== 'lesson' \|\| !id\) return <TeacherCollectionPicker presenting=\{presenting\} \/>;/);
  assert.match(source, /<h1>\{t\(presenting \? 'presentTitle' : 'teacherPrepare'\)\}<\/h1>/);
  assert.match(source, /function GrantedCollectionCard\b/);
  assert.match(source, /teacherCardDestinations\(item\.collectionId, mode, 'granted'\)/);
});

test("Lesson reuses page-1 teaching metadata from readOwnerPresentation without a duplicate useLearningPage read", () => {
  const source = readFileSync(new URL("../components/teacher-workspace.tsx", import.meta.url), "utf8");
  const lessonStart = source.indexOf("function Lesson(");
  const guideStart = source.indexOf("export function TeacherGuideContent(");
  assert.ok(lessonStart > 0 && guideStart > lessonStart);
  const lessonSource = source.slice(lessonStart, guideStart);
  assert.doesNotMatch(lessonSource, /useLearningPage\(/);
  assert.match(lessonSource, /setCollection\(result\.teaching\)/);
  assert.match(source, /<Lesson key=\{id\} id=\{id\} presenting=\{presenting\} \/>/);
});
