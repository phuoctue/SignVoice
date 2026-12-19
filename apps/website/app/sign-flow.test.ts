import assert from "node:assert/strict";
import { test } from "node:test";
import { advance, bestResult, captureDuration, empty, fingerChoice, idle, updateHold } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";
import type { Hand, Point } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/hand-landmarks.ts";

function hand(count: number, mirror = false): Hand {
  const points: Point[] = [[.5, .9], [.4,.8], [.3,.7], [.2,.6], [.1,.5]];
  for (let i = 0; i < 4; ++i) {
    const x = .35 + i * .1;
    points.push([x,.6], [x,.45], [x,i < count ? .35 : .5], [x,i < count ? .2 : .65]);
  }
  return { side: mirror ? "Left" : "Right", points: mirror ? points.map(([x,y]) => [1-x,y]) : points };
}

test("only the index, index + middle, or index + middle + ring on one hand count", () => {
  for (const mirror of [true,false]) for (const count of [0,1,2,3,4]) {
    const sample = hand(count, mirror);
    const expected = count === 4 ? 0 : count;
    assert.equal(fingerChoice([sample]), expected);
    sample.points[4] = [.5,.68];
    assert.equal(fingerChoice([sample]), expected);
  }
  const wrong = hand(3);
  wrong.points[12] = [.45,.65];
  assert.equal(fingerChoice([wrong]), 0);
  assert.equal(fingerChoice([hand(1), hand(2)]), 0);
  assert.equal(fingerChoice([{...hand(2), points: []}]), 0);
});

test("only a continuous 700 ms hold on an available result selects it", () => {
  for (const phase of ["idle","countdown","capturing","recognising","paused"] as const) {
    assert.equal(updateHold(null, phase, [hand(1)], 3, 0), null);
  }
  const start = updateHold(null, "results", [hand(2)], 3, 0);
  const middle = updateHold(start, "results", [hand(2)], 3, 350);
  assert.equal(middle?.progress, .5);
  assert.equal(updateHold(middle, "results", [hand(2)], 3, 700)?.progress, 1);
  assert.equal(updateHold(middle, "results", [hand(3)], 3, 700)?.progress, 0);
  assert.equal(updateHold(middle, "results", [hand(2)], 3, 800)?.progress, 0);
  assert.equal(updateHold(middle, "results", [], 3, 700), null);
  assert.equal(updateHold(middle, "results", [hand(2)], 1, 700), null);
});

test("pause is countdown-only, resume restarts at three and empty captures also finish", () => {
  let step = advance(idle, "start");
  step = advance(advance(step, "tick"), "tap");
  assert.equal(advance(step, "tick").phase, "paused");
  step = advance(step, "tap");
  for (const seconds of [3,2,1]) {
    assert.deepEqual(step, { phase: "countdown", seconds });
    step = advance(step, "tick");
  }
  assert.equal(step.phase, "capturing");
  assert.equal(advance(step, "tap"), step);
  assert.equal(step.seconds, 3);
  for (let i=0; i<3; ++i) step = advance(step, "tick");
  assert.equal(step.phase, "recognising");
  step = advance(step, "tick");
  assert.equal(step.phase, "results");
  assert.equal(advance(step, "start").seconds, 3);
  assert.equal(advance(step, "stop"), idle);
});

test("saved capture duration accepts only half seconds in range", () => {
  for (const value of [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6]) assert.equal(captureDuration(value), value);
  for (const value of [null, "4", 0, 1.5, 3.1, 6.5, Infinity, NaN]) assert.equal(captureDuration(value), 3);
});

test("use the strongest complete shortlist and prefer confirmed words", () => {
  const uncertain = { label: null, candidates: [{label:"a", score:.95}], notSure:true };
  const confirmed = { label:"b", candidates:[{label:"b",score:.7}], notSure:false };
  assert.equal(bestResult(empty, uncertain), uncertain);
  assert.equal(bestResult(uncertain, confirmed), confirmed);
  assert.equal(bestResult(confirmed, uncertain), confirmed);
  assert.equal(bestResult(confirmed, empty), confirmed);
});
