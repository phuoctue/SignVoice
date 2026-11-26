import assert from "node:assert/strict";
import { test } from "node:test";
import { firstStudyWord, isStudyWordOpen, lessonCopy, studyQuestions, type StudyWord } from "./(app)/app/tu-dien/study-model.ts";

function word(id: string, stage: StudyWord["stage"] = "LEARNING", videoPath: string | undefined = `/sign-media/${id}.mp4`): StudyWord {
  return { id, stage, word: id, videoPath, definition: "", usageExample: "", categoryName: "Chủ đề", imagePaths: [] };
}

test("resume chooses the first unlearned word but keeps completed words available", () => {
  const words = [word("a", "REMEMBERED"), word("b", "LEARNING"), word("c", "REVIEW")];
  assert.equal(firstStudyWord(words), "b");
  assert.equal(firstStudyWord([words[0]]), "a");
  assert.equal(firstStudyWord([]), "");
});

test("matching includes the target exactly once and uses only distinct available videos", () => {
  const words = [..."abcdef"].map((id) => word(id));
  words.push({ ...word("duplicate"), videoPath: words[0].videoPath });
  words.push({ ...word("missing"), videoPath: undefined });
  const questions = studyQuestions(words);
  assert.equal(questions.length, 5);
  for (const question of questions) {
    assert.equal(question.choices.length, 4);
    assert.equal(question.choices.filter((choice) => choice.id === question.target.id).length, 1);
    assert.equal(new Set(question.choices.map((choice) => choice.videoPath)).size, 4);
    assert.ok(question.choices.every((choice) => choice.videoPath));
  }
});

test("practice handles sparse topic media without inventing options", () => {
  assert.deepEqual(studyQuestions([word("a")]), []);
  assert.deepEqual(studyQuestions([{ ...word("a"), videoPath: undefined }]), []);
  assert.equal(studyQuestions([word("a"), word("b")])[0].choices.length, 2);
});

test("only the first unfinished lesson opens; completed and due-review lessons remain replayable", () => {
  const words = [word("a"), word("b"), word("c", "REMEMBERED")];
  assert.equal(isStudyWordOpen(words, 0), true);
  assert.equal(isStudyWordOpen(words, 1), false);
  assert.equal(isStudyWordOpen(words, 2), true);
  assert.equal(isStudyWordOpen(words, -1), false);
  words[0].stage = "REVIEW";
  assert.equal(isStudyWordOpen(words, 1), true, "review due does not erase prior learning");
});

test("lesson copy uses the entry meaning/context and guides imitation without inventing gestures", () => {
  const copy = lessonCopy({ ...word("Xin chào"), definition: "Lời chào khi gặp nhau.", usageExample: "Chào bạn!", categoryName: "Giao tiếp" });
  assert.match(copy.objective, /Xin chào/);
  assert.match(copy.application, /giao tiếp/);
  assert.match(copy.application, /Chào bạn!/);
  assert.equal(copy.steps.length, 4);
  assert.ok(copy.steps.every((step) => step.title && step.text));
});
