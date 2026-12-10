import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import adminVi from "../messages/vi/admin.ts";
import {
	contentReviewReducer,
	createInitialQueueState,
	filterQueuePageForTab,
	formatAiProvenanceNotice,
	isDraftDirty,
	QUEUE_TABS,
	shouldShowPriorityReason,
} from "./(app)/app/quan-tri/duyet-noi-dung/content-review-state.ts";
import { decodeLibraryEntry } from "./(app)/app/tu-dien/library.ts";
import {
	AI_DRAFT_TRANSPARENCY_LABEL,
	buildContentReviewUrl,
	buildEditorialPatchBody,
	buildReviewPatchBody,
	canReviewEntry,
	type ContentReviewItem,
	type ContentReviewPage,
	computeTextDiff,
	createEditorialDraft,
	decodeContentReviewCategories,
	decodeContentReviewItem,
	decodeContentReviewPage,
	evaluateApprovalReadiness,
	explainReviewPermissionLock,
	formatSafeEvidenceUrl,
	isAiDraftContent,
	isSafePreviewMediaUrl,
	mapContentReviewError,
	validateReviewFields,
} from "../lib/content-review-api.ts";

import { normalizePreviewMediaUrl } from "../lib/preview-media-url.ts";

const idA = "51a110ca1d1c700000000001";

