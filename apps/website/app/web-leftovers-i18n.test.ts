import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeConversation, getConversationFilters } from "./(app)/app/hoi-thoai/conversation-data.ts";
import { segmentBadge, validateSignSequenceInput, buildPlaybackItems } from "./(app)/app/giao-tiep/sign-sequence-data.ts";
import { decodeInbox } from "../lib/notifications.ts";
import { cameraFailure } from "../lib/camera-access.ts";
import { getSpeechFailureMessages } from "../lib/speech-input.ts";

test("English conversation labels and dates retain Vietnamese content and the original timestamp", () => {
  const value = {_id: "6123456789abcdef01234567", content: "Xin", direction: "SIGN_TO_SPEECH", createdAt: "2026-12-10T02:30:00Z"};
  const item = decodeConversation(value, Date.parse(value.createdAt) + 10, "en");
  assert.equal(item?.label, "Sign → Speech");
  assert.equal(item?.shortContent, "Short conversation: Xin");
  assert.equal(item?.relativeTime, "Just now");
  assert.equal(item?.content, "Xin");
  assert.equal(item?.createdAt.toISOString(), value.createdAt.replace("Z", ".000Z"));
  assert.equal(getConversationFilters("en")[4].label, "Favorite");
  assert.equal(segmentBadge("fingerspelling", "en"), "Fingerspelling");
  assert.match(validateSignSequenceInput(" ", "en").error ?? "", /Vietnamese text/);
  assert.deepEqual(buildPlaybackItems([], "en"), []);
});

test("English inbox translates known system templates and preserves custom notification content", () => {
  const row = {_id: "6123456789abcdef01234567", title: "Đến lúc ôn lại", body: "Bạn có 3 từ cần ôn tập. Cùng củng cố ký hiệu đã học nhé.", kind: "REVIEW", route: "/learn?tab=1", read: false};
  const item = decodeInbox({items: [row]}, "en")?.[0];
  assert.equal(item?.title, "Time to review");
  assert.equal(item?.body, "You have 3 words to review. Strengthen the signs you have learned.");
  assert.equal(item?.learning, true);
  assert.equal(decodeInbox({items: [row]}, "vi")?.[0].body, row.body);
  const custom = {...row, title: "Thông báo riêng", body: "Nội dung của giáo viên"};
  assert.equal(decodeInbox({items: [custom]}, "en")?.[0].body, custom.body);
});

test("camera and microphone recovery messages follow the UI locale", () => {
  assert.match(cameraFailure(new DOMException("denied", "NotAllowedError"), "en")?.message ?? "", /camera.*blocked/i);
  assert.match(getSpeechFailureMessages("en")["no-mic"], /microphone/i);
  assert.match(getSpeechFailureMessages("vi")["no-mic"], /Không tìm thấy microphone/);
});
