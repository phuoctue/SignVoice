import type { Hand, Point } from "./hand-landmarks.ts";
import reference from "./word-reference.json" with { type: "json" };

export type WordFrame = { hands: Hand[]; time: number };

// Reference vectors are wrist-relative XY at joints 5,8,9,12,17,20 from the
// dictionary clips, in square pixels, normalized to length 100. Compare both
// mirror directions. Service points are in the unmirrored 640×480 JPEG.
function matches(points: Point[], poses: number[][], minimum: number) {
  const vector = [5, 8, 9, 12, 17, 20].flatMap(i =>
    [points[i][0] - points[0][0], (points[i][1] - points[0][1]) * .75]);
  const length = Math.hypot(...vector);
  if (length < .05) return false;
  return poses.some(pose => {
    let x = 0, y = 0;
    for (let i = 0; i < vector.length; i += 2) {
      x += vector[i] * pose[i];
      y += vector[i + 1] * pose[i + 1];
    }
    return (Math.abs(x) + y) / (length * Math.hypot(...pose)) >= minimum;
  });
}

// The 181-word model lacks standalone "bạn". Only offer a dictionary choice
// after a measured sequence, never a single pose or a confirmed AI event.
export function referenceChoice(frames: WordFrame[]) {
  const { friend, self } = reference;
  let opened: { x: number; y: number; width: number; time: number } | undefined;
  let linked: { x: number; y: number; time: number } | undefined;
  let contact: number | undefined;
  let chest: number | undefined;
  for (const { hands, time } of frames) {
    if (hands.some(hand => hand.points.length !== 21)) continue;
    if (hands.length === 2) {
      const [a, b] = hands.map(hand => hand.points).sort((a, b) => a[0][0] - b[0][0]);
      const top = a[0][1] < b[0][1] ? a : b;
      const width = b[0][0] - a[0][0];
      const height = Math.abs(a[0][1] - b[0][1]);
      const x = (a[0][0] + b[0][0]) / 2;
      const y = (a[0][1] + b[0][1]) / 2;
      // A closed hand at chest level, above the resting support hand.
      if (height > .12 && top[0][1] > .36 && top[0][1] < .7 && Math.abs(top[12][0] - .5) < .12 &&
          matches(top, self.chest, .98)) {
        if (chest !== undefined && time - chest >= 100 && time - chest < 900) return self.label;
        if (chest === undefined || time - chest >= 900) chest = time;
      }
      if (width < .06 || height > width * .55 || y > .75) continue;
      if ([a, b].every(p => p[12][1] < p[0][1] && p[5][1] < p[0][1]) &&
          [a, b].some(p => matches(p, friend.palm, .975))) {
        opened = { x, y, width, time };
        contact = undefined;
      }
      // The second variant moves linked hands vertically.
      if (Math.abs(a[8][0] - b[8][0]) < width * .35 && Math.abs(a[12][0] - b[12][0]) < width * .35 &&
          [a, b].every(p => p[8][1] > p[5][1] + .1 * width && matches(p, friend.linked, .975))) {
        if (linked && time > linked.time && time - linked.time < 900 && Math.abs(x - linked.x) < width * .35 &&
            Math.abs(y - linked.y) > width * .2) return friend.label;
        if (!linked || time - linked.time >= 900) linked = { x, y, time };
      }
    }
    // At contact the nearer hand obscures the other. Require repeated
    // curled fingers between the original wrists at the height of the gesture.
    if (opened && time > opened.time && time - opened.time < 1100 && hands.length === 1) {
      const { x, y, width } = opened;
      const p = hands[0].points;
      if (Math.abs(p[12][0] - x) < width * .35 && Math.abs(p[12][1] - y) < width * .55 &&
          p[5][1] + width * .1 < p[17][1] && matches(p, friend.grip, .915)) {
        contact ??= time;
        if (time - contact >= 90) return friend.label;
      }
    }
  }
  return null;
}
