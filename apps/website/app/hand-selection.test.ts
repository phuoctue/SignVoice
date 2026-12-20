import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HandSelection, handSize, primaryPose, type Landmark } from "../lib/hand-selection.ts";

const fixture = JSON.parse(readFileSync(new URL("../lib/sign-practice/__fixtures__/hand-selection.json", import.meta.url), "utf8"));
const hand: Landmark[] = fixture.hand.map(([x, y, z]: number[]) => ({ x, y, z }));
function pose(scale = 1, x = .5) {
  const p = Array.from({ length: 33 }, () => ({ x, y: .45, z: 0, visibility: 1 }));
  p[11] = { x: x - .17 * scale, y: .5, z: 0, visibility: 1 };
  p[12] = { x: x + .17 * scale, y: .5, z: 0, visibility: 1 };
  return p;
}
const move = (scale = 1, x = 0, y = 0) => hand.map(p => ({ x: .48 + (p.x - .48) * scale + x, y: .68 + (p.y - .68) * scale + y, z: 0 }));

test("a primary wrist wins against a nearby secondary wrist, including mirrored inputs", () => {
  for (const mirrored of [false, true]) {
    for (const wrist of [15, 16]) {
      const primary = pose(), background = pose(.252 / .34, .8);
      primary[wrist] = { x: .65, y: .52, z: 0, visibility: 1 };
      background[wrist] = { x: .73, y: .52, z: 0, visibility: 1 };
      const hands = [{ points: move(.26, .17, -.16) }, { points: move(.22, .25, -.16) }];
      if (mirrored) for (const points of [primary, background, ...hands.map(h => h.points)]) for (const p of points) p.x = 1 - p.x;
      for (const bodies of [[primary, background], [background, primary]]) {
        for (const reverse of [false, true]) {
          const filter = new HandSelection();
          for (const stamp of [0, 125, 250, 375]) {
            const result = filter.select(reverse ? [...hands].reverse() : hands, bodies, 1, stamp);
            assert.equal(result.pose, primary);
            assert.deepEqual(result.indices, reverse ? [1] : [0]);
          }
        }
      }
    }
  }
});

test("a secondary wrist must be strictly closer in shoulder widths; primary wins ties", () => {
  for (const mirrored of [false, true]) {
    for (const [primaryX, backgroundX, backgroundWidth, expected] of [[.59, .70, .252, [0]], [.59, .69, .252, []], [.65, .65, .252, [0]], [.59, .68, .1, [0]]] as const) {
      const primary = pose(), background = pose(backgroundWidth / .34, .8);
      primary[15] = { x: primaryX, y: .52, z: 0, visibility: 1 };
      background[15] = { x: backgroundX, y: .52, z: 0, visibility: 1 };
      const hands = [{ points: move(.26, .17, -.16) }];
      if (mirrored) for (const points of [primary, background, hands[0].points]) for (const p of points) p.x = 1 - p.x;
      const filter = new HandSelection();
      for (const stamp of [0, 125, 250, 375]) assert.deepEqual(filter.select(hands, [primary, background], 1, stamp).indices, expected);
    }
  }
});

test("a background wrist never chooses the primary while foreground hands are down", () => {
  const primary = pose(), background = pose(.252 / .34, .8);
  primary[15] = { x: .4, y: .94, z: 0, visibility: 1 };
  primary[16] = { x: .6, y: .94, z: 0, visibility: 1 };
  background[15] = { x: .8, y: .45, z: 0, visibility: 1 };
  const hands = [{ points: move(.5, .32, -.23) }];
  for (const primed of [false, true]) {
    for (const bodies of [[primary, background], [background, primary]]) {
      const filter = new HandSelection();
      if (primed) filter.select([], [primary], 1, -125);
      for (const stamp of [0, 125, 250, 375]) {
        const result = filter.select(hands, bodies, 1, stamp);
        assert.equal(result.pose, primary);
        assert.deepEqual(result.indices, []);
      }
    }
  }
});

test("a gap then primary wrist acceptance emits only the current hand", () => {
  const filter = new HandSelection(), primary = pose(), points = move(.3);
  assert.deepEqual(filter.select([{ points, side: "left" }], [primary], 1, 0).indices, []);
  assert.deepEqual(filter.select([], [primary], 1, 125).indices, []);
  primary[15] = { ...points[0], visibility: 1 };
  assert.deepEqual(filter.select([{ points, side: "left" }], [primary], 1, 250).indices, [0]);
  assert.deepEqual(filter.select([], [primary], 1, 375).indices, []);
});

