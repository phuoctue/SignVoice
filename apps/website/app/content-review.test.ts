import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeLibraryEntry } from "./(app)/app/tu-dien/library.ts";
import {
	AI_DRAFT_TRANSPARENCY_LABEL,
	buildContentReviewUrl,
	buildReviewPatchBody,
	canReviewEntry,
	decodeContentReviewCategories,
	decodeContentReviewItem,
	decodeContentReviewPage,
	isAiDraftContent,
	isSafePreviewMediaUrl,
	mapContentReviewError,
	validateReviewFields,
} from "../lib/content-review-api.ts";

const idA = "51a110ca1d1c700000000001";
const idCat = "51a110ca1d1c700000000021";

test("builds strict content-review query URLs for presets, category, search, and paging", () => {
	assert.equal(
		buildContentReviewUrl({ preset: "needsReview", page: 1, limit: 20 }),
		"/api/v1/admin/dictionary/content-review?page=1&limit=20&needsReview=true",
	);
	assert.equal(
		buildContentReviewUrl({
			preset: "aiDraft",
			category: idCat,
			search: "  xin chào  ",
			page: 2,
			limit: 150,
		}),
		`/api/v1/admin/dictionary/content-review?page=2&limit=100&contentSource=AI_DRAFT&category=${idCat}&search=xin+ch%C3%A0o`,
	);
	assert.equal(
		buildContentReviewUrl({ preset: "human", category: "not-an-id", page: 0 }),
		"/api/v1/admin/dictionary/content-review?page=1&limit=20&contentSource=HUMAN",
	);
	assert.equal(
		buildContentReviewUrl({ preset: "all", page: 1, limit: 1 }),
		"/api/v1/admin/dictionary/content-review?page=1&limit=1",
	);
});

test("decodes content review page items, pagination, counts, and categories safely", () => {
	const page = decodeContentReviewPage({
		items: [
			{
				_id: idA,
				word: "Xin chào",
				definition: "Lời chào khi gặp gỡ người khác.",
				usageExample: "Xin chào, rất vui được gặp bạn.",
				status: "PUBLISHED",
				categoryId: { _id: idCat, name: "Giao tiếp", slug: "giao-tiep" },
				videoUrl: "/sign-media/abc123.mp4",
				thumbnailUrl: "javascript:alert(1)",
				contentSource: "AI_DRAFT",
				contentReview: { needsReview: true },
				createdBy: "51a110ca1d1c700000000099",
				updatedAt: "2026-11-29T10:00:00.000Z",
			},
			{
				_id: "51a110ca1d1c700000000002",
				word: "Cảm ơn",
				definition: "Bày tỏ lòng biết ơn.",
				usageExample: "",
				status: "DRAFT",
				categoryId: idCat,
				contentSource: null,
			},
		],
		pagination: { page: 1, limit: 20, total: 158, pages: 8 },
		counts: {
			byContentSource: { AI_DRAFT: 158, HUMAN: 12, UNKNOWN: 3 },
			byNeedsReview: { true: 158, false: 15 },
		},
	});

	assert.equal(page.items.length, 2);
	assert.equal(page.items[0]?.categoryName, "Giao tiếp");
	assert.equal(page.items[0]?.videoUrl, "/sign-media/abc123.mp4");
	assert.equal(page.items[0]?.thumbnailUrl, "");
	assert.equal(page.items[0]?.needsReview, true);
	assert.equal(page.items[0]?.contentSource, "AI_DRAFT");
	assert.equal(page.items[1]?.contentSource, "UNKNOWN");
	assert.equal(page.items[1]?.needsReview, false);
	assert.equal(page.pagination.total, 158);
	assert.equal(page.counts.byNeedsReview.true, 158);

	const cats = decodeContentReviewCategories([
		{ _id: idCat, name: "Giao tiếp" },
		{ _id: idCat, name: "Giao tiếp" },
		{ _id: "bad-id", name: "Ignored" },
	]);
	assert.deepEqual(cats, [{ id: idCat, name: "Giao tiếp" }]);
});

test("validates definition and usageExample limits and plain-text safety", () => {
	assert.equal(
		validateReviewFields({ definition: "Ngắn", usageExample: "" }).valid,
		false,
	);
	assert.equal(
		validateReviewFields({
			definition: "a".repeat(301),
			usageExample: "",
		}).valid,
		false,
	);
	assert.equal(
		validateReviewFields({
			definition: "Lời chào thông dụng trong giao tiếp.",
			usageExample: "b".repeat(201),
		}).valid,
		false,
	);
	assert.equal(
		validateReviewFields({
			definition: "Xem thêm tại https://example.com",
			usageExample: "",
		}).valid,
		false,
	);
	assert.equal(
		validateReviewFields({
			definition: "Lời chào <b>nhấn mạnh</b>",
			usageExample: "",
		}).valid,
		false,
	);
	const ok = validateReviewFields({
		definition: "  Lời chào thân thiện khi gặp mặt.  ",
		usageExample: "  Xin chào bạn hôm nay thế nào?  ",
	});
	assert.equal(ok.valid, true);
	assert.equal(ok.trimmed.definition, "Lời chào thân thiện khi gặp mặt.");
	assert.equal(ok.trimmed.usageExample, "Xin chào bạn hôm nay thế nào?");
});

