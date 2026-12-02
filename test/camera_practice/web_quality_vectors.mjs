// Run the unchanged web reference against the exact vectors sent by Dart (Node 24).
import { assessQuality } from '../../apps/website/lib/sign-practice/quality.ts';
import { recordingDurationMs } from '../../apps/website/lib/sign-practice/capture/duration.ts';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { vectors, durations } = JSON.parse(input);
process.stdout.write(JSON.stringify({
  quality: vectors.map(({ query, reference, template, overrides }) =>
    assessQuality(query, reference, template, overrides)),
  durations: durations.map(({ active, mode }) => recordingDurationMs(active, mode)),
}));
