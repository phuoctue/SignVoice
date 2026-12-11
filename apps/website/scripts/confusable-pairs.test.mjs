import assert from "node:assert/strict";
import test from "node:test";
import { csv, rankPairs } from "./confusable-pairs.mjs";

test("normalizes Vietnamese aliases and refuses incomplete matrices", () => {
	const items = [
		item("a", ["CHÀO", "hi"]),
		item("b", ["cha\u0300o"]),
		item("c", ["other"]),
	];
	const matrix = {
		targets: items,
		rows: items.map((x) => ({
			source: x.id,
			variant: "normal",
			scores: [1, 0.8, 0.7],
		})),
	};
	assert.equal(rankPairs("topic", items, matrix).length, 2);
	assert.throws(
		() => rankPairs("topic", items, { ...matrix, rows: [] }),
		/Incomplete/,
	);
});

const item = (id, words, shape = id) => ({ id, words, template: { shape } });
test("ranks unique pairs by both directions, excludes aliases, duplicate shapes and missing topics", () => {
	const items = [
		item("a", ["A"]),
		item("b", ["B"]),
		item("c", [" a  "]),
		item("d", ["D"], "a"),
		item("e", ["E"]),
	];
	const matrix = {
		targets: items,
		rows: items.map((x, i) => ({
			source: x.id,
			variant: "normal",
			scores: items.map((_, j) => (i === j ? 1 : (i + j) / 10)),
		})),
	};
	const rows = rankPairs("topic", items, matrix);
	assert.equal(rows.length, 8);
	assert.equal(rows[0].leftId, "d");
	assert.equal(rows[0].rightId, "e");
	assert.ok(Math.abs(rows[0].score - 0.7) < 1e-12);
	assert.ok(
		!rows.some((x) => x.leftId === "a" && ["c", "d"].includes(x.rightId)),
	);
	assert.deepEqual(rankPairs("", items, matrix), []);
});
test("mean uses asymmetric scores and CSV quotes editorial text", () => {
	const items = [item("a", ['word, "one"']), item("b", ["two"])];
	const rows = rankPairs("topic", items, {
		targets: items,
		rows: [
			{ source: "a", variant: "normal", scores: [1, 0.2] },
			{ source: "b", variant: "normal", scores: [0.8, 1] },
		],
	});
	assert.equal(rows[0].score, 0.5);
	assert.match(csv(rows), /"word, ""one"""/);
	assert.match(csv(rows), /landmark/);
});
