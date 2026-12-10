import assert from "node:assert/strict";
import { test } from "node:test";
import { createTranslator } from "use-intl/core";
import en from "../messages/en/admin.ts";
import vi from "../messages/vi/admin.ts";
import { translateAdminLabel, type AdminTranslate } from "../lib/i18n/admin-label.ts";
import { mapAdminApiError, validateAdminNewPassword } from "./(app)/app/quan-tri/quan-tri-data.ts";
import { validateReviewFields } from "../lib/content-review-api.ts";
import { bulkGrantFeedback } from "./(app)/app/quan-tri/rewards-admin-data.ts";

function translator(locale: "vi" | "en") {
  return createTranslator({ locale, messages: { admin: locale === "en" ? en : vi }, namespace: "admin" }) as AdminTranslate;
}

test("admin catalogs render every message without ICU errors or lost parameters", () => {
  for (const [locale, messages] of [["vi", vi], ["en", en]] as const) {
    const errors: Error[] = [];
    const t = createTranslator({ locale, messages: { admin: messages }, namespace: "admin", onError: error => errors.push(error) });
    for (const [key, message] of Object.entries(messages)) {
      const values = Object.fromEntries([...message.matchAll(/\{\s*(\w+)\s*[,}]/g)].map(match => [match[1], /^(v\d+|name)$/.test(match[1]) ? `VALUE_${match[1]}` : 2]));
      const rendered = t(key as keyof typeof messages, values);
      for (const value of Object.values(values)) assert.ok(rendered.includes(String(value)), `${locale}:${key}`);
    }
    assert.deepEqual(errors, []);
  }
});

test("admin helper labels localise metadata and parameterised errors without changing unknown content", () => {
  const t = translator("en");
  assert.equal(translateAdminLabel(t, "Tổng quan"), "Overview");
  assert.equal(translateAdminLabel(t, "Được tạo từ AI; chưa được chuyên gia duyệt."), "AI-generated; not yet reviewed by an expert.");
  assert.equal(translateAdminLabel(t, "Khung avatar"), "Avatar frame");
  assert.equal(translateAdminLabel(t, "Hôm nay, 10:00"), "Today, 10:00");
  assert.equal(translateAdminLabel(t, "3 ngày"), "3 days");
  assert.equal(translateAdminLabel(t, "Tên chủ đề cần ít nhất 2 ký tự."), "Topic name must have at least 2 characters.");
  assert.equal(translateAdminLabel(t, "Hãy ký từ xin chào"), "Hãy ký từ xin chào");
  assert.equal(translateAdminLabel(translator("vi"), "Tên chủ đề cần ít nhất 2 ký tự."), "Tên chủ đề cần ít nhất 2 ký tự.");
});

test("password and API validation copy is English while shared helpers retain Vietnamese contracts", () => {
  const t = translator("en");
  const errors = validateAdminNewPassword("abc", "def");
  assert.ok(errors);
  assert.equal(translateAdminLabel(t, errors.password ?? ""), "Password must have at least 8 characters.");
  assert.equal(translateAdminLabel(t, errors.repeat ?? ""), "The passwords don't match.");
  const mapped = mapAdminApiError({ status: 403 }, "Fallback", "delete");
  assert.equal(translateAdminLabel(t, mapped), "You don't have permission to perform this action.");
  assert.equal(mapAdminApiError({ status: 403 }, "Fallback", "delete"), "Bạn không có quyền thực hiện thao tác này.");
});

test("bulk grant feedback composes English copy and preserves counts and server errors", () => {
  const result = { granted: 2, skipped: [{ rewardId: "r", userId: "u", reason: "ALREADY_GRANTED" }], failed: [{ rewardId: "r2", userId: "u2", error: "OUT_OF_STOCK" }] };
  const feedback = bulkGrantFeedback(result, 3, value => translateAdminLabel(translator("en"), value));
  assert.equal(feedback.tone, "error");
  assert.equal(feedback.message, "Partially completed. Granted 2 rewards to 3 learners, skipped 1 already granted. 1 failed grants: OUT_OF_STOCK");
});

test("content review field errors are available in English without changing validation", () => {
  const t = translator("en");
  const result = validateReviewFields({ definition: "x", usageExample: "", note: "", evidenceRef: "" });
  assert.equal(translateAdminLabel(t, result.errors.definition ?? ""), "Definition must have at least 5 characters.");
});
