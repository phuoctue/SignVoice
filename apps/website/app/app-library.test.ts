import assert from "node:assert/strict";
import { test } from "node:test";
import {
	buildDictionaryApiUrl,
	decodeCategories,
	decodeCategoryTreeNodes,
	decodeFavoriteBatch,
	decodeFavoriteEntries,
	decodeFavoriteIds,
	decodeLibraryDetail,
	decodeLibraryEntry,
	decodeLibraryPage,
	decodeTopicProgressMeta,
	deriveWordDisplayStage,
	matchesTopicWord,
	normalizeViSearch,
	paginationNumbers,
	parseTopicHierarchy,
	prioritizeTopicChips,
} from "./(app)/app/tu-dien/library.ts";

const idA = "51a110ca1d1c700000000001";
const idB = "51a110ca1d1c700000000002";
const sha = "a".repeat(64);

test("favorites list uses published entries inside the favorites response", () => {
	const entry = { _id: idA, word: "Xin chào", definition: "Chào hỏi" };
	assert.equal(decodeFavoriteEntries([{ entryId: idA, entry }])?.[0]?.word, "Xin chào");
	assert.deepEqual(decodeFavoriteEntries([]), []);
	assert.equal(decodeFavoriteEntries([{ entryId: idA }]), undefined);
});

test("decodes active categories and filters out zero-word topics", () => {
	const topics = decodeCategories([
		{ _id: idA, name: "Giao tiếp", slug: "giao-tiep", wordCount: 12 },
		{ _id: idB, name: "Trống", slug: "trong", wordCount: 0 },
	]);
	assert.deepEqual(topics, [{ id: idA, name: "Giao tiếp", slug: "giao-tiep" }]);
	assert.equal(decodeCategories({ invalid: true }), undefined);
});

test("filters media paths to managed /sign-media URLs only", () => {
	const entry = decodeLibraryEntry({
		_id: idA,
		word: "<b>Xin chào</b>",
		definition: "Chào hỏi",
		usageExample: "Xin chào bạn",
		categoryId: { _id: idB, name: "Giao tiếp" },
		thumbnailUrl: `https://evil.example/elsewhere/${sha}.jpg`,
		videoUrl: `https://local.test/sign-media/${sha}.mp4`,
		imageUrls: [
			`/sign-media/${sha}-1.jpg`,
			"javascript:alert(1)",
			`/sign-media/${sha}-2.jpg`,
		],
	});
	assert.ok(entry);
	assert.equal(entry.word, "<b>Xin chào</b>");
	assert.equal(entry.posterPath, undefined);
	assert.equal(entry.videoPath, `/sign-media/${sha}.mp4`);
	assert.deepEqual(entry.imagePaths, [
		`/sign-media/${sha}-1.jpg`,
		`/sign-media/${sha}-2.jpg`,
	]);
});

test("decodes dictionary pagination and rejects invalid payloads", () => {
	const page = decodeLibraryPage({
		success: true,
		data: [{ _id: idA, word: "Xin chào", definition: "Chào" }],
		pagination: { total: 41, limit: 20, skip: 0 },
	});
	assert.equal(page?.total, 41);
	assert.equal(page?.pages, 3);
	assert.equal(decodeLibraryPage({ success: false, data: [] }), undefined);
});

test("prioritizes Flutter topic chips, pagination numbers, and query parameters", () => {
	const ranked = prioritizeTopicChips([
		{ id: "1", name: "Số đếm", slug: "so-dem" },
		{ id: "2", name: "Gia đình", slug: "gia-dinh" },
		{ id: "3", name: "Thực phẩm", slug: "thuc-pham" },
		{ id: "4", name: "Cảm xúc", slug: "cam-xuc" },
		{ id: "5", name: "Giao tiếp", slug: "giao-tiep" },
		{ id: "6", name: "Đời sống", slug: "doi-song" },
	]);
	assert.deepEqual(
		ranked.map((topic) => topic.name),
		["Gia đình", "Cảm xúc", "Giao tiếp", "Đời sống", "Số đếm"],
	);
	assert.deepEqual(paginationNumbers(1, 10), [1, 2, 10]);
	assert.deepEqual(paginationNumbers(5, 10), [1, 4, 5, 6, 10]);
	assert.equal(
		buildDictionaryApiUrl({
			page: 2,
			search: " xin chào ",
			categoryId: idA,
			sort: "word_asc",
		}),
		`/api/v1/dictionary?limit=20&skip=20&search=xin+ch%C3%A0o&categoryId=${idA}&sort=word_asc`,
	);
	assert.deepEqual(
		[...(decodeFavoriteIds([{ entryId: idA }, { entry: { _id: idB } }]) ?? [])],
		[idA, idB],
	);
	const fullBatch = decodeFavoriteBatch(
		Array.from({ length: 100 }, (_, i) => ({
			entryId: `51a110ca1d1c700000000${String(i).padStart(3, "0")}`,
		})),
	);
	assert.equal(fullBatch?.count, 100);
	assert.equal(fullBatch?.ids.size, 100);

	const detail = decodeLibraryDetail({
		success: true,
		data: { _id: idA, word: "Xin chào", definition: "Chào hỏi" },
	});
	assert.equal(detail?.id, idA);
	assert.equal(detail?.categoryName, "Danh mục");
	assert.equal(decodeLibraryDetail({ success: false, data: null }), undefined);
});

