import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { shouldShowMistakesPager } from "../lib/learning-mistakes.ts";
import {
	decodeSentenceMistakes,
	sentenceMistakeHref,
	sentenceMistakeTarget,
	sentenceMistakeExerciseLabel,
} from "../lib/sentence-mistakes.ts";

const unitId = "a".repeat(24),
	topicId = "b".repeat(24);
const item = {
	unitId,
	topicId,
	contentVersion: 2,
	title: "Bài tập câu",
	topicName: "Giao tiếp hằng ngày",
	exerciseTypes: ["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"],
	available: true,
	unavailableReason: null,
	resolved: false,
	attempts: 2,
	misses: 1,
	lastWrongAt: "2026-12-09T00:00:00.000Z",
	lastReviewedAt: "2026-12-10T00:00:00.000Z",
};
const data = {
	items: [item],
	windowDays: 7,
	counts: { total: 1, unresolved: 1, resolved: 0, unavailable: 0 },
	pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};
test("strict sentence notebook decoder includes unavailable rows outside actionable counts", () => {
	assert.deepEqual(decodeSentenceMistakes(data), data);
	assert.equal(decodeSentenceMistakes({ ...data, windowDays: 90 }), undefined);
	assert.equal(
		decodeSentenceMistakes({
			...data,
			items: [{ ...item, contentVersion: 0 }],
		}),
		undefined,
	);
	assert.equal(
		decodeSentenceMistakes({ ...data, items: [{ ...item, available: false }] }),
		undefined,
	);
	assert.equal(
		decodeSentenceMistakes({ ...data, counts: { ...data.counts, total: 2 } }),
		undefined,
	);
	const unavailable = {
		...item,
		available: false,
		unavailableReason: "VERSION_CHANGED",
	};
	assert.ok(
		decodeSentenceMistakes({
			...data,
			items: [unavailable],
			counts: { total: 0, unresolved: 0, resolved: 0, unavailable: 1 },
		}),
	);
	assert.equal(sentenceMistakeHref(unavailable), undefined);
	assert.equal(
		sentenceMistakeHref(item),
		`/app/tu-dien/chu-de/${topicId}/cau?unit=${unitId}&version=2`,
	);
});
test("sentence labels require a topic and recognized distinct exercise types", () => {
	assert.equal(sentenceMistakeExerciseLabel(['WATCH_AND_PICK_MEANING']), 'Hiểu nghĩa');
	assert.equal(sentenceMistakeExerciseLabel(['ARRANGE_SIGNS']), 'Sắp xếp');
	assert.equal(sentenceMistakeExerciseLabel(['ARRANGE_SIGNS', 'WATCH_AND_PICK_MEANING']), 'Hiểu nghĩa · Sắp xếp');
	for (const patch of [
		{ topicName: undefined },
		{ exerciseTypes: [] },
		{ exerciseTypes: ["CAMERA"] },
		{ exerciseTypes: ["ARRANGE_SIGNS", "ARRANGE_SIGNS"] },
	]) {
		assert.equal(
			decodeSentenceMistakes({ ...data, items: [{ ...item, ...patch }] }),
			undefined,
		);
	}
});
test("notebook target never falls back to another unit or content version", () => {
	const units = [
		{ id: unitId, contentVersion: 2 },
		{ id: topicId, contentVersion: 1 },
	];
	assert.equal(sentenceMistakeTarget(units, unitId, 2), unitId);
	assert.throws(() => sentenceMistakeTarget(units, unitId, 1));
	assert.throws(() => sentenceMistakeTarget(units, "c".repeat(24), 1));
});
test("mistakes pager stays hidden when empty or single page", () => {
	assert.equal(shouldShowMistakesPager({ total: 0, totalPages: 0 }), false);
	assert.equal(shouldShowMistakesPager({ total: 0, totalPages: 1 }), false);
	assert.equal(shouldShowMistakesPager({ total: 1, totalPages: 1 }), false);
	assert.equal(shouldShowMistakesPager({ total: 20, totalPages: 1 }), false);
	assert.equal(shouldShowMistakesPager({ total: 21, totalPages: 2 }), true);
});

test("mistakes filter row allows wrapping so 200% text does not overflow buttons", () => {
	const css = readFileSync(
		new URL("./(app)/app/tu-dien/so-loi/mistakes-notebook.css", import.meta.url),
		"utf8",
	);
	const segBlock = css.match(/\.mistakes-segmented\s*\{([^}]*)\}/)?.[1] ?? "";
	const btnBlock = css.match(/\.mistakes-filter-btn\s*\{([^}]*)\}/)?.[1] ?? "";
	assert.match(segBlock, /flex-wrap:\s*wrap/, ".mistakes-segmented must wrap when labels grow");
	assert.doesNotMatch(btnBlock, /white-space:\s*nowrap/, ".mistakes-filter-btn must not clip with nowrap");
	assert.match(btnBlock, /white-space:\s*normal/, ".mistakes-filter-btn must allow label wrapping");
	const minH = Number(btnBlock.match(/min-height:\s*(\d+)px/)?.[1] ?? 0);
	assert.ok(minH >= 44, `.mistakes-filter-btn min-height must be >= 44px, got ${minH}`);
});