test("a secondary wrist beats a nearby primary forearm but not an exact tie", () => {
  for (const mirrored of [false, true]) {
    for (const [armY, expected] of [[.45, [0]], [.46, []]] as const) {
      const primary = pose(), background = pose(.252 / .34, .8);
      primary[13] = { x: .2, y: armY, z: 0, visibility: 1 };
      primary[15] = { x: .9, y: armY, z: 0, visibility: 1 };
      background[15] = { x: .8, y: .45, z: 0, visibility: 1 };
      const hands = [{ points: move(.5, .32, -.23) }];
      if (mirrored) for (const points of [primary, background, hands[0].points]) for (const p of points) p.x = 1 - p.x;
      const filter = new HandSelection();
      for (const stamp of [0, 125, 250, 375]) assert.deepEqual(filter.select(hands, [primary, background], 1, stamp).indices, expected);
    }
  }
});

test("the first primary wrist or forearm observation is immediate even for a small hand", () => {
  const primary = pose();
  primary[13] = { x: .2, y: .68, z: 0, visibility: 1 };
  primary[15] = { x: .9, y: .68, z: 0, visibility: 1 };
  primary[14].visibility = primary[16].visibility = 0;
  for (const points of [move(.2), move(.2, .42)]) {
    assert.deepEqual(new HandSelection().select([{ points }], [primary], 1, 0).indices, [0]);
  }
});

test("the only large plausible hand is immediate without pose; a small hand still waits", () => {
  assert.deepEqual(new HandSelection().select([{ points: hand }], [], 1, 0).indices, [0]);
  assert.deepEqual(new HandSelection().select([{ points: move(.2) }], [], 1, 0).indices, []);
});

test("foreground geometry and three consecutive wins stabilize primary identity", () => {
  const primary = pose(.7, .3), other = pose(.7, .8), filter = new HandSelection();
  const current = [{ points: move(.5, -.18) }], challenger = [{ points: move(.5, .32) }];
  primary[15] = { ...current[0].points[0], visibility: 1 };
  other[15] = { ...challenger[0].points[0], visibility: 1 };
  assert.equal(filter.select(current, [other, primary], 1, 0).pose, primary);
  [other[11], other[12]] = [pose(1.3, .8)[11], pose(1.3, .8)[12]];
  for (const [i, expected] of [primary, primary, other].entries()) {
    assert.equal(filter.select(challenger, i % 2 ? [primary, other] : [other, primary], 1, (i + 1) * 125).pose, expected);
  }
  filter.reset();
  assert.equal(filter.select(current, [primary], 1, 0).pose, primary);
  assert.equal(filter.select(current, [], 1, 125).pose, undefined);
});

test("foreground identity beats a background wrist when acquiring the signer", () => {
  const primary = pose(.65, .8), other = pose(1, .3), hands = [{ points: move(.5, .32) }];
  primary[15] = { ...hands[0].points[0], visibility: 1 };
  assert.equal(new HandSelection().select(hands, [other, primary], 1, 0).pose, other);
});

test("adjacent confirmed same-side observation survives changing extent but not opposite side", () => {
  const filter = new HandSelection();
  for (const stamp of [0, 125]) filter.select([{ points: move(.4), side: "left" }], [], 1, stamp);
  assert.deepEqual(filter.select([{ points: hand, side: "left" }], [], 1, 250).indices, [0]);
  assert.deepEqual(filter.select([{ points: hand, side: "right" }], [], 1, 375).indices, []);
});

test("a confirmed hand stays visible through a pose-relative size dip", () => {
  const primary = pose(), filter = new HandSelection();
  primary[15] = { ...hand[0], visibility: 1 };
  for (const stamp of [0, 125]) filter.select([{ points: move(.4), side: "left" }], [primary], 1, stamp);
  assert.deepEqual(filter.select([{ points: move(.2), side: "left" }], [primary], 1, 250).indices, [0]);
  assert.deepEqual(new HandSelection().select([{ points: move(.2), side: "left" }], [primary], 1, 0).indices, [0]);
});

test("a matching primary pose wrist keeps extended signing beyond the shoulder radius", () => {
  const primary = pose(), filter = new HandSelection();
  primary[15] = { x: .05, y: .98, z: 0, visibility: 1 };
  primary[16] = { x: .7, y: .7, z: 0, visibility: 1 };
  const hands = [{ points: move(1, -.43, .3) }];
  assert.deepEqual(filter.select(hands, [primary], 1, 0).indices, [0]);
  assert.deepEqual(filter.select(hands, [primary], 1, 125).indices, [0]);
});

test("a same-size wrist jump from .22 to .74 cannot inherit confirmation", () => {
  const current = [{ points: move(1, -.26) }], intruder = [{ points: move(1, .26) }];
  for (const aspect of [.75, 1, 16 / 9]) {
    const filter = new HandSelection();
    filter.select(current, [], aspect, 0);
    assert.deepEqual(filter.select(current, [], aspect, 125).indices, [0]);
    assert.deepEqual(filter.select(intruder, [], aspect, 250).indices, []);
    assert.deepEqual(filter.select(current, [], aspect, 375).indices, [0]);
    assert.deepEqual(filter.select(intruder, [], aspect, 500).indices, []);
    assert.deepEqual(filter.select(intruder, [], aspect, 625).indices, [0]);
  }
});

