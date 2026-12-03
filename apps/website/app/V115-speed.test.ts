import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ActiveSpan } from "../lib/sign-practice/capture/active-span.ts";
import { extractClip } from "../lib/sign-practice/capture/extractor.ts";
import { adaptD1Template, matchSign } from "../lib/sign-practice/matcher.ts";
import { normalizeClip } from "../lib/sign-practice/normalize.ts";
import type { LandmarkFrame } from "../lib/sign-practice/types.ts";

const golden = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/python-golden.json",
			import.meta.url,
		),
		"utf8",
	),
);
const unpack = (data: string) => {
	const bytes = Buffer.from(data, "base64");
	return Array.from({ length: bytes.length / 8 }, (_, i) =>
		bytes.readDoubleLE(i * 8),
	);
};
const hands = unpack(golden.handsF64LE),
	pose = unpack(golden.poseF64LE);
export function goldenFrames(duration = 700): LandmarkFrame[] {
	return Array.from({ length: 8 }, (_, t) => ({
		timestampMs: (t * duration) / 7,
		hands: [0, 1].map((h) =>
			Array.from({ length: 21 }, (_, j) =>
				hands.slice(t * 126 + h * 63 + j * 3, t * 126 + h * 63 + j * 3 + 3),
			),
		),
		pose: Array.from({ length: 33 }, (_, j) =>
			pose.slice(t * 132 + j * 4, t * 132 + j * 4 + 4),
		),
	}));
}
const packed = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/d1-packed.json",
			import.meta.url,
		),
		"utf8",
	),
);
const template = await adaptD1Template(packed, {
	dominantHand: "right",
	motion: "dynamic",
	reviewed: true,
});

test("V115 complete 400ms and 280ms signs survive segmentation and the 50% matcher", () => {
	for (const duration of [700, 600, 400, 280]) {
		const span = new ActiveSpan();
		for (const frame of goldenFrames(duration)) span.push(frame, 1);
		const selected = span.finish();
		assert.deepEqual(selected.reasons, [], `${duration}ms span`);
		const clip = extractClip(selected.frames, 1, "right");
		const match = matchSign({ ...clip, mask: clip.observedMask }, template);
		assert.equal(match.passed(0.5), true, `${duration}ms: ${match.reasons}`);
	}
});

test("V115 flashes, insufficient samples, frozen and no-hands remain unscorable", () => {
	for (const kind of ["flash", "few", "frozen", "no-hands"]) {
		const span = new ActiveSpan();
		const frames = goldenFrames(kind === "flash" ? 200 : 400);
		if (kind === "few") frames.splice(4);
		for (const frame of frames)
			span.push(
				{
					...frame,
					hands:
						kind === "no-hands"
							? [null, null]
							: kind === "frozen"
								? frames[0].hands
								: frame.hands,
				},
				1,
			);
		assert.ok(span.finish().reasons.length, kind);
	}
});

test("V115 explicit left-hand adaptation also passes at fast signing speeds", () => {
	for (const duration of [400, 280]) {
		const frames = goldenFrames(duration).map((frame) => ({
			...frame,
			hands: [...frame.hands]
				.reverse()
				.map((h) => h?.map(([x, y, z]) => [1 - x, y, z]) ?? null),
			pose: frame.pose.map(([x, y, z, v]) => [1 - x, y, z, v]),
		}));
		const query = normalizeClip(
			{
				frames,
				aspect: 1,
				fps: 7000 / duration,
				mirrored: false,
				dominantHand: "left",
			},
			{
				frames: 32,
				targetDominantHand: "right",
				adaptDominantHand: true,
				allowMirror: true,
			},
		);
		assert.equal(
			matchSign(query, { ...template, allowMirror: true }).passed(0.5),
			true,
		);
		assert.equal(
			matchSign(query, { ...template, allowMirror: false }).passed(0.5),
			false,
		);
	}
});