test("English meaning flows through library and editorial edits independently", () => {
  const meaningEn = {text: "Hello", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00.000Z"};
  const item = decodeContentReviewItem({_id: idA, definition: "Lời chào", meaningEn});
  assert.ok(item);
  assert.deepEqual(item.meaningEn, meaningEn);
  assert.deepEqual(decodeLibraryEntry({_id: idA, word: "Xin chào", meaningEn})?.meaningEn, meaningEn);
  const draft = createEditorialDraft(item);
  assert.ok(draft.meaningEn);
  draft.meaningEn = {...draft.meaningEn, text: "A greeting"};
  assert.equal(isDraftDirty(item, draft), true);
  const patch = buildEditorialPatchBody(item, draft, item.editorialReview.status);
  assert.deepEqual(patch, {expectedVersion: 0, meaningEn: {text: "A greeting", source: "EDITOR", status: "APPROVED"}});
  item.usageExample = "Ví dụ cũ";
  draft.usageExample = "";
  assert.equal(buildEditorialPatchBody(item, draft, "UNREVIEWED").usageExample, "");
  draft.mediaRights.evidenceRef = "New evidence";
  assert.equal(buildEditorialPatchBody(item, draft, "UNREVIEWED").mediaRights?.evidenceRef, "New evidence");
  assert.equal(validateReviewFields({...draft, meaningEn: {...draft.meaningEn, text: "<b>unsafe</b>"}}).valid, false);
});

test("REVFIX normalizes local media previews and rejects unsafe paths before URL parsing", () => {
	for (const origin of ["http://localhost:3000", "http://localhost:3003", "https://signvoice.id.vn", ""]) {
		for (const file of ["x.mp4", "thumb.jpg", "image.png"]) {
			assert.equal(isSafePreviewMediaUrl(`${origin}/sign-media/${file}`), `/sign-media/${file}`);
			assert.equal(normalizePreviewMediaUrl(`${origin}/sign-media/${file}`), `/sign-media/${file}`);
		}
	}
	assert.equal(isSafePreviewMediaUrl("https://cdn.example.org/video.mp4"), "https://cdn.example.org/video.mp4");
	for (const path of ["../secret", "%2e%2e/secret", "x%2fy.mp4", "x%5cy.mp4", "x\\y.mp4", "%252e%252e/secret"]) {
		for (const origin of ["", "http://localhost:3003"]) {
			assert.equal(isSafePreviewMediaUrl(`${origin}/sign-media/${path}`), "", path);
		}
	}
	for (const value of ["javascript:alert(1)", "//evil.test/sign-media/x.mp4", "data:video/mp4,x", "/sign-media/", "", null]) {
		assert.equal(isSafePreviewMediaUrl(value), "");
	}
	const entry = decodeContentReviewItem({ _id: idA, videoUrl: "http://localhost:3003/sign-media/x.mp4", thumbnailUrl: "http://localhost:3000/sign-media/x.jpg" });
	assert.equal(entry?.videoUrl, "/sign-media/x.mp4");
	assert.equal(entry?.thumbnailUrl, "/sign-media/x.jpg");
});

test("English queue filters serialize, clear cursors and reset independently", () => {
  const url = buildContentReviewUrl({tab: "all", meaningEnStatus: "DRAFT", meaningEnSource: "AI_DRAFT"});
  assert.equal(new URL(url, "https://example.test").searchParams.get("meaningEnStatus"), "DRAFT");
  assert.equal(new URL(url, "https://example.test").searchParams.get("meaningEnSource"), "AI_DRAFT");
  let state: ReturnType<typeof createInitialQueueState> = {...createInitialQueueState("all"), nextCursor: "stale", hasMore: true};
  state = contentReviewReducer(state, {type: "SET_MEANING_EN_FILTER", field: "meaningEnStatus", value: "DRAFT"});
  assert.equal(state.nextCursor, null);
  assert.equal(state.hasMore, false);
  state = contentReviewReducer(state, {type: "SET_MEANING_EN_FILTER", field: "meaningEnSource", value: "AI_DRAFT"});
  assert.equal(state.meaningEnStatus, "DRAFT");
  assert.equal(state.meaningEnSource, "AI_DRAFT");
  state = contentReviewReducer(state, {type: "RESET_FILTERS"});
  assert.equal(state.meaningEnStatus, "");
  assert.equal(state.meaningEnSource, "");
});

test("REVFIX shows priority badges only when distinct from editorial status", () => {
	assert.equal(shouldShowPriorityReason("UNREVIEWED", "UNREVIEWED"), false);
	for (const reason of ["REPORTED", "HARD_WORD", "UNKNOWN_SOURCE", "OTHER"] as const) {
		assert.equal(shouldShowPriorityReason("UNREVIEWED", reason), true);
	}
	assert.equal(shouldShowPriorityReason("APPROVED", "UNREVIEWED"), true);
	assert.equal(shouldShowPriorityReason("CHANGES_REQUESTED", "UNREVIEWED"), true);
});
const idB = "51a110ca1d1c700000000002";
const idC = "51a110ca1d1c700000000003";
const idCat = "51a110ca1d1c700000000021";

function makeItem(overrides: Partial<ContentReviewItem> = {}): ContentReviewItem {
	return {
		id: idA,
		word: "Xin chào",
		definition: "Lời chào thông dụng khi gặp gỡ người khác.",
		usageExample: "Xin chào, rất vui được gặp bạn.",
		notes: "",
		status: "PUBLISHED",
		categoryId: idCat,
		categoryName: "Giao tiếp",
		videoUrl: "/sign-media/abc123.mp4",
		thumbnailUrl: "/sign-media/abc123.jpg",
		referenceMissing: false,
		contentSource: "AI_DRAFT",
		needsReview: true,
		reviewedAt: null,
		reviewedBy: null,
		createdBy: "51a110ca1d1c700000000099",
		updatedAt: "2026-12-08T10:00:00.000Z",
		provenance: {
			originalSource: "AI_DRAFT",
			sourceRef: "legacy tag: VSL400",
			importedAt: "2026-12-08T00:00:00.000Z",
			generatedAt: null,
			modelVersion: null,
		},
		editorialReview: {
			status: "UNREVIEWED",
			version: 2,
			reviewerId: null,
			reviewedAt: null,
			checklist: {
				meaning: false,
				example: false,
				videoMatch: false,
				rights: false,
			},
			note: "",
		},
		mediaRights: {
			state: "UNKNOWN",
			evidenceRef: "docs/licenses/VSL400.md",
		},
		priority: 2,
		priorityReason: "UNREVIEWED",
		...overrides,
	};
}

function makePage(
	items: ContentReviewItem[],
	nextCursor: string | null = null,
	total = items.length,
): ContentReviewPage {
	return {
		items,
		nextCursor,
		pagination: { page: 1, limit: 20, total, pages: Math.max(1, Math.ceil(total / 20)) },
		counts: {
			byContentSource: { AI_DRAFT: items.length, HUMAN: 0, UNKNOWN: 0 },
			byNeedsReview: { true: items.length, false: 0 },
		},
	};
}

test("builds REV1 content-review query URLs with tabs, cursor, pageSize<=50, and filters", () => {
	assert.equal(
		buildContentReviewUrl({ tab: "unreviewed", pageSize: 20 }),
		"/api/v1/admin/dictionary/content-review?pageSize=20&sort=priority&reviewStatus=UNREVIEWED",
	);
	assert.equal(
		buildContentReviewUrl({
			tab: "unknownSource",
			category: idCat,
			search: "  xin chào  ",
			rights: "UNKNOWN",
			pageSize: 99,
		}),
		`/api/v1/admin/dictionary/content-review?pageSize=50&sort=priority&rights=UNKNOWN&source=UNKNOWN&category=${idCat}&search=xin+ch%C3%A0o`,
	);
	// Cursor query omits page>1 and keeps identical filters.
	assert.equal(
		buildContentReviewUrl({
			tab: "unreviewed",
			page: 3,
			pageSize: 20,
			cursor: "eyJ2IjoxfQ",
		}),
		"/api/v1/admin/dictionary/content-review?pageSize=20&cursor=eyJ2IjoxfQ&sort=priority&reviewStatus=UNREVIEWED",
	);
	// Legacy preset compatibility still caps limit at 50 per REV1 contract.
	assert.equal(
		buildContentReviewUrl({ preset: "needsReview", page: 1, limit: 150 }),
		"/api/v1/admin/dictionary/content-review?page=1&limit=50&needsReview=true",
	);
});

test("decodes REV1 provenance, editorialReview, mediaRights, priorityReason, and nextCursor", () => {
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
				referenceMissing: false,
				contentSource: "AI_DRAFT",
				contentReview: { needsReview: true },
				provenance: {
					originalSource: "VSL400",
					sourceRef: "legacy tag: VSL400",
					importedAt: "2026-12-08T00:00:00.000Z",
				},
				editorialReview: {
					status: "CHANGES_REQUESTED",
					version: 4,
					checklist: {
						meaning: true,
						example: true,
						videoMatch: false,
						rights: false,
					},
					note: "Video bị cắt sớm",
				},
				mediaRights: {
					state: "OWNER_APPROVED",
					evidenceRef: "DECISION-2026-12",
				},
				priority: 0,
				priorityReason: "REPORTED",
				createdBy: "51a110ca1d1c700000000099",
				updatedAt: "2026-12-08T10:00:00.000Z",
			},
			{
				_id: idB,
				word: "Cảm ơn",
				definition: "Bày tỏ lòng biết ơn.",
				usageExample: "",
				status: "DRAFT",
				categoryId: idCat,
				contentSource: null,
				referenceMissing: true,
			},
		],
		nextCursor: "cursor-page-2",
		pagination: { page: 1, limit: 20, total: 158, pages: 8 },
		counts: {
			byContentSource: { AI_DRAFT: 158, HUMAN: 12, UNKNOWN: 3 },
			byNeedsReview: { true: 158, false: 15 },
		},
	});

	assert.equal(page.nextCursor, "cursor-page-2");
	assert.equal(page.items.length, 2);
	assert.equal(page.items[0]?.provenance.originalSource, "VSL400");
	assert.equal(page.items[0]?.editorialReview.status, "CHANGES_REQUESTED");
	assert.equal(page.items[0]?.editorialReview.version, 4);
	assert.equal(page.items[0]?.editorialReview.checklist.meaning, true);
	assert.equal(page.items[0]?.mediaRights.state, "OWNER_APPROVED");
	assert.equal(page.items[0]?.mediaRights.evidenceRef, "DECISION-2026-12");
	assert.equal(page.items[0]?.priorityReason, "REPORTED");
	assert.equal(page.items[0]?.thumbnailUrl, "");
	assert.equal(page.items[1]?.referenceMissing, true);
	assert.equal(page.items[1]?.provenance.originalSource, "UNKNOWN");
	assert.equal(page.items[1]?.editorialReview.version, 0);

	const cats = decodeContentReviewCategories([
		{ _id: idCat, name: "Giao tiếp" },
		{ _id: idCat, name: "Giao tiếp" },
		{ _id: "bad-id", name: "Ignored" },
	]);
	assert.deepEqual(cats, [{ id: idCat, name: "Giao tiếp" }]);
});

