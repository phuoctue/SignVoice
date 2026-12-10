import {performance} from 'node:perf_hooks';

/** Hang guard for tests that start a cold `tsx`/PowerShell child; the child is fast on a quiet machine. */
export const SUBPROCESS_TIMEOUT_MS = 90_000;
/** Vitest per-test timeout for tests that block on one SUBPROCESS_TIMEOUT_MS child. */
export const SUBPROCESS_TEST_TIMEOUT_MS = SUBPROCESS_TIMEOUT_MS + 30_000;

const REFERENCE_SPIN_MS = 30;
function spinMs() {
  const started = performance.now();
  let sum = 0;
  for (let i = 0; i < 3_000_000; i++) sum += Math.sqrt(i);
  if (sum < 0) throw new Error('unreachable');
  return performance.now() - started;
}
/**
 * How much slower than a quiet machine this process currently runs (1 = quiet, capped at 8).
 * Wall-clock budgets scale by it, so CPU contention from other processes does not fail a test
 * while an algorithmic regression, which is slow on every machine, still does.
 */
export function loadFactor() {
  const samples = Array.from({length: 5}, spinMs).sort((a, b) => a - b);
  return Math.min(8, Math.max(1, samples[2] / REFERENCE_SPIN_MS));
}
