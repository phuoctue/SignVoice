import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST_RUN_STEPS, SIGN_GUIDE_SECTION_IDS } from "../components/first-run-data.ts";
import enComm from "../messages/en/communication.ts";
import enLearning from "../messages/en/learningStudy.ts";
import viComm from "../messages/vi/communication.ts";
import viLearning from "../messages/vi/learningStudy.ts";

test("first-run wizard places the sign recognition step right after Camera", () => {
  assert.deepEqual(
    FIRST_RUN_STEPS.map((step) => step.id),
    ["goal", "camera", "sign", "roadmap"],
  );
  assert.deepEqual(SIGN_GUIDE_SECTION_IDS, [
    "prepare",
    "camera",
    "round",
    "select",
    "sentence",
    "troubleshoot",
  ]);
});

test("sign recognition guide provides complete Vietnamese and English copy", () => {
  const learningKeys = [
    "step_sign_shortLabel",
    "step_sign_title",
    "step_sign_subtitle",
    "signGuide_prepare_title",
    "signGuide_prepare_body",
    "signGuide_camera_title",
    "signGuide_camera_body",
    "signGuide_round_title",
    "signGuide_round_body",
    "signGuide_select_title",
    "signGuide_select_body",
    "signGuide_sentence_title",
    "signGuide_sentence_body",
    "signGuide_troubleshoot_title",
    "signGuide_troubleshoot_body",
    "signGuidePrivacyLine",
    "signGuideRecordBarLabel",
    "signGuideFinger1",
    "signGuideFinger2",
    "signGuideFinger3",
  ] as const;

  for (const key of learningKeys) {
    assert.ok(viLearning[key].trim().length > 0, `missing vi learningStudy key: ${key}`);
    assert.ok(enLearning[key].trim().length > 0, `missing en learningStudy key: ${key}`);
  }

  assert.ok(viComm.signGuideButtonLabel.trim().length > 0);
  assert.ok(enComm.signGuideButtonLabel.trim().length > 0);
  assert.ok(viComm.signGuideButtonAria.trim().length > 0);
  assert.ok(enComm.signGuideButtonAria.trim().length > 0);
});

test("sign guide privacy line states exact VI/EN copy: VSL sends frames, ASL runs locally, no hand-point upload claim", () => {
  const viPrivacy = viLearning.signGuidePrivacyLine;
  const enPrivacy = enLearning.signGuidePrivacyLine;

  assert.equal(
    viPrivacy,
    "Quyền riêng tư: ở chế độ ký hiệu Việt (VSL), khung hình từ camera được gửi tới dịch vụ AI của SignVoice để nhận diện và không được lưu lại; chế độ ASL xử lý ngay trên trình duyệt.",
  );
  assert.equal(
    enPrivacy,
    "Privacy: in Vietnamese Sign Language (VSL) mode, camera frames are sent to SignVoice's AI service for recognition and are not stored; ASL mode runs entirely in your browser.",
  );
  assert.match(viPrivacy, /VSL.*khung hình.*gửi/i);
  assert.match(viPrivacy, /ASL.*trên trình duyệt/i);
  assert.match(enPrivacy, /VSL.*camera frames are sent/i);
  assert.match(enPrivacy, /ASL.*in your browser/i);
  assert.doesNotMatch(viPrivacy, /điểm tay|khung xương|landmark/i);
  assert.doesNotMatch(enPrivacy, /hand points?|skeleton|landmark/i);
});

test("sign guide selection copy specifies up to 3 results and single-hand gesture selection", () => {
  assert.match(viLearning.signGuide_select_body, /tối đa 3 kết quả/i);
  assert.match(viLearning.signGuide_select_body, /một tay/i);
  assert.match(enLearning.signGuide_select_body, /up to 3 results/i);
  assert.match(enLearning.signGuide_select_body, /one hand/i);
});

test("old inline camera first-guide box and unused strings are removed while blocked-camera help stays in error state", () => {
  const pageSource = readFileSync(
    new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/page.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(pageSource, /camera-first-guide|camera-guide-dismiss|signvoice\.camera-guide-seen/);
  assert.match(pageSource, /SignGuideButton/);
  assert.match(pageSource, /SignGuideModal/);
  assert.match(pageSource, /camera\.blocked/);
  assert.match(pageSource, /ifYouPreviouslySelectedBlockOpenTheIconBeside/);

  const removedKeys = [
    "quickStartGuide",
    "gotIt",
    "keepYourFaceAndBothHandsInTheFrame",
    "privacyFramesAreSentToSignVoiceAIForRecognition",
    "ifTheCameraIsBlockedOpenViaHTTPSAnd",
  ];
  for (const key of removedKeys) {
    assert.equal(key in viComm, false, `unused vi communication key should be removed: ${key}`);
    assert.equal(key in enComm, false, `unused en communication key should be removed: ${key}`);
  }
});

test("sign guide CSS follows account theme tokens and respects reduced motion", () => {
  const guideCss = readFileSync(new URL("../components/sign-recognition-guide.css", import.meta.url), "utf8");
  const triggerCss = readFileSync(
    new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-guide.css", import.meta.url),
    "utf8",
  );
  assert.match(guideCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(guideCss, /var\(--ui-primary\)/);
  assert.match(guideCss, /var\(--ui-card\)/);
  assert.match(triggerCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});
