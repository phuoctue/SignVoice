import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeTopicPage, decodeTopicProgress, topicColumns, topicSearch } from "./(app)/app/tu-dien/learning-hub.ts";

const id = "0123456789abcdef01234567";

test("decodes the Flutter topic fields and bounds media to managed images", () => {
  const imagePath = `/sign-media/${"a".repeat(64)}-1.jpg`;
  const topic = { _id: id, name: "<b>Giao tiếp</b>", wordCount: 13, learnerCount: 1, enrolled: true };
  const page = decodeTopicPage({ items: [{ ...topic, imageUrl: `https://example.invalid${imagePath}` }], pagination: { page: 2, pages: 3, total: 25 } });
  assert.deepEqual(page, {
    page: 2, pages: 3, total: 25,
    items: [{ id, name: topic.name, wordCount: 13, learnerCount: 1, enrolled: true, imagePath }],
  });
  assert.equal(decodeTopicPage({ items: [{ ...topic, imageUrl: "javascript:void(0)" }] })?.items[0].imagePath, undefined);
  assert.equal(decodeTopicPage({ items: [{ ...topic, _id: "../escape" }] }), undefined);
  assert.deepEqual(decodeTopicPage({ items: [] })?.items, []);
});

test("trims topic search and stays within the API limit", () => {
  assert.equal(topicSearch("  Gia đình  "), "Gia đình");
  assert.equal(topicSearch(`  ${"a".repeat(250)}  `), "a".repeat(80));
  assert.equal(topicSearch(`${"a".repeat(79)}👋`), `${"a".repeat(79)}�`);
});

test("indexes progress by topic with safe counts and a bounded fraction", () => {
  const counts = decodeTopicProgress({ items: [
    { topic: { _id: id }, summary: { remembered: 14, total: 13 } },
    { topic: { _id: "invalid" }, summary: { remembered: 5, total: 1 } },
  ] });
  assert.deepEqual(counts?.get(id), { remembered: 14, total: 13, fraction: 1 });
  assert.equal(counts?.size, 1);
  assert.equal(decodeTopicProgress({ items: [{ topic: { _id: id }, summary: { remembered: 1, total: 0 } }] })?.get(id)?.fraction, 0);
});

test("three-column layout avoids an isolated final card like Flutter", () => {
  assert.equal(topicColumns(10), 2);
  assert.equal(topicColumns(4), 2);
  assert.equal(topicColumns(2), 3);
  assert.equal(topicColumns(6), 3);
});