test("builds strict patch body for approve-only and edit-and-approve flows", () => {
	const original = {
		definition: "Nghĩa ban đầu.",
		usageExample: "Ví dụ ban đầu.",
	};
	assert.deepEqual(buildReviewPatchBody(original), { markReviewed: true });
	assert.deepEqual(
		buildReviewPatchBody(original, {
			definition: "Nghĩa đã biên tập kỹ.",
			usageExample: "Ví dụ ban đầu.",
		}),
		{ definition: "Nghĩa đã biên tập kỹ.", markReviewed: true },
	);
	assert.deepEqual(
		buildReviewPatchBody(original, {
			definition: "Nghĩa ban đầu.",
			usageExample: "",
		}),
		{ usageExample: "", markReviewed: true },
	);
});

test("enforces review permissions and maps 403/409/network errors", () => {
	const admin = {
		id: "a1",
		isAdmin: true,
		can: () => true,
	};
	const readOnlyStaff = {
		id: "s1",
		isAdmin: false,
		can: (p: string) => p === "dictionary:read",
	};
	const draftOnlyStaff = {
		id: "s2",
		isAdmin: false,
		can: (p: string) => p === "dictionary:read" || p === "dictionary:write",
	};

	assert.equal(canReviewEntry(admin, { status: "PUBLISHED", createdBy: "x" }), true);
	assert.equal(canReviewEntry(readOnlyStaff, { status: "PUBLISHED", createdBy: "s1" }), false);
	assert.equal(canReviewEntry(draftOnlyStaff, { status: "PUBLISHED", createdBy: "s2" }), false);
	assert.equal(canReviewEntry(draftOnlyStaff, { status: "DRAFT", createdBy: "s2" }), true);
	assert.equal(canReviewEntry(draftOnlyStaff, { status: "DRAFT", createdBy: "other" }), false);

	const e403 = mapContentReviewError({ status: 403, code: "AUTH_FORBIDDEN" }, "save");
	assert.equal(e403.forbidden, true);
	assert.match(e403.message, /403/);

	const e409 = mapContentReviewError({ status: 409, code: "CONFLICT" }, "save");
	assert.equal(e409.conflict, true);
	assert.equal(e409.retryable, true);

	const eNet = mapContentReviewError(new Error("Failed to fetch"), "save");
	assert.equal(eNet.retryable, true);
	assert.equal(eNet.forbidden, false);

	assert.equal(isSafePreviewMediaUrl("/sign-media/demo.mp4"), "/sign-media/demo.mp4");
	assert.equal(isSafePreviewMediaUrl("/sign-media/../secret"), "");
	assert.equal(isSafePreviewMediaUrl("javascript:alert(1)"), "");

	assert.equal(isAiDraftContent("AI_DRAFT"), true);
	assert.equal(isAiDraftContent("HUMAN"), false);
	assert.equal(isAiDraftContent("UNKNOWN"), false);
	assert.equal(isAiDraftContent(null), false);
	assert.equal(isAiDraftContent(undefined), false);
	assert.equal(
		AI_DRAFT_TRANSPARENCY_LABEL,
		"Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)",
	);
	assert.equal(decodeContentReviewItem(null), null);
});

test("decodes contentSource on public dictionary entries for learner transparency label", () => {
	const aiEntry = decodeLibraryEntry({
		_id: idA,
		word: "Xin chào",
		definition: "Lời chào khi gặp gỡ.",
		contentSource: "AI_DRAFT",
	});
	const humanEntry = decodeLibraryEntry({
		_id: idA,
		word: "Cảm ơn",
		definition: "Lời cảm ơn.",
		contentSource: "HUMAN",
	});
	const unknownEntry = decodeLibraryEntry({
		_id: idA,
		word: "Tạm biệt",
		definition: "Lời tạm biệt.",
		contentSource: null,
	});
	assert.equal(aiEntry?.contentSource, "AI_DRAFT");
	assert.equal(isAiDraftContent(aiEntry?.contentSource), true);
	assert.equal(humanEntry?.contentSource, "HUMAN");
	assert.equal(isAiDraftContent(humanEntry?.contentSource), false);
	assert.equal(unknownEntry?.contentSource, undefined);
	assert.equal(isAiDraftContent(unknownEntry?.contentSource), false);
});
