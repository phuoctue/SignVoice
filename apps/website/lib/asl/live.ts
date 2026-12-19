import { ModelClient } from "./model-client";
import { TrackerClient } from "./tracker-client";
import { Recognizer } from "./recognizer";
import { LEFT_HAND_START, RIGHT_HAND_START, N_HAND, type Frame } from "./landmarks";

import type { SignCandidate } from "../sign-candidates";

export type AslCallbacks = {
  ready(controls: Pick<Recognizer, "reset" | "flush">): void;
  capturing(): boolean;
  frame(frame: Frame, hands: number, sampledAt: number): void;
  result(word: string | null, notSure: boolean, candidates: SignCandidate[]): void;
  error(): void;
};
export function handCount(frame: Frame) {
  return [LEFT_HAND_START, RIGHT_HAND_START].filter(start =>
    Array.from({length:N_HAND}, (_, i) => frame[(start+i)*3]).some(Number.isFinite)).length;
}
/** Owns both workers for one camera session. No camera data leaves this browser. */
export async function startAsl(video: () => HTMLVideoElement | null, signal: AbortSignal, callbacks: AslCallbacks) {
  const lifetime = new AbortController();
  const cancel = () => lifetime.abort();
  signal.addEventListener("abort", cancel, {once:true});
  if (signal.aborted) cancel();
  // A broken runtime download must not leave the UI waiting forever.
  const deadline = setTimeout(() => { if (!signal.aborted) callbacks.error(); cancel(); }, 60000);
  let tracker: TrackerClient | undefined;
  let model: ModelClient | undefined;
  let recognizer: Recognizer | undefined;
  let frame = 0;
  const dispose = () => { cancelAnimationFrame(frame); recognizer?.reset(); tracker?.dispose(); model?.dispose(); };
  lifetime.signal.addEventListener("abort", dispose, {once:true});
  try {
    const loaded = await ModelClient.load(lifetime.signal);
    model = loaded.client;
    tracker = await TrackerClient.create(loaded.meta.featureSet, lifetime.signal);
    clearTimeout(deadline);
    if (lifetime.signal.aborted) { dispose(); return; }
    recognizer = new Recognizer(loaded.meta, loaded.labels, input => loaded.client.infer(input), event => {
      if (lifetime.signal.aborted) return;
      if (event.type === "result") {
        const decision = event.result.decision;
        const best = decision.top[0];
        callbacks.result(decision.kind === "sign" && best ? loaded.labels[best.index].label : null, decision.kind === "not-sure", decision.top.map(guess => ({ label: loaded.labels[guess.index].label, score: guess.probability })));
      } else if (event.type === "error") { callbacks.error(); cancel(); }
    });
    const begin = () => {
      if (lifetime.signal.aborted) return;
      const element = video();
      if (!element) { frame = requestAnimationFrame(begin); return; }
      if (!recognizer) return;
      callbacks.ready(recognizer);
      tracker?.start(element, tracked => {
        if (lifetime.signal.aborted) return;
        callbacks.frame(tracked.frame, handCount(tracked.frame), tracked.t);
        if (callbacks.capturing()) recognizer?.push(tracked);
      }, () => { if (!lifetime.signal.aborted) callbacks.error(); cancel(); });
    };
    begin();
  } catch { if (!lifetime.signal.aborted) callbacks.error(); cancel(); }
  finally { clearTimeout(deadline); }
}
