import type { Hand } from "./hand-landmarks.ts";
import type { SignCandidate } from "../../../../../lib/sign-candidates.ts";

export type Flow = "idle" | "countdown" | "capturing" | "recognising" | "results" | "paused";
export type Step = { phase: Flow; seconds: number; duration?: number };
export const defaultCaptureSeconds = 3;
export function captureDuration(value: unknown) {
  return typeof value === "number" && value >= 2 && value <= 6 && Number.isInteger(value * 2)
    ? value : defaultCaptureSeconds;
}
export const idle: Step = { phase: "idle", seconds: 0 };
export const countdown: Step = { phase: "countdown", seconds: 3 };

export function advance(step: Step, action: "start" | "tick" | "tap" | "stop", duration = defaultCaptureSeconds): Step {
  if (action === "stop") return idle;
  if (action === "start") return countdown;
  if (action === "tap") {
    if (step.phase === "countdown") return { phase: "paused", seconds: 0 };
    return step.phase === "paused" ? countdown : step;
  }
  if (step.seconds > 1) return { ...step, seconds: step.seconds - 1 };
  switch (step.phase) {
    case "countdown": return { phase: "capturing", seconds: duration, duration };
    case "capturing": return { phase: "recognising", seconds: 0 };
    case "recognising": return { phase: "results", seconds: 0 };
    default: return step;
  }
}

export type Recognition = { label: string | null; candidates: SignCandidate[]; notSure: boolean };
export const empty: Recognition = { label: null, candidates: [], notSure: false };

// Keep one coherent ranking, preferring confirmed signs over tentative choices.
export function bestResult(best: Recognition, next: Recognition) {
  if (!next.candidates.length) return best;
  if (!best.candidates.length || (!best.label && next.label)) return next;
  if (!!best.label !== !!next.label) return best;
  return (next.candidates[0].score ?? 0) > (best.candidates[0].score ?? 0) ? next : best;
}

export function fingerChoice(hands: Hand[]) {
  if (hands.length !== 1) return 0;
  const { points } = hands[0];
  if (points.length !== 21 || !points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) return 0;
  const distance = (a: number, b: number) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
  // A straight finger extends past its middle joint, independent of the camera mirror or hand side.
  const extended = (base: number) => distance(0, base + 3) > distance(0, base + 1) * 1.15 &&
    distance(base, base + 3) > (distance(base, base + 1) + distance(base + 1, base + 3)) * .9;
  if (!extended(5) || extended(17)) return 0;
  if (extended(13)) return extended(9) ? 3 : 0;
  return extended(9) ? 2 : 1;
}

export type Hold = { rank: number; since: number; last: number; progress: number };

export function updateHold(previous: Hold | null, phase: Flow, hands: Hand[], choices: number, now: number): Hold | null {
  const rank = phase === "results" ? fingerChoice(hands) : 0;
  if (!rank || rank > choices) return null;
  const since = previous?.rank === rank && now - previous.last <= 400 ? previous.since : now;
  return { rank, since, last: now, progress: Math.min(1, (now - since) / 700) };
}
