import assert from "node:assert/strict";
import test from "node:test";
import { editorialRows, frozenPose, toCsv } from "./camera-two-hand-audit.mjs";

test("frozen sweep preserves timestamps and missing hands without mutating capture", () => {
	const frames = Array.from({ length: 14 }, (_, i) => ({ timestampMs: i * 40, hands: [[[i, 2, 3]], null], pose: [[i, 0, 0, 1]] }));
	const before = JSON.stringify(frames), frozen = frozenPose(frames, .005);
	assert.equal(frozen[0].hands[0][0][0], 12);
	assert.equal(frozen[0].hands[0][0][1], 2.005);
	assert.equal(frozen[1].hands[1], null);
	assert.equal(frozen[13].timestampMs, 520);
	assert.deepEqual(frozen[1].pose, [[12, 0, 0, 1]]);
	assert.equal(JSON.stringify(frames), before);
});

test("editorial queue separates an unseen other hand from a visible resting hand", () => {
	const item = (seen) => {
		const mask = new Uint8Array(4 * 134), features = new Float64Array(mask.length);
		for (let t = 0; t < 4; t++) {
			mask.fill(1, t * 134 + 128, t * 134 + 130);
			features[t * 134 + 129] = .2;
			if (seen) { mask.fill(1, t * 134 + 126, t * 134 + 128); features[t * 134 + 127] = 1; }
		}
		return { id: seen ? "seen" : "unseen", entries: [{ word: 'a,"b' }], clip: { frames: 4, mask, features } };
	};
	const shapeOnly = item(false);
	shapeOnly.id = "shape-only";
	shapeOnly.clip.mask[0] = 1;
	const rows = editorialRows([item(false), item(true), shapeOnly]);
	assert.equal(rows.length, 2);
	assert.equal(rows[0].mediaId, "unseen");
	assert.equal(rows[0].activeHand, "right");
	assert.equal(rows[0].status, "DRAFT_OWNER_REVIEW");
	assert.ok(toCsv(rows).includes('"a,""b"'));
});