test("queue reducer handles tabs, priority tier slicing, cursor paging, and keyboard navigation", () => {
	const reported = makeItem({
		id: idA,
		word: "Xin chào",
		priority: 0,
		priorityReason: "REPORTED",
	});
	const hardWord = makeItem({
		id: idB,
		word: "Cảm ơn",
		priority: 1,
		priorityReason: "HARD_WORD",
	});
	const unreviewed = makeItem({
		id: idC,
		word: "Gia đình",
		priority: 2,
		priorityReason: "UNREVIEWED",
	});

	// Priority tier slicing for Báo sai stops cursor once priority > 0 appears.
	const repSlice = filterQueuePageForTab(
		"reported",
		[reported, hardWord],
		"cursor-next",
	);
	assert.deepEqual(
		repSlice.items.map((item) => item.id),
		[idA],
	);
	assert.equal(repSlice.hasMore, false);
	assert.equal(repSlice.nextCursor, null);

	// Priority tier slicing for Từ khó advances past an all-REPORTED first page.
	const hardScan = filterQueuePageForTab("hardWord", [reported], "cursor-2");
	assert.equal(hardScan.items.length, 0);
	assert.equal(hardScan.shouldAdvanceToFindTier, true);
	assert.equal(hardScan.nextCursor, "cursor-2");

	// Once priority 2 appears, Từ khó stops cursor paging cleanly.
	const hardDone = filterQueuePageForTab(
		"hardWord",
		[hardWord, unreviewed],
		"cursor-3",
	);
	assert.deepEqual(
		hardDone.items.map((item) => item.id),
		[idB],
	);
	assert.equal(hardDone.hasMore, false);

	// Reducer lifecycle: load page 1 -> move selection (j/k) -> load more cursor (deduped) -> tab switch resets cursor.
	let state = createInitialQueueState("unreviewed");
	state = contentReviewReducer(state, {
		type: "LOAD_SUCCESS",
		page: makePage([reported, hardWord], "cursor-2", 3),
		items: [reported, hardWord],
		nextCursor: "cursor-2",
		hasMore: true,
	});
	assert.equal(state.selectedId, idA);
	assert.equal(state.hasMore, true);

	// Move down with j / ArrowDown
	state = contentReviewReducer(state, {
		type: "MOVE_SELECTION",
		direction: "next",
	});
	assert.equal(state.selectedId, idB);
	assert.equal(state.draft?.definition, hardWord.definition);

	// Move up with k / ArrowUp
	state = contentReviewReducer(state, {
		type: "MOVE_SELECTION",
		direction: "prev",
	});
	assert.equal(state.selectedId, idA);

	// Load more appends unique items and keeps current selection
	state = contentReviewReducer(state, { type: "LOAD_MORE_START" });
	assert.equal(state.status, "loadingMore");
	state = contentReviewReducer(state, {
		type: "LOAD_MORE_SUCCESS",
		page: makePage([hardWord, unreviewed], null, 3),
		items: [hardWord, unreviewed],
		nextCursor: null,
		hasMore: false,
	});
	assert.deepEqual(
		state.items.map((item) => item.id),
		[idA, idB, idC],
	);
	assert.equal(state.selectedId, idA);
	assert.equal(state.hasMore, false);

	// Mobile detail selection
	state = contentReviewReducer(state, {
		type: "SELECT_ITEM",
		id: idC,
		openMobileDetail: true,
	});
	assert.equal(state.selectedId, idC);
	assert.equal(state.mobileView, "detail");

	// Switching tabs resets cursor and returns mobile view to queue
	state = contentReviewReducer(state, { type: "SET_TAB", tab: "reported" });
	assert.equal(state.tab, "reported");
	assert.equal(state.nextCursor, null);
	assert.equal(state.mobileView, "queue");

	// 400 invalid cursor resets nextCursor cleanly
	state = contentReviewReducer(state, {
		type: "LOAD_MORE_ERROR",
		error: mapContentReviewError({ status: 400, code: "VALIDATION_ERROR" }, "load"),
		resetCursor: true,
	});
	assert.equal(state.hasMore, false);
	assert.equal(state.nextCursor, null);
	assert.equal(state.loadMoreError?.status, 400);
});

