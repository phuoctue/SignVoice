import { record } from "./auth-session.ts";

export type SignCandidate = { label: string; score: number | null };

function readScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

/** Accept a bounded shortlist; older services expose only the confirmed sign. */
export function readSignCandidates(raw: unknown, confirmed: unknown, score: unknown): SignCandidate[] {
  const candidates: SignCandidate[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw.slice(0, 10)) {
      const value = record(item);
      const label = typeof value?.label === "string" ? value.label.trim().slice(0, 120) : "";
      const confidence = readScore(value?.score);
      if (!label || confidence === null || candidates.some(candidate => candidate.label === label)) continue;
      candidates.push({ label, score: confidence });
    }
  }
  if (!candidates.length && typeof confirmed === "string" && confirmed.trim()) {
    candidates.push({ label: confirmed.trim().slice(0, 120), score: readScore(score) });
  }
  return candidates.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}
