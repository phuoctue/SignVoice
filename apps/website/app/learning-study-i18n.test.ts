import assert from "node:assert/strict";
import { test } from "node:test";
import "../scripts/next-test-imports.mjs";
import { IntlMessageFormat } from "intl-messageformat";
import enStudy from "../messages/en/learningStudy.ts";
import viStudy from "../messages/vi/learningStudy.ts";

const { getLearningStudyMessages } = await import("../lib/i18n/server.ts");
const vietnameseLetters = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;

test("learningStudy messages are valid ICU in both locales", () => {
  for (const [locale, catalog] of [["vi", viStudy], ["en", enStudy]] as const) {
    for (const [key, text] of Object.entries(catalog)) {
      assert.doesNotThrow(() => new IntlMessageFormat(text, locale), `${locale}.${key}`);
    }
  }
});

test("English learning copy contains no untranslated Vietnamese letters", () => {
  const leaked = Object.entries(enStudy).filter(([, text]) => vietnameseLetters.test(text));
  assert.deepEqual(leaked.map(([key]) => key), []);
});

test("Vietnamese learning copy keeps its original wording", () => {
  assert.equal(viStudy.currentlyLearning, "Đang học");
  assert.equal(viStudy.continueLearning, "Tiếp tục học");
  assert.equal(viStudy.step_goal_title, "Chọn mục tiêu mỗi ngày");
});

test("learning layouts load the catalog for the requested locale", async () => {
  assert.equal((await getLearningStudyMessages("en")).currentlyLearning, "Currently learning");
  assert.equal((await getLearningStudyMessages("vi")).currentlyLearning, "Đang học");
});