test("conflict handling retains local draft, loads latest version to compare, and supports discard or keep-draft reapply", () => {
	const baseItem = makeItem({
		id: idA,
		definition: "Nghĩa gốc v2.",
		editorialReview: {
			status: "UNREVIEWED",
			version: 2,
			reviewerId: null,
			reviewedAt: null,
			checklist: { meaning: false, example: false, videoMatch: false, rights: false },
			note: "",
		},
	});
	const serverLatest = makeItem({
		id: idA,
		definition: "Nghĩa do chuyên gia khác sửa ở v3.",
		editorialReview: {
			status: "CHANGES_REQUESTED",
			version: 3,
			reviewerId: "51a110ca1d1c700000000088",
			reviewedAt: "2026-12-09T05:00:00.000Z",
			checklist: { meaning: true, example: false, videoMatch: true, rights: false },
			note: "Cần sửa ví dụ",
		},
	});

	let state = createInitialQueueState("unreviewed");
	state = contentReviewReducer(state, {
		type: "LOAD_SUCCESS",
		page: makePage([baseItem]),
		items: [baseItem],
		nextCursor: null,
		hasMore: false,
	});
	state = contentReviewReducer(state, {
		type: "UPDATE_DRAFT",
		patch: {
			definition: "Nghĩa tôi đang biên tập cục bộ.",
			note: "Đã xem kỹ video",
		},
	});
	assert.equal(isDraftDirty(state.items[0], state.draft), true);
	if (!state.draft) throw new Error("Expected active draft");

	// 409 conflict opens dialog and preserves local draft
	state = contentReviewReducer(state, {
		type: "SAVE_CONFLICT",
		item: baseItem,
		localDraft: state.draft,
		intendedStatus: "APPROVED",
	});
	assert.ok(state.conflict);
	assert.equal(state.conflict.loadingLatest, true);
	assert.equal(
		state.conflict.localDraft.definition,
		"Nghĩa tôi đang biên tập cục bộ.",
	);

	// Latest server entry arrives for side-by-side comparison
	state = contentReviewReducer(state, {
		type: "CONFLICT_LATEST_LOADED",
		latestItem: serverLatest,
	});
	assert.equal(state.conflict?.loadingLatest, false);
	assert.equal(state.conflict?.latestItem?.editorialReview.version, 3);

	// Branch A: Keep local draft rebased onto v3 (so next save sends expectedVersion=3)
	const reapplied = contentReviewReducer(state, {
		type: "CONFLICT_RELOAD_KEEP_DRAFT",
	});
	assert.equal(reapplied.conflict, null);
	assert.equal(reapplied.items[0]?.editorialReview.version, 3);
	assert.equal(
		reapplied.draft?.definition,
		"Nghĩa tôi đang biên tập cục bộ.",
	);
	if (!reapplied.items[0] || !reapplied.draft) {
		throw new Error("Expected reapplied item and draft");
	}
	const nextPatch = buildEditorialPatchBody(
		reapplied.items[0],
		reapplied.draft,
		"UNREVIEWED",
	);
	assert.equal(nextPatch.expectedVersion, 3);

	// Branch B: Discard local draft and use server latest
	const discarded = contentReviewReducer(state, {
		type: "CONFLICT_RELOAD_DISCARD",
	});
	assert.equal(discarded.conflict, null);
	assert.equal(discarded.items[0]?.editorialReview.version, 3);
	assert.equal(
		discarded.draft?.definition,
		"Nghĩa do chuyên gia khác sửa ở v3.",
	);
	assert.equal(isDraftDirty(discarded.items[0], discarded.draft), false);
});

