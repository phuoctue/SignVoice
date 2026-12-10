import viApp from "../messages/vi/app.ts";
import viCommunication from "../messages/vi/communication.ts";
import enCommunication from "../messages/en/communication.ts";
import viConversation from "../messages/vi/conversation.ts";
import enConversation from "../messages/en/conversation.ts";
import viHome from "../messages/vi/home.ts";
import enHome from "../messages/en/home.ts";
import viRewards from "../messages/vi/rewards.ts";
import enRewards from "../messages/en/rewards.ts";
import viAppDictionary from "../messages/vi/appDictionary.ts";
import enAppDictionary from "../messages/en/appDictionary.ts";
import viAdmin from "../messages/vi/admin.ts";
import enAdmin from "../messages/en/admin.ts";
import viLearningStudy from "../messages/vi/learningStudy.ts";
import enLearningStudy from "../messages/en/learningStudy.ts";
import enApp from "../messages/en/app.ts";
import viErrors from "../messages/vi/errors.ts";
import enErrors from "../messages/en/errors.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import viDictionary from "../messages/vi/dictionary.ts";
import viLearningReview from "../messages/vi/learningReview.ts";
import enLearningReview from "../messages/en/learningReview.ts";
import enDictionary from "../messages/en/dictionary.ts";
// The same core factory re-exported by next-intl, without client React modules in Node's react-server condition.
import { createTranslator } from "use-intl/core";
import enAuth from "../messages/en/auth.ts";
import enLanding from "../messages/en/landing.ts";
import enShell from "../messages/en/shell.ts";
import viAuth from "../messages/vi/auth.ts";
import viLanding from "../messages/vi/landing.ts";
import viShell from "../messages/vi/shell.ts";

function checkMessages(base: Record<string, string>, translated: Record<string, string>) {
  assert.deepEqual(Object.keys(translated).sort(), Object.keys(base).sort(), "message keys must match");
  const params = (text: string) => [...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map(m => m[1]).sort();
  const tags = (text: string) => [...text.matchAll(/<\/?([a-zA-Z]\w*)>/g)].map(m => m[0]).sort();
  for (const key of Object.keys(base)) {
    assert.ok(translated[key].trim(), `${key} must not be empty`);
    assert.deepEqual(params(translated[key]), params(base[key]), `${key} parameters must match`);
    assert.deepEqual(tags(translated[key]), tags(base[key]), `${key} rich tags must match`);
  }
}

test("all namespaces have complete VI/EN keys, parameters, and rich tags", () => {
  checkMessages(viShell, enShell);
  checkMessages(viCommunication, enCommunication);
  checkMessages(viConversation, enConversation);
  checkMessages(viHome, enHome);
  checkMessages(viRewards, enRewards);
  checkMessages(viApp, enApp);
  checkMessages(viAdmin, enAdmin);
  checkMessages(viLearningStudy, enLearningStudy);
  checkMessages(viErrors, enErrors);
  checkMessages(viLanding, enLanding);
  checkMessages(viAuth, enAuth);
  checkMessages(viDictionary, enDictionary);
  checkMessages(viAppDictionary, enAppDictionary);
  checkMessages(viLearningReview, enLearningReview);
});

test("completeness rejects intentionally missing, extra, empty, mismatched params, and mismatched tags", () => {
  const { settingsTitle: _missing, ...missing } = enShell;
  assert.throws(() => checkMessages(viShell, missing), /message keys/);
  assert.throws(() => checkMessages(viShell, { ...enShell, extra: "extra" }), /message keys/);
  assert.throws(() => checkMessages(viShell, { ...enShell, settingsTitle: " " }), /empty/);
  assert.throws(() => checkMessages({ greeting: "Hi {name}" }, { greeting: "Hi {person}" }), /parameters/);
  assert.throws(() => checkMessages({ link: "See <a1>here</a1>" }, { link: "See <a2>here</a2>" }), /rich tags/);
});

test("next-intl renders ICU zero, singular, plural and large numbers without losing placeholders", () => {
  const t = createTranslator({ locale: "en", messages: { count: "{count, plural, =0 {None} one {# item} other {# items}}" } });
  assert.deepEqual([0, 1, 2, 1000].map(count => t("count", { count })), ["None", "1 item", "2 items", "1,000 items"]);
  const accents: Record<string, string> = { a: "à", e: "é", i: "ï", o: "ö", u: "ü" };
  const toPseudo = (catalog: Record<string, string>) => Object.fromEntries(Object.entries(catalog).map(([key, value]) => {
    const text = value.replace(/\{[^}]*\}|<[^>]+>|[aeiou]/gi, token =>
      token.startsWith("{") || token.startsWith("<") ? token : accents[token.toLowerCase()]);
    return [key, `[${text}${"·".repeat(Math.max(0, Math.round(value.length * 0.35) - 2))}]`];
  }));
  for (const catalog of [enShell, enLanding, enAuth, enDictionary, enApp, enAdmin, enAppDictionary, enErrors, enLearningReview, enLearningStudy]) {
    const pseudo = toPseudo(catalog);
    checkMessages(catalog, pseudo);
  }
  const pseudoShell = toPseudo(enShell);
  assert.ok(pseudoShell.settingsTitle.length > enShell.settingsTitle.length * 1.3);
  assert.ok(pseudoShell.settingsTitle.length <= enShell.settingsTitle.length * 1.4);
  const greeting = "[Hééllo {name}, wéélcome!]";
  checkMessages({ greeting: "Hello {name}, welcome!" }, { greeting });
  assert.equal(createTranslator({ locale: "en", messages: { greeting } })("greeting", { name: "Lan" }), "[Hééllo Lan, wéélcome!]");
});
