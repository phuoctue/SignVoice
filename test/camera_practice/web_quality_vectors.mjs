// Run the web matcher and quality gates on shared vectors (Node 24).
import { assessQuality } from '../../apps/website/lib/sign-practice/quality.ts';
import { recordingDurationMs } from '../../apps/website/lib/sign-practice/capture/duration.ts';
import { adaptD1Template, matchSign } from '../../apps/website/lib/sign-practice/matcher.ts';
import { ActiveSpan } from '../../apps/website/lib/sign-practice/capture/active-span.ts';
import { readFileSync } from 'node:fs';
import { attempt, variants } from '../../apps/website/scripts/V115-speed-benchmark.mjs';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { vectors = [], durations = [], matches = [], spans = [], generateSpeedVectors = false } = JSON.parse(input);
const generated = [];
if (generateSpeedVectors) {
  const fixture = JSON.parse(readFileSync(new URL('../../apps/website/scripts/fixtures/V115-speed-corpus.json', import.meta.url), 'utf8'));
  const templates = new Map(await Promise.all(fixture.corpus.map(async ({ id, packed }) => [id,
    await adaptD1Template(packed, { dominantHand: 'right', motion: 'dynamic', reviewed: false, policyAllowed: true })])));
  for (const [index, target] of fixture.targets.slice(0, 4).entries()) for (const speed of [1, 2.5]) for (const variant of variants) {
    for (const source of [target.id, ...(index === 0 ? target.impostors : [target.impostors[0]])]) {
      const template = templates.get(target.id), { query } = attempt(templates.get(source), speed, variant);
      const result = matchSign(query, template);
      generated.push({ name: `${target.id}/${source}/${speed}/${variant}`, query, template,
        result: { score: result.score, reasons: result.reasons, passed: result.passed(.5) } });
    }
  }
}
process.stdout.write(JSON.stringify({
  quality: vectors.map(({ query, reference, template, overrides }) =>
    assessQuality(query, reference, template, overrides)),
  durations: durations.map(({ active, mode }) => recordingDurationMs(active, mode)),
  matches: matches.map(({ query, template, options }) => {
    const result = matchSign(query, template, options);
    return { score: result.score, reasons: result.reasons, passed: result.passed(.5) };
  }),
  spans: spans.map(({ frames, motion = 'dynamic' }) => {
    const span = new ActiveSpan(motion);
    for (const frame of frames) span.push(frame, 1);
    const result = span.finish();
    return { reasons: result.reasons, durationMs: result.durationMs };
  }),
  generated,
}, (_key, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