test("checklist gating enforces 4 checks, valid video, resolved media rights, and evidenceRef", () => {
	const item = makeItem({
		videoUrl: "/sign-media/abc123.mp4",
		referenceMissing: false,
	});
	const draft = createEditorialDraft(item);

	// Initial draft lacks all 4 checks + has UNKNOWN rights
	const initial = evaluateApprovalReadiness(item, draft);
	assert.equal(initial.canApprove, false);
	assert.ok(initial.blockers.some((b) => b.code === "CHECK_MEANING"));
	assert.ok(initial.blockers.some((b) => b.code === "CHECK_EXAMPLE"));
	assert.ok(initial.blockers.some((b) => b.code === "CHECK_VIDEO"));
	assert.ok(initial.blockers.some((b) => b.code === "CHECK_RIGHTS"));
	assert.ok(initial.blockers.some((b) => b.code === "RIGHTS_UNRESOLVED"));

	// Checking all 4 items with RESTRICTED rights is still blocked
	const restrictedDraft = {
		...draft,
		checklist: { meaning: true, example: true, videoMatch: true, rights: true },
		mediaRights: { state: "RESTRICTED" as const, evidenceRef: "REF-1" },
	};
	assert.equal(
		evaluateApprovalReadiness(item, restrictedDraft).canApprove,
		false,
	);

	// OWNER_APPROVED without evidenceRef is blocked
	const missingEvidence = {
		...restrictedDraft,
		mediaRights: { state: "OWNER_APPROVED" as const, evidenceRef: "   " },
	};
	const missingEvCheck = evaluateApprovalReadiness(item, missingEvidence);
	assert.equal(missingEvCheck.canApprove, false);
	assert.ok(missingEvCheck.blockers.some((b) => b.code === "MISSING_EVIDENCE"));

	// Missing video / referenceMissing blocks approval even with all checks & CLEARED rights
	const readyDraft = {
		...restrictedDraft,
		mediaRights: { state: "CLEARED" as const, evidenceRef: "docs/licenses/VSL400.md" },
	};
	assert.equal(evaluateApprovalReadiness(item, readyDraft).canApprove, true);
	const brokenVideoCheck = evaluateApprovalReadiness(
		{ videoUrl: item.videoUrl, referenceMissing: true },
		readyDraft,
	);
	assert.equal(brokenVideoCheck.canApprove, false);
	assert.ok(brokenVideoCheck.blockers.some((b) => b.code === "MISSING_VIDEO"));

	// Editorial patch body always sends expectedVersion and omits empty evidenceRef
	const draftPatch = buildEditorialPatchBody(item, missingEvidence, "UNREVIEWED");
	assert.equal(draftPatch.expectedVersion, 2);
	assert.equal(draftPatch.status, "UNREVIEWED");
	assert.deepEqual(draftPatch.mediaRights, { state: "OWNER_APPROVED" });
	assert.equal("evidenceRef" in (draftPatch.mediaRights ?? {}), false);

	const approvePatch = buildEditorialPatchBody(
		item,
		{ ...readyDraft, definition: "Nghĩa đã kiểm duyệt chính xác.", note: "Khớp động tác" },
		"APPROVED",
	);
	assert.deepEqual(approvePatch, {
		expectedVersion: 2,
		status: "APPROVED",
		definition: "Nghĩa đã kiểm duyệt chính xác.",
		checklist: { meaning: true, example: true, videoMatch: true, rights: true },
		mediaRights: { state: "CLEARED", evidenceRef: "docs/licenses/VSL400.md" },
		note: "Khớp động tác",
	});
});

