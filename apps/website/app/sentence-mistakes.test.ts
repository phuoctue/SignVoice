import assert from "node:assert/strict";
import test from "node:test";
import {
	decodeSentenceMistakes,
	sentenceMistakeHref,
	sentenceMistakeTarget,
} from "../lib/sentence-mistakes.ts";

const unitId = "a".repeat(24),
	topicId = "b".repeat(24);
const item = {
	unitId,
	topicId,
	contentVersion: 2,
	title: "Bài tập câu",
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
test("notebook target never falls back to another unit or content version", () => {
	const units = [
		{ id: unitId, contentVersion: 2 },
		{ id: topicId, contentVersion: 1 },
	];
	assert.equal(sentenceMistakeTarget(units, unitId, 2), unitId);
	assert.throws(() => sentenceMistakeTarget(units, unitId, 1));
	assert.throws(() => sentenceMistakeTarget(units, "c".repeat(24), 1));
});
