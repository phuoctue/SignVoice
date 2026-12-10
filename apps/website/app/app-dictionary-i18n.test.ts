import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import "../scripts/next-test-imports.mjs";
import { IntlMessageFormat } from "intl-messageformat";
import { createTranslator } from "use-intl/core";
import { shortSourceLabel } from "../lib/sign-source.ts";
import enAppDictionary from "../messages/en/appDictionary.ts";
import viAppDictionary from "../messages/vi/appDictionary.ts";
import {
  sharedCode,
  validatePersonalWord,
  validateReportForm,
} from "./(app)/app/tu-dien/bo-suu-tap/collection-data.ts";

const { getAppDictionaryMessages } = await import("../lib/i18n/server.ts");
const vietnameseLetters = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;

test("appDictionary messages compile and format cleanly in both VI and EN", () => {
  for (const [locale, catalog] of [["vi", viAppDictionary], ["en", enAppDictionary]] as const) {
    const errors: string[] = [];
    const t = createTranslator({
      locale,
      messages: { appDictionary: catalog },
      namespace: "appDictionary",
      onError: (error: { message: string }) => errors.push(error.message),
    });
    for (const [key, text] of Object.entries(catalog)) {
      assert.doesNotThrow(() => new IntlMessageFormat(text, locale), `${locale}.${key}`);
      const values: Record<string, string | number> = {};
      for (const match of text.matchAll(/\{\s*(\w+)\s*[,}]/g)) {
        const name = match[1];
        values[name] = /word|query|label|name/i.test(name) ? "Xin chào" : 2;
      }
      assert.doesNotThrow(() => t(key as keyof typeof viAppDictionary, values as never), `${locale}.${key}`);
    }
    assert.deepEqual(errors, [], `${locale} formatting errors`);
  }
});

test("English appDictionary catalog contains no leaked Vietnamese diacritics", () => {
  const leaked = Object.entries(enAppDictionary).filter(([, text]) => vietnameseLetters.test(text));
  assert.deepEqual(leaked.map(([key]) => key), []);
});

test("Vietnamese appDictionary preserves original wording and EN pluralizes counts", () => {
  assert.equal(viAppDictionary.browseTitle, "Từ điển ký hiệu");
  assert.equal(viAppDictionary.favoritesTitle, "Ký hiệu yêu thích");
  assert.equal(viAppDictionary.collectionsHeading, "Bộ sưu tập ký hiệu");
  assert.equal(viAppDictionary.publicSharedMetaTitle, "Bộ sưu tập được chia sẻ | SignVoice");

  const tEn = createTranslator({ locale: "en", messages: { appDictionary: enAppDictionary }, namespace: "appDictionary" });
  assert.equal(tEn("addSelectedSigns", { count: 1 }), "Add 1 sign");
  assert.equal(tEn("addSelectedSigns", { count: 3 }), "Add 3 signs");
  assert.equal(tEn("publicSignCount", { count: 1 }), "1 public sign");
  assert.equal(tEn("publicSignCount", { count: 1000 }), "1,000 public signs");
  assert.equal(tEn("browseCount", { start: 1, end: 20, total: 1000 }), "1–20 of 1,000 signs");
});

test("getAppDictionaryMessages loads the requested locale catalog", async () => {
  assert.equal((await getAppDictionaryMessages("en")).browseTitle, "Sign dictionary");
  assert.equal((await getAppDictionaryMessages("vi")).browseTitle, "Từ điển ký hiệu");
});

test("collection validation, EN share links, and source attribution localize cleanly while keeping VI defaults", () => {
  const viWord = validatePersonalWord({
    word: "", definition: "", usageExample: "", notes: "", imageUrl: "", videoUrl: "http://bad.invalid",
  });
  assert.equal(viWord.errors.word, "Nhập từ bạn muốn học.");
  assert.equal(viWord.errors.videoUrl, "Nhập link bắt đầu bằng https://");

  const enWord = validatePersonalWord({
    word: "", definition: "", usageExample: "", notes: "", imageUrl: "", videoUrl: "http://bad.invalid",
  }, "en");
  assert.equal(enWord.errors.word, "Enter the word you want to learn.");
  assert.equal(enWord.errors.definition, "Add a meaning to help you review.");
  assert.equal(enWord.errors.videoUrl, "Enter a link starting with https://");

  assert.equal(validateReportForm("", "", "en").errors.category, "Choose an issue to review.");
  assert.equal(validateReportForm("OTHER", "bad", "en").errors.details, "Describe the issue in at least 5 characters.");

  const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  assert.equal(sharedCode(`https://example.invalid/en/bo-suu-tap/chia-se/${code}`), code);
  assert.equal(sharedCode(`https://example.invalid/en/app/tu-dien/bo-suu-tap/chia-se/${code}`), code);
  assert.equal(sharedCode(`/en/bo-suu-tap/chia-se/${code}/extra`), undefined);

  assert.equal(shortSourceLabel("Nguồn: QIPEDC."), "Nguồn: QIPEDC");
  assert.equal(shortSourceLabel("Nguồn: QIPEDC.", "en"), "Source: QIPEDC");
  assert.equal(shortSourceLabel("Nguồn: KhangCN/Video_VSL", "en"), "Source: KhangCN/Video_VSL");
});

test("appDictionary is loaded only by dictionary browse, favorites, collections, and public shared routes", () => {
  const websiteDir = path.resolve(import.meta.dirname, "..");
  const requestSrc = fs.readFileSync(path.join(websiteDir, "lib/i18n/request.ts"), "utf8");
  assert.doesNotMatch(requestSrc, /appDictionary/);

  const appTuDienLayout = fs.readFileSync(path.join(websiteDir, "app/(app)/app/tu-dien/layout.tsx"), "utf8");
  assert.doesNotMatch(appTuDienLayout, /appDictionary/);

  for (const rel of [
    "app/(app)/app/tu-dien/kham-pha/layout.tsx",
    "app/en/(app)/app/tu-dien/kham-pha/layout.tsx",
    "app/(app)/app/tu-dien/yeu-thich/layout.tsx",
    "app/en/(app)/app/tu-dien/yeu-thich/layout.tsx",
    "app/(app)/app/tu-dien/bo-suu-tap/layout.tsx",
    "app/en/(app)/app/tu-dien/bo-suu-tap/layout.tsx",
  ]) {
    const src = fs.readFileSync(path.join(websiteDir, rel), "utf8");
    assert.match(src, /app-dictionary-layout/, rel);
  }

  const publicSharedPage = fs.readFileSync(path.join(websiteDir, "app/bo-suu-tap/chia-se/[code]/page.tsx"), "utf8");
  assert.match(publicSharedPage, /getAppDictionaryMessages/);
  assert.match(publicSharedPage, /generateMetadata/);

  const enPublicSharedPage = fs.readFileSync(path.join(websiteDir, "app/en/bo-suu-tap/chia-se/[code]/page.tsx"), "utf8");
  assert.match(enPublicSharedPage, /generateMetadata/);
});
