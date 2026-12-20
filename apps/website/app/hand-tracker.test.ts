import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import { HandSelection } from "../lib/hand-selection.ts";
import type { Tracker, TrackerOptions } from "../lib/asl/tracker-core.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const code = transformSync(readFileSync(new URL("../lib/asl/tracker-core.ts", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript" } }, module: { type: "commonjs" },
}).code;
const fixture = JSON.parse(readFileSync(new URL("../lib/sign-practice/__fixtures__/hand-selection.json", import.meta.url), "utf8"));

for (const [featureSet, mismatch] of [["hands_pose", false], ["hands_pose_lips", false], ["hands_pose_lips", true]] as const) test(`ASL ${featureSet} filters before assembling model features (identity mismatch: ${mismatch}) and closes all graphs`, async () => {
  const hand = fixture.hand.map(([x, y, z]: number[]) => ({ x, y, z }));
  const intruder = hand.map((p: { x: number; y: number; z: number }) => ({ x: .1 + (p.x - .48) * .2, y: .3 + (p.y - .68) * .2, z: p.z }));
  const primary = Array.from({ length: 33 }, () => ({ x: .5, y: .35, z: 0, visibility: 1 }));
  primary[11] = { x: .33, y: .5, z: 0, visibility: 1 };
  primary[12] = { x: .67, y: .5, z: 0, visibility: 1 };
  primary[15] = { ...hand[0], visibility: 1 };
  primary[16] = { x: .7, y: .8, z: 0, visibility: 1 };
  const background = primary.map(p => ({ ...p, x: .1 + (p.x - .5) * .4, y: p.y * .4 }));
  const closed: string[] = [], options: { numHands?: number; numPoses?: number }[] = [];
  const factory = (name: string, result: unknown) => ({ createFromOptions: async (_files: unknown, opts: { numHands?: number; numPoses?: number }) => {
    options.push(opts);
    return { detectForVideo: () => result, close: () => closed.push(name) };
  } });
  const tasks = {
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: factory("hand", { landmarks: [intruder, hand], handedness: [[{ categoryName: "Right", score: .99 }], [{ categoryName: "Left", score: .99 }]] }),
    PoseLandmarker: factory("pose", { landmarks: [background, primary] }),
    HolisticLandmarker: factory("holistic", { leftHandLandmarks: [hand], rightHandLandmarks: [intruder], poseLandmarks: [mismatch ? background : primary], faceLandmarks: [hand] }),
  };
  const exports = {} as { createTracker(options: TrackerOptions): Promise<Tracker> };
  runInNewContext(code, { exports, fetch: async () => new Response(new Uint8Array([0])), ReadableStream, Uint8Array,
    require(name: string) {
      if (name === "@mediapipe/tasks-vision") return tasks;
      if (name === "../hand-selection") return { HandSelection };
      if (name === "./assets") return { assetUrl: () => "https://assets.test/" };
      if (name === "./assemble") return { assembleFrame: (input: unknown) => input };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  const tracker = await exports.createTracker({ delegate: "CPU", featureSet });
  const image = { width: 640, height: 480 } as ImageBitmap;
  const frame = (stamp: number) => tracker.detect(image, stamp).frame as unknown as { hands: unknown[]; face?: unknown[] };
  assert.equal(frame(0).hands.length, 0);
  assert.equal(frame(125).hands.length, mismatch ? 0 : 1);
  if (mismatch) assert.equal(frame(250).face, null);
  assert.ok(options.some(o => o.numPoses === 3));
  if (featureSet === "hands_pose") assert.ok(options.some(o => o.numHands === 4));
  tracker.close();
  assert.ok(closed.includes("pose"));
  assert.equal(closed.length, 2);
});
