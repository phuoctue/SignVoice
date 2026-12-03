import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptD1Template, decodeTemplate, matchSign } from "../lib/sign-practice/matcher.ts";


const packed = JSON.parse(readFileSync(new URL("../lib/sign-practice/__fixtures__/chao-co.json", import.meta.url), "utf8"));
const template = await adaptD1Template(packed, { dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true });

test("V101 real chào cờ accepts face occlusion only during reference hand-over-face", () => {
  const query = decodeTemplate(template);
  let occluded = 0;
  for (let t = 0; t < query.frames; t++) if (t >= 8 && t <= 24) {
    query.mask.fill(0, t * 134 + 130, t * 134 + 132);
    occluded++;
  }
  assert.ok(occluded > query.frames * .2, "exercise the former 80% face gate");
  const result = matchSign(query, template);
  assert.equal(result.quality.usable, true, result.reasons.join(","));
  assert.ok(result.score > .99);
  assert.equal(result.passed(.8), true);
});

test("V101 occlusion exemption preserves face, shoulder, hand and wrong-sign rejection", () => {
  const face = decodeTemplate(template);
  for (let t = 0; t < face.frames; t++) face.mask.fill(0, t * 134 + 130, t * 134 + 132);
  assert.ok(matchSign(face, template).reasons.includes("FACE_COVERAGE"));
  const shoulders = decodeTemplate(template);
  shoulders.capture.poseCoverage = .79;
  assert.ok(matchSign(shoulders, template).reasons.includes("POSE_COVERAGE"));
  const hands = decodeTemplate(template);
  hands.mask.fill(0);
  assert.equal(matchSign(hands, template).passed(0), false);
  const wrong = decodeTemplate(template);
  for (let i = 0; i < wrong.features.length; i++) if (i % 134 < 130) wrong.features[i] += 1;
  assert.equal(matchSign(wrong, template).passed(.8), false);
});
