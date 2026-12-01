import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCategoryTree,
  decodeTopicPage,
  decodeTopicProgress,
  decodeTopicProgressPage,
  deriveTopicDifficulty,
  groupTopicsByParent,
  resolveCategoryContext,
  resolveTopicPosition,
  topicColumns,
  topicInitials,
  topicSearch,
} from "./(app)/app/tu-dien/learning-hub.ts";
import { decodeCategoryTreeNodes } from "./(app)/app/tu-dien/library.ts";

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

test("groups small sub-topics by parent prefix, computes difficulty hints, and resolves topic position", () => {
  const id2 = "0123456789abcdef01234568";
  const id3 = "0123456789abcdef01234569";
  const id4 = "0123456789abcdef0123456a";
  const items = [
    { id, name: "Giao tiếp — Chào hỏi", wordCount: 12, learnerCount: 15, enrolled: true, imagePath: undefined, sortOrder: 1 },
    { id: id2, name: "Giao tiếp — Hỏi thăm", wordCount: 14, learnerCount: 8, enrolled: true, imagePath: undefined, sortOrder: 2 },
    { id: id3, name: "Giao tiếp — Thảo luận", wordCount: 15, learnerCount: 4, enrolled: false, imagePath: undefined, sortOrder: 3 },
    { id: id4, name: "Gia đình", wordCount: 18, learnerCount: 10, enrolled: false, imagePath: undefined, sortOrder: 4 },
  ];
  const progress = new Map([
    [id, { remembered: 12, total: 12, fraction: 1 }],
    [id2, { remembered: 5, total: 14, fraction: 5 / 14 }],
  ]);
  const groups = groupTopicsByParent(items, progress);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].label, "Giao tiếp");
  assert.equal(groups[0].isGrouped, true);
  assert.equal(groups[0].totalWords, 41);
  assert.equal(groups[0].rememberedWords, 17);
  assert.deepEqual(groups[0].items.map((c) => [c.shortTitle, c.orderIndex, c.difficulty]), [
    ["Chào hỏi", 1, "Cơ bản"],
    ["Hỏi thăm", 2, "Trung cấp"],
    ["Thảo luận", 3, "Nâng cao"],
  ]);
  assert.equal(groups[1].label, "Chủ đề khác");
  assert.equal(groups[1].items[0].topic.id, id4);

  const pos = resolveTopicPosition(id2, "Giao tiếp — Hỏi thăm", items);
  assert.deepEqual(pos, {
    index: 2,
    total: 3,
    groupName: "Giao tiếp",
    prev: { id, name: "Giao tiếp — Chào hỏi" },
    next: { id: id3, name: "Giao tiếp — Thảo luận" },
  });
  assert.equal(resolveTopicPosition(id4, "Gia đình", items), undefined);
  assert.equal(deriveTopicDifficulty(1, 1, 10, "Chủ đề nâng cao"), "Nâng cao");
});

test("builds parent/child tree from parentId and resolves parent and child topic contexts", () => {
  const parentId = "0123456789abcdef01234500";
  const c1 = "0123456789abcdef01234501";
  const c2 = "0123456789abcdef01234502";
  const c3 = "0123456789abcdef01234503";
  const solo = "0123456789abcdef01234509";
  const nodes = [
    { id: parentId, name: "Giao tiếp và câu hỏi", slug: "giao-tiep", sortOrder: 1, wordCount: 0 },
    { id: c1, name: "Giao tiếp: Chào hỏi 1", slug: "gt-1", sortOrder: 1.01, wordCount: 11, parentId },
    { id: c2, name: "Giao tiếp: Chào hỏi 2", slug: "gt-2", sortOrder: 1.02, wordCount: 10, parentId },
    { id: c3, name: "Giao tiếp: Câu hỏi 1", slug: "gt-3", sortOrder: 1.03, wordCount: 13, parentId },
    { id: solo, name: "Chủ đề nhỏ", slug: "nho", sortOrder: 2, wordCount: 9 },
  ];
  const progress = new Map([
    [c1, { remembered: 11, total: 11, fraction: 1 }],
    [c2, { remembered: 4, total: 10, fraction: 0.4 }],
  ]);

  const tree = buildCategoryTree(nodes, progress);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].parentId, parentId);
  assert.equal(tree[0].label, "Giao tiếp và câu hỏi");
  assert.equal(tree[0].items.length, 3);
  assert.equal(tree[0].totalWords, 34);
  assert.equal(tree[0].rememberedWords, 15);
  assert.equal(tree[0].completedCount, 1);
  assert.equal(tree[0].items[0].shortTitle, "Chào hỏi 1");
  assert.equal(tree[1].label, "Chủ đề độc lập");

  const parentCtx = resolveCategoryContext(parentId, nodes);
  assert.equal(parentCtx?.kind, "parent");
  if (parentCtx?.kind === "parent") {
    assert.equal(parentCtx.children.length, 3);
    assert.equal(parentCtx.children[2].shortTitle, "Câu hỏi 1");
  }

  const childCtx = resolveCategoryContext(c2, nodes);
  assert.equal(childCtx?.kind, "child");
  if (childCtx?.kind === "child") {
    assert.equal(childCtx.parent.id, parentId);
    assert.equal(childCtx.index, 2);
    assert.equal(childCtx.total, 3);
    assert.equal(childCtx.prev?.id, c1);
    assert.equal(childCtx.next?.id, c3);
  }

  const progressPage = decodeTopicProgressPage({
    items: [{ topic: { _id: c1 }, summary: { remembered: 11, total: 11 } }],
    pagination: { page: 1, pages: 3, total: 24 },
  });
  assert.equal(progressPage?.pages, 3);
  assert.equal(progressPage?.map.get(c1)?.remembered, 11);
});

test("extracts topic initials and preserves managed category imagePath fallbacks in tree", () => {
  assert.equal(topicInitials("Chào hỏi hằng ngày"), "CH");
  assert.equal(topicInitials("Gia đình"), "GĐ");
  assert.equal(topicInitials("123"), "KH");
  const parentId = "0123456789abcdef01234510";
  const childId = "0123456789abcdef01234511";
  const img = `/sign-media/${"b".repeat(64)}-2.jpg`;
  const nodes = decodeCategoryTreeNodes([
    { _id: parentId, name: "Giao tiếp", slug: "gt", sortOrder: 1, wordCount: 0 },
    { _id: childId, name: "Giao tiếp — Chào hỏi", slug: "gt-1", sortOrder: 1, wordCount: 10, parentId, imageUrl: img },
  ]);
  assert.ok(nodes);
  assert.equal(nodes[1].imagePath, img);
  const tree = buildCategoryTree(nodes);
  assert.equal(tree[0].items[0].topic.imagePath, img);
});
