import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHandPaths,
  interpolateXinChaoPose,
  XIN_CHAO_FACE,
  XIN_CHAO_KEYFRAMES,
  XIN_CHAO_STATIC_POSE_INDEX,
} from "./xin-chao-keyframes.ts";

test("xin chào hand demo keyframes each contain 21 valid, non-clumped 2D joints in SVG bounds", () => {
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
    // Every pair of joints must be clearly separated (>= 6.5 px) and hand span must be large (>= 80 px).
    let minPairDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < frame.length; i++) {
      for (let j = i + 1; j < frame.length; j++) {
        const d = Math.hypot(frame[i][0] - frame[j][0], frame[i][1] - frame[j][1]);
        if (d < minPairDist) minPairDist = d;
      }
    }
    const handSpan = Math.hypot(frame[12][0] - frame[0][0], frame[12][1] - frame[0][1]);
    assert.ok(minPairDist >= 6.5, `joints clumped at keyframe ${frameIndex}: min dist ${minPairDist}`);
    assert.ok(handSpan >= 80, `hand too small at keyframe ${frameIndex}: span ${handSpan}`);
  }
});

test("xin chào face silhouette is horizontally centred on the 360x270 axis with valid head, eyes, and forehead anchor", () => {
  const [vw, vh] = XIN_CHAO_FACE.viewBox;
  assert.equal(vw, 360);
  assert.equal(vh, 270);
  const { head, eyes, foreheadTarget, neckPath, shouldersPath, browsPath, nosePath, mouthPath, motionGuidePath, motionArrowPath } = XIN_CHAO_FACE;
  assert.equal(head.cx, vw / 2, "head must sit on the horizontal centre axis (cx = 180)");
  assert.ok(head.cx - head.rx >= 0 && head.cx + head.rx <= vw);
  assert.ok(head.cy - head.ry >= 0 && head.cy + head.ry <= vh);
  assert.equal(eyes.length, 2);
  assert.equal((eyes[0].cx + eyes[1].cx) / 2, head.cx, "eyes must be symmetric around head.cx");
  for (const eye of eyes) {
    assert.ok(eye.cx > head.cx - head.rx && eye.cx < head.cx + head.rx);
    assert.ok(eye.cy > head.cy - head.ry && eye.cy < head.cy + head.ry);
    assert.ok(eye.r > 0);
  }
  assert.equal(foreheadTarget.length, 2);
  // Static pose middle fingertip touches near the forehead target anchor.
  const staticTip12 = XIN_CHAO_KEYFRAMES[XIN_CHAO_STATIC_POSE_INDEX][12];
  assert.ok(Math.hypot(staticTip12[0] - foreheadTarget[0], staticTip12[1] - foreheadTarget[1]) < 6,
    `static pose tip12 (${staticTip12}) must align with forehead target (${foreheadTarget})`);
  for (const path of [neckPath, shouldersPath, browsPath, nosePath, mouthPath, motionGuidePath, motionArrowPath]) {
    assert.ok(typeof path === "string" && path.startsWith("M"));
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

  const startTip = XIN_CHAO_KEYFRAMES[0][12];
  const foreheadTip = XIN_CHAO_KEYFRAMES[XIN_CHAO_STATIC_POSE_INDEX][12];
  const outwardTip = XIN_CHAO_KEYFRAMES[15][12];
  // Hand rises steeply from lower chest to forehead, then sweeps outward/left like a salute.
  assert.ok(startTip[1] - foreheadTip[1] > 90, "hand must rise toward forehead");
  assert.ok(foreheadTip[0] - outwardTip[0] > 50, "hand must move outward from forehead");
});
