/** Same measured geometry and confirmation policy as ai_service/hand_selection.py. */
export type Landmark = { x: number; y: number; z: number; visibility?: number };
type Candidate = { points: Landmark[]; score?: number };
type Track = { wrist: number[]; size: number; seen: number; hits: number; frame: number };
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
const xyz = (p: Landmark, aspect: number) => [p.x * aspect, p.y, (p.z ?? 0) * aspect];

export function primaryPose(poses: Landmark[][], aspect: number): Landmark[] | undefined {
  let best: Landmark[] | undefined, rank = 0;
  for (const pose of poses) {
    if (![11, 12].every(i => pose[i] && (pose[i].visibility ?? 1) > .4 && Number.isFinite(pose[i].x + pose[i].y))) continue;
    const a = xyz(pose[11], aspect), b = xyz(pose[12], aspect);
    const width = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const centrality = Math.hypot((a[0] + b[0]) / 2 - aspect / 2, (a[1] + b[1]) / 2 - .45);
    const face = pose[7] && pose[8] && Number.isFinite(pose[7].x + pose[8].x) ? Math.abs(pose[7].x - pose[8].x) * aspect : 0;
    const score = (width + face * .5) / (1 + centrality);
    if (width > .06 && score > rank) { best = pose; rank = score; }
  }
  return best;
}

export function handSize(points: Landmark[], aspect: number): number {
  if (points.length !== 21 || points.some(p => !Number.isFinite(p.x + p.y + (p.z ?? 0)))) return 0;
  const p = points.map(point => xyz(point, aspect));
  const palm = distance(p[0], p[9]), width = distance(p[5], p[17]);
  if (palm < .008 || width < .08 * palm || width > 3 * palm) return 0;
  const a = p[5].map((v, i) => v - p[0][i]), b = p[17].map((v, i) => v - p[0][i]);
  if (Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) < .015 * palm * palm) return 0;
  // Partly occluded fingertips can have short measured end bones.
  for (const path of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) {
    const bones = path.slice(1).map((id, i) => distance(p[id], p[path[i]]));
    const length = bones.reduce((sum, v) => sum + v, 0);
    if (length < .15 * palm || length > 5 * palm || Math.min(...bones) < .015 * palm || Math.max(...bones) > 30 * Math.min(...bones)) return 0;
  }
  if ([5, 17].some(i => distance(p[0], p[i]) > 2.5 * palm)) return 0;
  return Math.max(...p.map(point => distance(point, p[0])));
}

export class HandSelection {
  private tracks: Track[] = [];
  private frame = 0;
  private stamp = -Infinity;
  reset() { this.tracks = []; this.frame = 0; this.stamp = -Infinity; }

  select(hands: Candidate[], poses: Landmark[][], aspect: number, stamp: number): { indices: number[]; pose?: Landmark[] } {
    if (!Number.isFinite(stamp) || !Number.isFinite(aspect) || aspect <= 0) return { indices: [] };
    if (stamp <= this.stamp || stamp - this.stamp > 500) this.reset();
    this.stamp = stamp;
    this.frame++;
    const pose = primaryPose(poses, aspect);
    let candidates = hands.map((hand, index) => ({ index, size: handSize(hand.points, aspect), wrist: hand.points[0] && xyz(hand.points[0], aspect), score: hand.score }));
    candidates = candidates.filter(c => c.size > 0 && (c.score === undefined || (Number.isFinite(c.score) && c.score >= .6)));
    if (pose) {
      const shoulders = [xyz(pose[11], aspect), xyz(pose[12], aspect)];
      const width = Math.hypot(shoulders[0][0] - shoulders[1][0], shoulders[0][1] - shoulders[1][1]);
      const wristDistance = (body: Landmark[], wrist: number[]) => Math.min(...[15, 16].flatMap(i =>
        body[i] && (body[i].visibility ?? 1) > .1 && Number.isFinite(body[i].x + body[i].y)
          ? [Math.hypot(body[i].x * aspect - wrist[0], body[i].y - wrist[1])] : []));
      // A measured pose wrist can reach beyond the shoulder-only fallback.
      candidates = candidates.filter(c => c.size >= .22 * width && (wristDistance(pose, c.wrist) <= .35 * width || shoulders.some(p => Math.hypot(c.wrist[0] - p[0], c.wrist[1] - p[1]) <= 1.6 * width)));
      candidates = candidates.filter(c => wristDistance(pose, c.wrist) === Infinity || wristDistance(pose, c.wrist) <= Math.max(.8 * width, 1.5 * c.size));
      candidates = candidates.filter(c => !poses.some(other => other !== pose && wristDistance(other, c.wrist) < .65 * wristDistance(pose, c.wrist) && wristDistance(other, c.wrist) < .3 * width));
    } else {
      candidates.sort((a, b) => b.size - a.size);
      const largest = candidates[0];
      if (largest) candidates = candidates.filter(c => c.size >= .55 * largest.size && Math.abs(c.wrist[0] - aspect / 2) <= .6 * aspect && distance(c.wrist.slice(0, 2), largest.wrist.slice(0, 2)) <= Math.max(.45 * aspect, 4 * largest.size));
    }
    candidates = candidates.sort((a, b) => b.size - a.size).slice(0, 2);
    const available = this.tracks.filter(t => stamp - t.seen <= 350);
    const current: Track[] = [], indices: number[] = [];
    for (const c of candidates) {
      const matches = available.filter(t => c.size / t.size >= .55 && c.size / t.size <= 1.8 && Math.abs(c.wrist[0] - t.wrist[0]) <= .45 * aspect && distance(c.wrist.slice(0, 2), t.wrist.slice(0, 2)) <= Math.min(.45, Math.max(.3, 2.5 * Math.max(c.size, t.size))))
        .sort((a, b) => distance(c.wrist.slice(0, 2), a.wrist.slice(0, 2)) - distance(c.wrist.slice(0, 2), b.wrist.slice(0, 2)));
      const old = matches[0];
      if (old) available.splice(available.indexOf(old), 1);
      const hits = old ? (old.hits >= 2 || old.frame === this.frame - 1 ? old.hits + 1 : 1) : 1;
      current.push({ wrist: c.wrist, size: c.size, seen: stamp, hits, frame: this.frame });
      if (hits >= 2) indices.push(c.index);
    }
    this.tracks = [...current, ...available];
    return { indices, pose };
  }
}