test("derives UNSEEN vs LEARNING display stages from seenIds, cameraStatus, and server progress", () => {
	const seen = new Set([idB]);
	assert.equal(deriveWordDisplayStage({ id: idA, stage: "LEARNING", cameraStatus: "NONE" }, seen, false), "UNSEEN");
	assert.equal(deriveWordDisplayStage({ id: idB, stage: "LEARNING", cameraStatus: "NONE" }, seen, false), "LEARNING");
	assert.equal(deriveWordDisplayStage({ id: idA, stage: "LEARNING", cameraStatus: "PASSED" }, new Set(), false), "LEARNING");
	assert.equal(deriveWordDisplayStage({ id: idA, stage: "LEARNING", cameraStatus: "NONE" }, new Set(), true), "LEARNING");
	assert.equal(deriveWordDisplayStage({ id: idA, stage: "REMEMBERED" }, new Set(), false), "REMEMBERED");
	assert.equal(deriveWordDisplayStage({ id: idA, stage: "REVIEW" }, new Set(), false), "REVIEW");
});

test("decodes topic progress metadata and normalizes Vietnamese search", () => {
	const meta = decodeTopicProgressMeta({
		topic: { _id: idA, sortOrder: 3, description: "  Các câu chào cơ bản  " },
		items: [
			{ _id: idA, progress: { stage: "REMEMBERED", nextReviewAt: "2026-12-04T00:00:00.000Z" } },
			{ _id: idB, progress: null },
		],
	});
	assert.equal(meta.sortOrder, 3);
	assert.equal(meta.description, "Các câu chào cơ bản");
	assert.equal(meta.progressedIds.has(idA), true);
	assert.equal(meta.progressedIds.has(idB), false);
	assert.equal(meta.nextReviewById.get(idA), "2026-12-04T00:00:00.000Z");

	assert.equal(normalizeViSearch("  Đang Học  "), "dang hoc");
	assert.equal(
		matchesTopicWord({ word: "Đường phố", definition: "Con đường lớn", aliases: ["Phố xá"] }, "duong"),
		true,
	);
	assert.equal(
		matchesTopicWord({ word: "Xin chào", definition: "Lời chào", aliases: ["Chào hỏi"] }, "chao hoi"),
		true,
	);
	assert.equal(
		matchesTopicWord({ word: "Xin chào", definition: "Lời chào" }, "tam biet"),
		false,
	);
});

test("parses split sub-topic names into parent group and short title", () => {
	assert.deepEqual(parseTopicHierarchy("Giao tiếp — Chào hỏi"), {
		group: "Giao tiếp",
		shortTitle: "Chào hỏi",
	});
	assert.deepEqual(parseTopicHierarchy("Giao tiếp: Hỏi thăm (3/12)"), {
		group: "Giao tiếp",
		shortTitle: "Hỏi thăm",
		explicitIndex: 3,
		explicitTotal: 12,
	});
	assert.deepEqual(parseTopicHierarchy("Gia đình (Phần 2)"), {
		group: "Gia đình",
		shortTitle: "Phần 2",
		explicitIndex: 2,
	});
	assert.deepEqual(parseTopicHierarchy("Cảm xúc 4"), {
		group: "Cảm xúc",
		shortTitle: "Phần 4",
		explicitIndex: 4,
	});
	assert.deepEqual(parseTopicHierarchy("Giao tiếp và câu hỏi"), {
		group: null,
		shortTitle: "Giao tiếp và câu hỏi",
	});
});

test("decodes category tree nodes preserving 0-word parents, parentId, and sortOrder", () => {
	const nodes = decodeCategoryTreeNodes([
		{ _id: idB, name: "Giao tiếp: Chào hỏi 1", slug: "giao-tiep-chao-hoi-1", sortOrder: 1.01, wordCount: 11, parentId: idA },
		{ _id: idA, name: "Giao tiếp và câu hỏi", slug: "giao-tiep", sortOrder: 1, wordCount: 0, description: "Nhóm lớn" },
	]);
	assert.deepEqual(nodes, [
		{ id: idA, name: "Giao tiếp và câu hỏi", slug: "giao-tiep", sortOrder: 1, wordCount: 0, description: "Nhóm lớn" },
		{ id: idB, name: "Giao tiếp: Chào hỏi 1", slug: "giao-tiep-chao-hoi-1", sortOrder: 1.01, wordCount: 11, parentId: idA },
	]);
	assert.equal(decodeCategoryTreeNodes({ bad: true }), undefined);
});
