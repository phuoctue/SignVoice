import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHandPaths,
  interpolateXinChaoPose,
  XIN_CHAO_KEYFRAMES,
  XIN_CHAO_STATIC_POSE_INDEX,
} from "./xin-chao-keyframes.ts";

test("xin chào hand demo keyframes each contain 21 valid 2D joints in SVG bounds", () => {
  assert.ok(XIN_CHAO_KEYFRAMES.length >= 20 && XIN_CHAO_KEYFRAMES.length <= 30,
    `expected 20-30 keyframes, got ${XIN_CHAO_KEYFRAMES.length}`);
  assert.ok(XIN_CHAO_STATIC_POSE_INDEX >= 0 && XIN_CHAO_STATIC_POSE_INDEX < XIN_CHAO_KEYFRAMES.length);

  for (const [frameIndex, frame] of XIN_CHAO_KEYFRAMES.entries()) {
    assert.equal(frame.length, 21, `keyframe ${frameIndex} must have exactly 21 joints`);
    for (const [jointIndex, point] of frame.entries()) {
      assert.equal(point.length, 2, `keyframe ${frameIndex} joint ${jointIndex} must be [x, y]`);
      const [x, y] = point;
      assert.ok(Number.isFinite(x) && x >= 0 && x <= 360, `x out of bounds at ${frameIndex}:${jointIndex}: ${x}`);
      assert.ok(Number.isFinite(y) && y >= 0 && y <= 270, `y out of bounds at ${frameIndex}:${jointIndex}: ${y}`);
    }
  }
});

test("xin chào pose interpolation preserves 21 joints and traces forehead salute motion", () => {
  for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
    const pose = interpolateXinChaoPose(progress);
    assert.equal(pose.length, 21);
    const paths = buildHandPaths(pose);
    assert.ok(paths.palm.startsWith("M"));
    assert.ok(paths.bones.startsWith("M"));
    assert.ok(paths.joints.startsWith("M"));
    assert.ok(paths.tips.startsWith("M"));
  }

  const startWrist = XIN_CHAO_KEYFRAMES[0][0];
  const foreheadTip = XIN_CHAO_KEYFRAMES[XIN_CHAO_STATIC_POSE_INDEX][12];
  const outwardTip = XIN_CHAO_KEYFRAMES[16][12];
  // Hand rises steeply from rest to forehead, then sweeps outward/left like a salute.
  assert.ok(startWrist[1] - foreheadTip[1] > 100, "hand must rise toward forehead");
  assert.ok(foreheadTip[0] - outwardTip[0] > 40, "hand must move outward from forehead");
});
