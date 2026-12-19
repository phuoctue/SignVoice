import {readFileSync} from 'node:fs';
import {ActiveSpan} from '../lib/sign-practice/capture/active-span.ts';
import {extractClip} from '../lib/sign-practice/capture/extractor.ts';
import {adaptD1Template, decodeTemplate, matchSign, mirrorClip} from '../lib/sign-practice/matcher.ts';
import {corpus} from './V139-evaluate.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const fixture = name => read(`../lib/sign-practice/__fixtures__/${name}.json`);
const adapt = packed => adaptD1Template(packed, {dominantHand:'right', motion:'dynamic', reviewed:false, policyAllowed:true});

function resample(frames, duration) {
  const n = Math.round(.024 * duration);
  return Array.from({length:n + 1}, (_, i) => {
    const position = (frames.length - 1) * i / n;
    const a = frames[Math.floor(position)], b = frames[Math.ceil(position)];
    const f = position % 1;
    const blend = (x, y) => x && y
      ? x.map((p, j) => p.map((v, d) => v + (y[j][d] - v) * f))
      : f < .5 ? x : y;
    return {timestampMs:i * duration / n, pose:blend(a.pose, b.pose),
      hands:a.hands.map((h, j) => blend(h, b.hands[j]))};
  });
}

// Reconstruct a stationary D1 pose in camera coordinates, then perturb only x/y.
function hold(template, frame, scale, amplitude, seed) {
  const {features, mask} = decodeTemplate(template);
  const offset = frame * 134, width = .32 * scale;
  const pose = Array.from({length:33}, () => [.5, .5, 0, 1]);
  pose[11][0] += width / 2;
  pose[12][0] -= width / 2;
  if (mask[offset + 130]) for (let d = 0; d < 2; d++) pose[0][d] += width * features[offset + 130 + d] / .2;
  const hands = [0, 1].map(h => {
    const wrist = offset + 126 + 2 * h;
    if (!mask[wrist]) return null;
    return Array.from({length:21}, (_, p) => [0, 1, 2].map(d =>
      (d === 2 ? 0 : .5 + width * features[wrist + d] / .65) + (width / 5) * features[offset + 63*h + 3*p + d] / .15));
  });
  const noise = () => amplitude * (((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1);
  return Array.from({length:49}, (_, i) => ({timestampMs:i * 1000 / 24, pose,
    hands:hands.map(hand => hand && hand.map(([x,y,z]) => [x + noise(), y + noise(), z]))}));
}

export async function rawCases() {
  const rows = [];
  function capture(name, template, aspect, frames, genuine) {
    const span = new ActiveSpan(template.motion);
    for (const f of frames) span.push(f, aspect);
    const segment = span.finish();
    if (segment.reasons.length) throw new Error(name + ': ' + segment.reasons);
    const clip = extractClip(segment.frames, aspect, 'right', template.frames);
    const query = {...clip, mask:clip.observedMask};
    const results = [query, mirrorClip(query)].map(q => {
      const r = matchSign(q, template);
      return {score:r.score, passed:r.passed(.5), reasons:r.reasons};
    });
    rows.push({name, template, aspect, frames, genuine, capture:clip.capture, results});
  }
  for (const name of ['ban-khoe-khong', 'chao']) {
    const {frames, aspect} = fixture('owner-' + name + '-landmarks');
    const template = await adapt(fixture(name));
    capture(name, template, aspect, frames, true);
    if (name === 'ban-khoe-khong') {
      // R8: jitter in a missing sample must not split an otherwise identical stroke.
      for (const [start, slot] of [[22, 2], [33, 0]]) for (const ms of [150, 151]) {
        const lost = structuredClone(frames);
        lost[start + 2].timestampMs = lost[start].timestampMs + ms;
        for (const f of lost.slice(start, start + 3)) f.hands = [null, slot === 2 ? null : f.hands[1]];
        capture(name + '-jitter-' + start + '-' + ms, template, aspect, lost, true);
      }
      for (const [start, slot] of [[18, 2], [26, 0]]) {
        const lost = structuredClone(frames.filter((_, i) => i % 5 !== 4));
        for (const f of lost.slice(start, start + 3)) f.hands = [null, slot === 2 ? null : f.hands[1]];
        capture(name + '-12fps-' + start, template, aspect, lost, true);
      }
    }
    // Missing hands near the motion peak, shape threshold, and ends of the observed span.
    const drops = name === 'chao' ? [[17, 1, 0], [17, 3, 2]]
      : [[2, 1, 1], [22, 1, 1], [35, 1, 1], [39, 1, 0], [24, 3, 0], [29, 3, 2], [2, 2, 1]];
    for (const [start, length, slot] of drops) {
      const lost = structuredClone(frames);
      for (const f of lost.slice(start, start + length)) {
        if (slot !== 1) f.hands[0] = null;
        if (slot !== 0) f.hands[1] = null;
      }
      capture(name + '-hand-' + slot + '-' + start + '-' + length, template, aspect, lost, true);
    }
    if (name === 'chao') {
      for (const ms of [820.8, 1026, 2052, 2400, 2450, 2475, 2500, 4104, 5130]) {
        capture(name + ms, template, aspect, frames.map(f => ({...f,
          timestampMs:(f.timestampMs - frames[0].timestampMs) * ms / 2067})), true);
      }
    } else {
      for (const ms of [1000, 2000, 3867]) capture(name + ms, template, aspect, resample(frames, ms), true);
      for (const n of [22, 23, 27, 32, 45, 46, 47, 100, 104]) {
        capture(name + '-24fps-' + n, template, aspect, resample(frames, n * 1000 / 24), true);
      }
      for (const gap of [1, 2, 3]) for (const start of [21, 24]) {
        const lost = structuredClone(frames);
        for (const f of lost.slice(start, start + gap)) f.pose[11][3] = f.pose[12][3] = 0;
        capture(name + '-shoulders-' + start + '-' + gap, template, aspect, lost, true);
      }
    }
  }
  const speed = read('./fixtures/V115-speed-corpus.json').corpus;
  for (const [index, frame, scale, amplitude] of [[22,5,.3,.01], [24,5,.3,.01], [5,10,.3,.01], [2,15,.5,.005]]) {
    const template = index === 5 ? corpus[5].template : await adapt(speed[index].packed);
    for (const seed of [...Array.from({length:20}, (_,i) => i + 1), 42]) {
      capture(`hold-${index}-${seed}`, template, 1, hold(template, frame, scale, amplitude, seed), false);
    }
  }
  return rows;
}

if (process.argv[1]?.endsWith('camscore-raw.mjs')) {
  process.stdout.write(JSON.stringify(await rawCases(), (_, v) => ArrayBuffer.isView(v) ? Array.from(v) : v));
}
