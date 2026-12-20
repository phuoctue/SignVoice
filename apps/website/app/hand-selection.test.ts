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

test("a matching primary pose wrist keeps extended signing beyond the shoulder radius", () => {
  const primary = pose(), filter = new HandSelection();
  primary[15] = { x: .05, y: .98, z: 0, visibility: 1 };
  primary[16] = { x: .7, y: .7, z: 0, visibility: 1 };
  const hands = [{ points: move(1, -.43, .3) }];
  assert.deepEqual(filter.select(hands, [primary], 1, 0).indices, []);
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
  filter.select([{ points: move(.4) }], [], 1, 0);
  assert.deepEqual(filter.select([{ points: move(.4, 0, -.21) }], [], 1, 125).indices, [0]);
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
  assert.deepEqual(filter.select(hands, [background, primary], 4 / 3, 0).indices, []);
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
  const filter = new HandSelection(), current = [{ points: move(.5) }];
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
