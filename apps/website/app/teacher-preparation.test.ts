import assert from "node:assert/strict";
import test from "node:test";
import vi from "../messages/vi/appDictionary.ts";
import en from "../messages/en/appDictionary.ts";
import viHome from "../messages/vi/home.ts";
import enHome from "../messages/en/home.ts";

test("teacher preparation has literal VI/EN copy with matching keys", () => {
  assert.deepEqual(Object.keys(vi).sort(), Object.keys(en).sort());
  assert.equal(viHome.teachWithSignVoice, vi.teacherGuideEyebrow);
  assert.equal(enHome.teachWithSignVoice, en.teacherGuideEyebrow);
  for (const key of ["teacherPrepTitle", "teacherPrepOpen", "teacherPrepVideo", "teacherPrepAnswers", "teacherPrepLink", "teacherGuideRegionalBody", "teacherGuideGrammarBody", "teacherGuideExpertBody", "sharePublicWarning"] as const) {
    assert.equal(typeof vi[key], "string", key);
    assert.equal(typeof en[key], "string", key);
    assert.ok(vi[key].length > 15, key);
    assert.ok(en[key].length > 15, key);
  }
  assert.match(vi.shareEmptyWarning, /chia sẻ.*trình chiếu/);
  assert.match(vi.teacherGuidePresentBody, /Không gian Giáo viên/);
  assert.match(vi.teacherGuidePresentBody, /chủ bộ đồng ý/);
  assert.match(vi.teacherGuideRegionalBody, /vùng.*trường/);
  assert.match(vi.teacherGuideGrammarBody, /trật tự từ tiếng Việt/);
  assert.match(vi.teacherGuideExpertBody, /giáo viên Điếc.*chuyên gia/);
});