test("validates definition, usageExample, note, and computes clean text diffs", () => {
	assert.equal(
		validateReviewFields({ definition: "Ngắn", usageExample: "" }).valid,
		false,
	);
	assert.equal(
		validateReviewFields({
			definition: "Lời chào thông dụng trong giao tiếp.",
			usageExample: "",
			note: "Xem https://evil.example",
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
		note: "  Đã đối chiếu video  ",
	});
	assert.equal(ok.valid, true);
	assert.equal(ok.trimmed.note, "Đã đối chiếu video");

	const diff = computeTextDiff("Lời chào cũ", "Lời chào mới hơn");
	assert.ok(diff.some((s) => s.type === "remove" && s.text.includes("cũ")));
	assert.ok(diff.some((s) => s.type === "add" && s.text.includes("mới")));

	// Safe evidence URL checker blocks javascript: and allows https:
	assert.equal(formatSafeEvidenceUrl("https://example.org/license"), "https://example.org/license");
	assert.equal(formatSafeEvidenceUrl("javascript:alert(1)"), null);
	assert.equal(formatSafeEvidenceUrl("docs/licenses/VSL400.md"), null);

	// Legacy helper still works
	assert.deepEqual(
		buildReviewPatchBody({ definition: "A", usageExample: "B" }),
		{ markReviewed: true },
	);
});

test("enforces review permissions, AI provenance transparency, and error mapping", () => {
	const admin = { id: "a1", isAdmin: true, can: () => true };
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
	assert.match(
		explainReviewPermissionLock(draftOnlyStaff, { status: "PUBLISHED", createdBy: "s2" }),
		/content:publish/,
	);

	const e409 = mapContentReviewError(
		{ status: 409, code: "CONTENT_REVIEW_CONFLICT" },
		"save",
	);
	assert.equal(e409.conflict, true);
	assert.match(e409.message, /Có người vừa cập nhật mục này/);

	const e422 = mapContentReviewError(
		{ status: 422, code: "CONTENT_REVIEW_INVALID" },
		"save",
	);
	assert.equal(e422.invalidReview, true);
	assert.equal(e422.retryable, false);

	const aiApproved = makeItem({
		provenance: {
			originalSource: "AI_DRAFT",
			sourceRef: "",
			importedAt: null,
			generatedAt: null,
			modelVersion: null,
		},
		editorialReview: {
			status: "APPROVED",
			version: 5,
			reviewerId: "a1",
			reviewedAt: "2026-12-09T06:00:00.000Z",
			checklist: { meaning: true, example: true, videoMatch: true, rights: true },
			note: "",
		},
	});
	assert.equal(
		formatAiProvenanceNotice(aiApproved, () => "09/12/2026"),
		"Được tạo từ AI; chuyên gia đã duyệt ngày 09/12/2026.",
	);

	assert.equal(isSafePreviewMediaUrl("/sign-media/demo.mp4"), "/sign-media/demo.mp4");
	assert.equal(isSafePreviewMediaUrl("/sign-media/../secret"), "");
	assert.equal(isAiDraftContent("AI_DRAFT"), true);
	assert.equal(
		AI_DRAFT_TRANSPARENCY_LABEL,
		"Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)",
	);
	assert.equal(decodeContentReviewItem(null), null);
});

test("component contract covers queue tabs, video speed/loop, diff, 409 dialog, keyboard, and permission gating", () => {
	assert.deepEqual(
		QUEUE_TABS.slice(0, 4).map((t) => t.label),
		["Báo sai", "Từ khó", "Chưa duyệt", "Nguồn chưa rõ"],
	);

	const workspaceSrc = readFileSync(
		new URL("./(app)/app/quan-tri/duyet-noi-dung/content-review-workspace.tsx", import.meta.url),
		"utf8",
	);
	assert.match(workspaceSrc, /review-save-draft-btn/);
	assert.match(workspaceSrc, /review-request-changes-btn/);
	assert.match(workspaceSrc, /review-approve-btn/);
	assert.match(workspaceSrc, /adminT\("saveDraft"\)/);
	assert.equal(adminVi.saveDraft, "Lưu nháp");
	assert.match(workspaceSrc, /adminT\("changesRequested"\)/);
	assert.equal(adminVi.changesRequested, "Yêu cầu sửa");
	assert.match(workspaceSrc, /adminT\("approve"\)/);
	assert.equal(adminVi.approve, "Duyệt");
	assert.match(workspaceSrc, /ArrowDown/);
	assert.match(workspaceSrc, /ArrowUp/);
	assert.match(workspaceSrc, /event\.code === "Space"/);
	assert.match(workspaceSrc, /aria-live="polite"/);
	assert.match(workspaceSrc, /canEditSelected && \(/);

	const playerSrc = readFileSync(
		new URL("./(app)/app/quan-tri/duyet-noi-dung/review-video-player.tsx", import.meta.url),
		"utf8",
	);
	assert.match(playerSrc, /\[0\.5, 0\.75, 1\]/);
	assert.match(playerSrc, /review-video-loop-btn/);
	assert.match(playerSrc, /review-video-missing/);

	const conflictSrc = readFileSync(
		new URL("./(app)/app/quan-tri/duyet-noi-dung/review-conflict-dialog.tsx", import.meta.url),
		"utf8",
	);
	assert.match(conflictSrc, /adminT\("someoneJustUpdatedThisEntry"\)/);
	assert.equal(adminVi.someoneJustUpdatedThisEntry, "Có người vừa cập nhật mục này");
	assert.match(conflictSrc, /review-conflict-reload-btn/);
	assert.match(conflictSrc, /review-conflict-reapply-btn/);
	assert.match(conflictSrc, /review-conflict-discard-btn/);

	const diffSrc = readFileSync(
		new URL("./(app)/app/quan-tri/duyet-noi-dung/review-diff-view.tsx", import.meta.url),
		"utf8",
	);
	assert.match(diffSrc, /<del/);
	assert.match(diffSrc, /<ins/);
	assert.match(diffSrc, /adminT\("restoreOriginal"\)/);
	assert.equal(adminVi.restoreOriginal, "Khôi phục gốc");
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
