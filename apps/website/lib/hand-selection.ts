/** Same measured geometry and confirmation policy as ai_service/hand_selection.py. */
export type Landmark = { x: number; y: number; z: number; visibility?: number };
type Candidate = { points: Landmark[]; score?: number; side?: string };
type Track = { wrist: number[]; size: number; seen: number; hits: number; frame: number; side?: string };
type Observation = { index: number; size: number; wrist: number[]; side?: string };
type Subject = { center: number[]; width: number; seen: number };
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
const xyz = (p: Landmark, aspect: number) => [p.x * aspect, p.y, (p.z ?? 0) * aspect];

function wristDistance(body: Landmark[], wrist: number[], aspect: number) {
  return Math.min(...[15, 16].flatMap(i =>
    body[i] && (body[i].visibility ?? 1) > .1 && Number.isFinite(body[i].x + body[i].y)
      ? [Math.hypot(body[i].x * aspect - wrist[0], body[i].y - wrist[1])] : []));
}

function forearmDistance(body: Landmark[], wrist: number[], aspect: number) {
  const distances = [wristDistance(body, wrist, aspect)];
  for (const [elbow, hand] of [[13, 15], [14, 16]]) {
    if (![elbow, hand].every(i => body[i] && (body[i].visibility ?? 1) > .4 && Number.isFinite(body[i].x + body[i].y))) continue;
    const a = [body[elbow].x * aspect, body[elbow].y], b = [body[hand].x * aspect, body[hand].y];
    const delta = b.map((v, i) => v - a[i]);
    const length = delta[0] ** 2 + delta[1] ** 2;
    if (length > 0) {
      const t = Math.max(0, Math.min(1, ((wrist[0] - a[0]) * delta[0] + (wrist[1] - a[1]) * delta[1]) / length));
      distances.push(Math.hypot(wrist[0] - a[0] - t * delta[0], wrist[1] - a[1] - t * delta[1]));
    }
  }
  return Math.min(...distances);
}

function poseScore(pose: Landmark[], aspect: number) {
    if (![11, 12].every(i => pose[i] && (pose[i].visibility ?? 1) > .4 && Number.isFinite(pose[i].x + pose[i].y))) return 0;
    const a = xyz(pose[11], aspect), b = xyz(pose[12], aspect);
    const width = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const centrality = Math.hypot((a[0] + b[0]) / 2 - aspect / 2, (a[1] + b[1]) / 2 - .45);
    const face = pose[7] && pose[8] && Number.isFinite(pose[7].x + pose[8].x) ? Math.abs(pose[7].x - pose[8].x) * aspect : 0;
    return width > .06 ? (width + face * .5) / (1 + centrality) : 0;
}

