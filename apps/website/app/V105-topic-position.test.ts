import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { locateStudyPosition, resolveResumeTarget } from "./(app)/app/tu-dien/learn-data.ts";
import type { StudyWord } from "./(app)/app/tu-dien/study-model.ts";

test("V105 saved word identity wins over the obsolete ten-word page", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ id: `w-${i}`, stage: "LEARNING" }) as StudyWord);
  assert.deepEqual(resolveResumeTarget({
    items, page: 1, pages: 2, resumePage: 1,
    savedPosition: { accountId: "user", page: 2, wordId: "w-10" },
    seenIds: new Set(Array.from({ length: 11 }, (_, i) => `w-${i}`)),
  }), { action: "select", wordId: "w-10" });
});



function fixture(total: number) {
  const words = Array.from({ length: total }, (_, i) => ({ id: `w-${i}`, stage: "LEARNING" }) as StudyWord);
  return (page: number) => ({ items: words.slice((page - 1) * 20, page * 20), pages: Math.ceil(total / 20), total, pageSize: 20 });
}

for (const [name, total, startPage, position, expectedPage, expectedWord] of [
  ["saved old page two", 23, 2, { wordId: "w-10" }, 1, "w-10"],
  ["saved word ten", 23, 1, { wordId: "w-9" }, 1, "w-9"],
  ["saved old page three", 43, 3, { wordId: "w-20" }, 2, "w-20"],
  ["saved page beyond topic", 43, 5, { wordId: "w-40" }, 3, "w-40"],
  ["growing reordered topic", 63, 1, { wordId: "w-40" }, 3, "w-40"],
  ["shrinking topic", 13, 8, { wordId: "w-10" }, 1, "w-10"],
  ["page two deep link", 43, 1, { legacyPage: 2 }, 1, "w-10"],
  ["page three deep link", 43, 1, { legacyPage: 3 }, 2, "w-20"],
  ["word identity overrides page hint", 43, 2, { wordId: "w-9", legacyPage: 3 }, 1, "w-9"],
] as const) {
  test(`V105 locate ${name}`, async () => {
    const load = fixture(total);
    const located = await locateStudyPosition(position, startPage, load(startPage), async (page) => load(page), async wordId => {
      const index = Number(wordId.slice(2));
      return {entryId: index >= 0 && index < total ? wordId : null, page: Math.floor(index / 20) + 1};
    });
    assert.equal(located?.page, expectedPage);
    assert.equal(located?.wordId, expectedWord);
    assert.ok(located?.topic.items.some((item) => item.id === expectedWord));
  });
}

for (const position of [{}, { wordId: "deleted" }, { legacyPage: 9999 }, { legacyPage: -1 }, { legacyPage: NaN }, { legacyPage: Infinity }, { legacyPage: 1.5 }]) {
  test(`V105 missing/corrupt position ${JSON.stringify(position)}`, async () => {
    const load = fixture(13);
    assert.equal(await locateStudyPosition(position, 1, load(1), async (page) => load(page)), undefined);
  });
}

test("V105 failed identity lookup propagates failure instead of selecting a later word", async () => {
  const load = fixture(43);
  await assert.rejects(locateStudyPosition({ wordId: "w-40" }, 1, load(1), async () => { throw new Error("offline"); }, async () => ({entryId: 'w-40', page: 3})), /offline/);
});

test("V105 empty topic has no migration target", async () => {
  const load = fixture(0);
  assert.equal(await locateStudyPosition({ legacyPage: 2 }, 1, load(1), async (page) => load(page)), undefined);
});

for (const mode of ["v105-saved", "v105-saved-later", "v105-page2"]) {
  test(`V105 production TopicStudy restores and persists ${mode}`, () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/fixtures/study-stepped-probe.mjs", import.meta.url)), mode], { encoding: "utf8", timeout: 30000 });
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    assert.equal(JSON.parse(result.stdout).ok, true);
  });
}
