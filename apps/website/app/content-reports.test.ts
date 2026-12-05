import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeContentReports } from "../lib/content-reports.ts";
import { decodeAdminStats } from "./(app)/app/quan-tri/quan-tri-data.ts";

test("dashboard decodes report groups and safely defaults missing states", () => {
	assert.deepEqual(
		decodeAdminStats({
			reports: { open: 2, inReview: 1, resolved: 3, rejected: 0 },
		}).reports,
		{ open: 2, inReview: 1, resolved: 3, rejected: 0 },
	);
	assert.deepEqual(decodeAdminStats({ reports: { open: -1 } }).reports, {
		open: 0,
		inReview: 0,
		resolved: 0,
		rejected: 0,
	});
});

test("report decoder preserves deleted entry and reporter display name, rejects malformed API data", () => {
	const row = {
		_id: "a".repeat(24),
		entryId: "b".repeat(24),
		entryTitle: "Mục từ đã xóa",
		entryDeleted: true,
		reason: "OTHER",
		description: "QA",
		status: "OPEN",
		reporter: { displayName: "QA" },
		resolutionNote: "",
		handlerName: null,
		handledAt: null,
	};
	assert.deepEqual(decodeContentReports({ items: [row], total: 1 }), {
		items: [row],
		total: 1,
	});
	for (const bad of [
		null,
		{ items: [], total: "1" },
		{ items: [{ ...row, reporter: {} }], total: 1 },
		{ items: [{ ...row, status: "unknown" }], total: 1 },
		{ items: [{ ...row, reason: "unknown" }], total: 1 },
	])
		assert.equal(decodeContentReports(bad), undefined);
});