export function primaryPose(poses: Landmark[][], aspect: number): Landmark[] | undefined {
  return poses.filter(p => poseScore(p, aspect) > 0).sort((a, b) => poseScore(b, aspect) - poseScore(a, aspect))[0];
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
  private primary?: Subject;
  private challenger?: Subject & { wins: number };
  clearHands() { this.tracks = []; }
  reset() { this.tracks = []; this.frame = 0; this.stamp = -Infinity; this.primary = this.challenger = undefined; }

  private selectPose(poses: Landmark[][], aspect: number, stamp: number) {
    const ranked = poses.filter(p => poseScore(p, aspect) > 0).sort((a, b) => poseScore(b, aspect) - poseScore(a, aspect));
    let best = ranked[0];
    if (!best) { this.challenger = undefined; return undefined; }
    const identity = (p: Landmark[]): Subject => ({
      center: [(p[11].x + p[12].x) * aspect / 2, (p[11].y + p[12].y) / 2],
      width: Math.hypot((p[11].x - p[12].x) * aspect, p[11].y - p[12].y), seen: stamp,
    });
    const same = (a: Subject, b: Subject) => distance(a.center, b.center) <= .6 * Math.min(a.width, b.width) && a.width / b.width >= .55 && a.width / b.width <= 1.8;
    const previous = this.primary;
    if (previous && stamp - previous.seen <= 350) {
      const incumbent = ranked.find(p => same(identity(p), previous));
      if (incumbent && poseScore(best, aspect) <= 1.15 * poseScore(incumbent, aspect)) best = incumbent;
      if (!same(identity(best), previous)) {
        const wins = this.challenger && same(identity(best), this.challenger) ? this.challenger.wins + 1 : 1;
        this.challenger = { ...identity(best), wins };
        if (wins < 3) {
          if (incumbent) this.primary = identity(incumbent);
          return incumbent;
        }
        this.tracks = [];
      }
    }
    this.primary = identity(best);
    this.challenger = undefined;
    return best;
  }

  select(hands: Candidate[], poses: Landmark[][], aspect: number, stamp: number): { indices: number[]; pose?: Landmark[] } {
    if (!Number.isFinite(stamp) || !Number.isFinite(aspect) || aspect <= 0) return { indices: [] };
    if (stamp <= this.stamp || stamp - this.stamp > 500) this.reset();
    this.stamp = stamp;
    this.frame++;
    const continues = (c: Observation, t: Track) => c.side && c.side === t.side && t.hits >= 2 &&
      t.frame === this.frame - 1 && stamp - t.seen <= 350 &&
      distance(c.wrist.slice(0, 2), t.wrist.slice(0, 2)) <= Math.max(.1, .75 * Math.min(c.size, t.size));
    let candidates = hands.map((hand, index) => ({ index, size: handSize(hand.points, aspect), wrist: hand.points[0] && xyz(hand.points[0], aspect), score: hand.score, side: hand.side }));
    candidates = candidates.filter(c => c.size > 0 && (c.score === undefined || (Number.isFinite(c.score) && c.score >= .6)));
    const pose = this.selectPose(poses, aspect, stamp);
    let width = 0;
    if (!pose && this.challenger) candidates = [];
    if (pose) {
      const shoulders = [xyz(pose[11], aspect), xyz(pose[12], aspect)];
      width = Math.hypot(shoulders[0][0] - shoulders[1][0], shoulders[0][1] - shoulders[1][1]);
      const distanceToWrist = (body: Landmark[], wrist: number[]) => forearmDistance(body, wrist, aspect);
      // A measured pose wrist can reach beyond the shoulder-only fallback.
      candidates = candidates.filter(c => (c.size >= .22 * width || distanceToWrist(pose, c.wrist) <= .35 * width) && (distanceToWrist(pose, c.wrist) <= .35 * width || shoulders.some(p => Math.hypot(c.wrist[0] - p[0], c.wrist[1] - p[1]) <= 1.6 * width)));
      candidates = candidates.filter(c => distanceToWrist(pose, c.wrist) === Infinity || distanceToWrist(pose, c.wrist) <= Math.max(.8 * width, 1.5 * c.size));
      const belongsElsewhere = (other: Landmark[], wrist: number[]) => {
        if (other === pose || poseScore(other, aspect) <= 0) return false;
        const otherWidth = Math.hypot((other[11].x - other[12].x) * aspect, other[11].y - other[12].y);
        const otherWrist = wristDistance(other, wrist, aspect) / otherWidth;
        const primaryDistance = distanceToWrist(pose, wrist) / width;
        return (otherWrist <= .35 && otherWrist < primaryDistance) ||
          (distanceToWrist(other, wrist) / otherWidth < .65 * primaryDistance && distanceToWrist(other, wrist) < .3 * width);
      };
      candidates = candidates.filter(c => !poses.some(other => belongsElsewhere(other, c.wrist)));
    } else {
      candidates.sort((a, b) => b.size - a.size);
      const largest = candidates[0];
      if (largest) candidates = candidates.filter(c => (c.size >= .55 * largest.size || this.tracks.some(t => continues(c, t))) && Math.abs(c.wrist[0] - aspect / 2) <= .6 * aspect && distance(c.wrist.slice(0, 2), largest.wrist.slice(0, 2)) <= Math.max(.45 * aspect, 4 * largest.size));
    }
    candidates = candidates.sort((a, b) => b.size - a.size).slice(0, 2);
    const available = this.tracks.filter(t => stamp - t.seen <= 350);
    const current: Track[] = [], indices: number[] = [];
    for (const c of candidates) {
      const matches = available.filter(t => (!c.side || !t.side || c.side === t.side) && (
        (c.size / t.size >= .55 && c.size / t.size <= 1.8) ||
        continues(c, t)
      ) && Math.abs(c.wrist[0] - t.wrist[0]) <= .45 * aspect && distance(c.wrist.slice(0, 2), t.wrist.slice(0, 2)) <= Math.min(.45, Math.max(.3, 2.5 * Math.max(c.size, t.size))))
        .sort((a, b) => distance(c.wrist.slice(0, 2), a.wrist.slice(0, 2)) - distance(c.wrist.slice(0, 2), b.wrist.slice(0, 2)));
      const old = matches[0];
      if (old) available.splice(available.indexOf(old), 1);
      const onPose = pose && forearmDistance(pose, c.wrist, aspect) <= .35 * width;
      // Clear primary evidence should not wait for a second detector observation.
      const dominant = c.size >= .55 * candidates[0].size && c.size >= (pose ? .4 * width : .08 * Math.min(aspect, 1));
      const immediate = onPose || (dominant && ((old && old.hits >= 2) || !this.tracks.length));
      const hits = Math.max(immediate ? 2 : 1, old ? (old.hits >= 2 || old.frame === this.frame - 1 ? old.hits + 1 : 1) : 1);
      current.push({ wrist: c.wrist, size: c.size, seen: stamp, hits, frame: this.frame, side: c.side });
      if (hits >= 2) indices.push(c.index);
    }
    this.tracks = [...current, ...available];
    return { indices, pose };
  }
}
