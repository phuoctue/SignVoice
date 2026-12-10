import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { vslDisclaimer } from "@signvoice/api-client/dictionary-meaning";
import { createTranslator } from "use-intl/core";
import {
  backTargetKey,
  dictionaryMeaningView,
  isMachineTranslatedMeaning,
} from "../lib/dictionary-meaning.ts";
import { localePath } from "../lib/i18n/types.ts";
import enDictionary from "../messages/en/dictionary.ts";
import viDictionary from "../messages/vi/dictionary.ts";

test("identifies DRAFT and AI_DRAFT English meanings as machine-translated", () => {
  assert.equal(isMachineTranslatedMeaning(undefined), false);
  assert.equal(isMachineTranslatedMeaning({ status: "DRAFT", source: "EDITOR" }), true);
  assert.equal(isMachineTranslatedMeaning({ status: "DRAFT", source: "AI_DRAFT" }), true);
  assert.equal(isMachineTranslatedMeaning({ status: "APPROVED", source: "AI_DRAFT" }), true);
  assert.equal(isMachineTranslatedMeaning({ status: "APPROVED", source: "EDITOR" }), false);
  assert.equal(isMachineTranslatedMeaning({ status: "APPROVED", source: "IMPORT" }), false);
});

test("derives English meaning view model for EN primary, EN fallback, and VI optional secondary", () => {
  const draft = { text: "Hello", source: "AI_DRAFT" as const, status: "DRAFT" as const, updatedAt: "2026-12-10T00:00:00.000Z" };
  const approved = { text: "Thank you", source: "EDITOR" as const, status: "APPROVED" as const, updatedAt: "2026-12-10T00:00:00.000Z" };

  assert.deepEqual(dictionaryMeaningView(draft, "en"), {
    visible: true,
    text: "Hello",
    isMachineTranslated: true,
    secondary: false,
  });
  assert.deepEqual(dictionaryMeaningView(approved, "en"), {
    visible: true,
    text: "Thank you",
    isMachineTranslated: false,
    secondary: false,
  });
  assert.deepEqual(dictionaryMeaningView(undefined, "en"), {
    visible: true,
    text: null,
    isMachineTranslated: false,
    secondary: false,
  });
  assert.deepEqual(dictionaryMeaningView(undefined, "vi"), { visible: false });
  assert.deepEqual(dictionaryMeaningView(approved, "vi"), {
    visible: true,
    text: "Thank you",
    isMachineTranslated: false,
    secondary: true,
  });
});

test("maps app back paths to dictionary translation keys", () => {
  assert.equal(backTargetKey(null), "backTargetLearning");
  assert.equal(backTargetKey("/app/tu-dien/kham-pha?search=xin"), "backTargetDictionary");
  assert.equal(backTargetKey("/app/giao-tiep"), "backTargetCommunicate");
  assert.equal(backTargetKey("/app/hoi-thoai/123"), "backTargetConversation");
  assert.equal(backTargetKey("/app/tu-dien/yeu-thich"), "backTargetFavorites");
  assert.equal(backTargetKey("/app/tu-dien/bo-suu-tap/123"), "backTargetCollections");
});

test("dictionary ICU entryCount formats EN singular/plural and VI numbers and preserves /en dictionary links", () => {
  const tEn = createTranslator({ locale: "en", messages: { dictionary: enDictionary }, namespace: "dictionary" });
  const tVi = createTranslator({ locale: "vi", messages: { dictionary: viDictionary }, namespace: "dictionary" });
  assert.equal(tEn("entryCount", { count: 1 }), "1 sign");
  assert.equal(tEn("entryCount", { count: 2 }), "2 signs");
  assert.equal(tEn("entryCount", { count: 1000 }), "1,000 signs");
  assert.equal(tVi("entryCount", { count: 1000 }), "1.000 mục từ");
  assert.equal(localePath("/tu-dien?search=xin", "en"), "/en/tu-dien?search=xin");
  assert.equal(localePath("/tu-dien/507f1f77bcf86cd799439012", "en"), "/en/tu-dien/507f1f77bcf86cd799439012");
  assert.equal(vslDisclaimer.en, "Vietnamese Sign Language (VSL) signs may differ from ASL, BSL or other countries' sign languages.");
});

test("public and app dictionary pages wire VslDisclaimer, EnglishMeaningSection, lang=vi, and shared disclaimer constant", () => {
  const websiteDir = path.resolve(import.meta.dirname, "..");
  const meaningComp = fs.readFileSync(path.join(websiteDir, "components/ui/dictionary-meaning.tsx"), "utf8");
  assert.match(meaningComp, /vslDisclaimer\[locale\]/);
  assert.match(meaningComp, /role="note"/);
  assert.match(meaningComp, /data-testid="vsl-disclaimer"/);
  assert.match(meaningComp, /lang="en"/);
  assert.match(meaningComp, /data-testid="meaning-en-draft-note"/);

  const cardsSrc = fs.readFileSync(path.join(websiteDir, "components/ui/entry-cards.tsx"), "utf8");
  assert.match(cardsSrc, /<h3 lang="vi"><a href=\{localePath\(`\/tu-dien\/\$\{entry\.id\}`, locale\)\}>/);
  assert.match(cardsSrc, /entry-meaning-en/);
  assert.match(cardsSrc, /isMachineTranslatedMeaning/);

  const listSrc = fs.readFileSync(path.join(websiteDir, "app/tu-dien/page.tsx"), "utf8");
  assert.match(listSrc, /<VslDisclaimer locale=\{locale\}/);
  assert.match(listSrc, /localePath\(href, locale\)/);
  assert.match(listSrc, /<EntryCards entries=\{result\.entries\} prioritizeFirstRow locale=\{locale\}/);

  const detailSrc = fs.readFileSync(path.join(websiteDir, "app/tu-dien/[id]/page.tsx"), "utf8");
  assert.match(detailSrc, /<VslDisclaimer locale=\{locale\}/);
  assert.match(detailSrc, /<EnglishMeaningSection/);
  assert.match(detailSrc, /<h1 lang="vi">\{entry\.word\}<\/h1>/);

  const appDetailSrc = fs.readFileSync(path.join(websiteDir, "app/(app)/app/tu-dien/[id]/page.tsx"), "utf8");
  assert.match(appDetailSrc, /<VslDisclaimer locale=\{locale\} variant="app"/);
  assert.match(appDetailSrc, /<EnglishMeaningSection/);
  assert.match(appDetailSrc, /lang="vi">\{entry\.word\}/);
});