test("a small hand moving .21 in 125 ms can confirm its first observation", () => {
  const filter = new HandSelection();
  assert.deepEqual(filter.select([{ points: move(.2) }], [], 1, 0).indices, []);
  assert.deepEqual(filter.select([{ points: move(.2, 0, -.21) }], [], 1, 125).indices, [0]);
});

test("a foreshortened fingertip retains a nondegenerate palm", () => {
  const partial = hand.map(p => ({ ...p }));
  partial[8] = { x: partial[7].x + .04 * (partial[6].x - partial[5].x), y: partial[7].y + .04 * (partial[6].y - partial[5].y), z: 0 };
  assert.ok(handSize(partial, 1) > 0);
});

test("primary signer wins over a smaller corner person independent of SDK ordering", () => {
  const primary = pose(), background = pose(.45, .1);
  assert.equal(primaryPose([background, primary], 4 / 3), primary);
  const filter = new HandSelection();
  const hands = [{ points: move(.15, -.39, -.3), score: .99 }, { points: hand, score: .95 }];
  assert.deepEqual(filter.select(hands, [background, primary], 4 / 3, 0).indices, [1]);
  assert.deepEqual(filter.select(hands, [background, primary], 4 / 3, 33).indices, [1]);
});

test("geometry rejects collapsed palms, impossible bones, nonfinite points and low scores", () => {
  assert.ok(handSize(hand, 1) > 0);
  for (const invalid of [hand.slice(1), hand.map(() => hand[0]), hand.map((p, i) => i === 8 ? { ...p, x: 20 } : p), hand.map((p, i) => i === 4 ? { ...p, y: NaN } : p)]) assert.equal(handSize(invalid, 1), 0);
  const filter = new HandSelection();
  for (const stamp of [0, 33]) assert.deepEqual(filter.select([{ points: hand, score: .3 }], [], 1, stamp).indices, []);
});

test("a reachable background hand is assigned to its own visible pose wrist", () => {
  const primary = pose(), background = pose(.5, .12);
  primary[15] = { x: .48, y: .68, z: 0, visibility: 1 };
  background[15] = { x: .12, y: .4, z: 0, visibility: 1 };
  const hands = [{ points: hand }, { points: move(.5, -.36, -.28) }];
  const filter = new HandSelection();
  filter.select(hands, [primary, background], 1, 0);
  assert.deepEqual(filter.select(hands, [primary, background], 1, 33).indices, [0]);
});

test("a hand beside the foreground shoulders must also reach that person's wrists", () => {
  const primary = pose();
  primary[15] = { x: .45, y: .95, z: 0, visibility: .2 };
  primary[16] = { x: .65, y: .95, z: 0, visibility: .2 };
  const filter = new HandSelection(), background = [{ points: move(.4, -.35, -.3) }];
  filter.select(background, [primary], 1, 0);
  assert.deepEqual(filter.select(background, [primary], 1, 33).indices, []);
});

test("two hands survive motion, reordering and brief occlusion without replaying points", () => {
  const filter = new HandSelection();
  const two = [{ points: move(1, -.2) }, { points: move(.7, .2) }];
  filter.select(two, [pose()], 1, 0);
  assert.equal(filter.select(two, [pose()], 1, 125).indices.length, 2);
  assert.equal(filter.select([...two].reverse(), [pose()], 1, 250).indices.length, 2);
  assert.deepEqual(filter.select([], [pose()], 1, 375).indices, []);
  assert.equal(filter.select(two, [pose()], 1, 500).indices.length, 2);
});

test("new tracks need consecutive observations; isolated jumps and stale sessions stay empty", () => {
  const filter = new HandSelection(), current = [{ points: move(.2) }];
  filter.select(current, [], 1, 0);
  filter.select([], [], 1, 33);
  assert.deepEqual(filter.select(current, [], 1, 66).indices, []);
  assert.equal(filter.select(current, [], 1, 99).indices.length, 1);
  assert.deepEqual(filter.select([{ points: move(.25, -.4, -.4) }], [], 1, 132).indices, []);
  assert.equal(filter.select(current, [], 1, 165).indices.length, 1);
  assert.deepEqual(filter.select(current, [], 1, 1000).indices, []);
  filter.reset();
  assert.deepEqual(filter.select(current, [], 1, 1010).indices, []);
});

test("without pose select at most two large hands and ignore undersized background hands", () => {
  const filter = new HandSelection();
  const hands = [{ points: hand }, { points: move(.7, .25) }, { points: move(.3, -.4, -.4) }];
  filter.select(hands, [], 1, 0);
  assert.deepEqual(filter.select(hands, [], 1, 33).indices, [0, 1]);
});
