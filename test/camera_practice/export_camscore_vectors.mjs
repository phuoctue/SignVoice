// Export with Node 24 against the CAMFIX2 web matcher's apps/website directory.
// The checked-in vectors let Flutter test the same features without another checkout.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const website = resolve(process.argv[2]);
const fixtures = resolve(process.argv[3] ?? `${website}/lib/sign-practice/__fixtures__`);
const matcher = await import(pathToFileURL(`${website}/lib/sign-practice/matcher.ts`));
const { extractClip } = await import(pathToFileURL(`${website}/lib/sign-practice/capture/extractor.ts`));
const fixture = name => JSON.parse(readFileSync(`${fixtures}/${name}`, 'utf8'));
const review = { dominantHand: 'right', motion: 'dynamic', reviewed: false, policyAllowed: true };
const template = await matcher.adaptD1Template(fixture('ban-khoe-khong.json'), review);
const owner = fixture('owner-ban-khoe-khong-landmarks.json');
const extract = frames => {
  const clip = extractClip(frames, owner.aspect, 'right', template.frames);
  return { ...clip, mask: clip.observedMask };
};
const still = owner.frames[owner.frames.length >> 1];
const queries = {
  owner: extract(owner.frames),
  frozen: extract(owner.frames.map((frame, i) => ({ ...still, timestampMs: frame.timestampMs + i * .001 }))),
  standing: matcher.decodeTemplate(template),
};
const templates = { correct: template };
const cases = [];
function add(name, query, target) {
  const result = matcher.matchSign(queries[query], templates[target]);
  cases.push({ name, query, template: target, result: {
    score: result.score, distance: result.distance, quality: result.quality,
    reasons: result.reasons, components: result.components, passed: result.passed(.5),
  } });
}
add('owner seated correct sign', 'owner', 'correct');
add('frozen input', 'frozen', 'correct');
add('standing full reference stays uncropped', 'standing', 'correct');
// A seated attempt as long as the reference must also keep the original path.
queries.long = { ...queries.owner, capture: { ...queries.owner.capture, durationMs: template.timestampsMs.at(-1) - template.timestampsMs[0] } };
add('long seated attempt stays uncropped', 'long', 'correct');
const negatives = [
  ...fixture('V139-additional-templates.json'),
  ...fixture('V104-occlusion-templates.json'),
].filter(item => !item.words.includes('bạn khỏe không'));
for (const [i, item] of negatives.entries()) {
  templates[`wrong${i}`] = await matcher.adaptD1Template(item.packed, review);
  add(`wrong sign: ${item.words[0]}`, 'owner', `wrong${i}`);
}
const reference = matcher.decodeTemplate(template);
const windows = matcher.signingWindows?.(reference);
const crops = windows?.map(window => ({ window, clip: matcher.cropReference(reference, window) }));
const motion = windows?.map(window => ({ window, value: matcher.windowMotion(reference, window[0], window[1]) }));
// D1 loader QC decisions on the owner's real template: web is the source of truth.
const originalFlags = fixture('ban-khoe-khong.json').quality.qcFlags;
const qc = [];
for (const flags of [originalFlags, ['MANUAL_QC_REQUIRED', 'UNCALIBRATED_POLICY'], ['HAND_NEAR_FRAME_EDGE'],
  ['LOW_HAND_COVERAGE', 'MISSING_ACTIVE_HAND_SAMPLES', 'MISSING_ACTIVE_POSE_SAMPLES', 'LOW_POSE_COVERAGE', 'INCOMPLETE_VIDEO_DECODE'],
  ['MANUAL_QC_REQUIRED', 'NOT_A_KNOWN_FLAG'], []])
  for (const [reviewed, policyAllowed] of [[false, false], [true, false], [false, true], [true, true]])
    for (const clipped of [0, 1]) {
      const packed = fixture('ban-khoe-khong.json');
      packed.quality = { ...packed.quality, qcFlags: flags, quantizationClippedValues: clipped };
      const adapted = await matcher.adaptD1Template(packed, { ...review, reviewed, policyAllowed });
      qc.push({ flags, clipped, reviewed, policyAllowed, usable: adapted.quality.usable });
    }
// Existing parity tests generate features with the local website scripts. Pin
// their expectations to the fixed web matcher even before CAMSCORE is merged.
const { scoringVectors } = await import(pathToFileURL(`${website}/scripts/X1-vectors.mjs`));
const { x2Vectors } = await import(pathToFileURL(`${website}/scripts/X2-vectors.mjs`));
const { attempt, variants } = await import(pathToFileURL(`${website}/scripts/V115-speed-benchmark.mjs`));
const results = rows => Object.fromEntries(rows.map(row => [row.name, row.result]));
const x1 = scoringVectors();
const jointFloor = x1.find(row => row.name === 'bạn khỏe không -> ẩm mốc');
queries.jointFloor = jointFloor.query;
templates.jointFloor = jointFloor.template;
add('wrong sign with weak joint shape/path evidence', 'jointFloor', 'jointFloor');
const speedFixture = JSON.parse(readFileSync(`${website}/scripts/fixtures/V115-speed-corpus.json`, 'utf8'));
const speedTemplates = new Map(await Promise.all(speedFixture.corpus.map(async ({ id, packed }) => [id, await matcher.adaptD1Template(packed, review)])));
const speed = [];
for (const [index, target] of speedFixture.targets.slice(0, 4).entries()) for (const rate of [1, 2.5]) for (const variant of variants) {
  // Target 0 (phòng máy tính, a still pose) is checked against all its impostors for CAMFIX2.
  for (const source of [target.id, ...(index === 0 ? target.impostors : [target.impostors[0]])]) {
    const { query } = attempt(speedTemplates.get(source), rate, variant);
    const r = matcher.matchSign(query, speedTemplates.get(target.id));
    speed.push({ name: `${target.id}/${source}/${rate}/${variant}`, result: { score: r.score, reasons: r.reasons, passed: r.passed(.5) } });
  }
}
// CAMHAND: one-handed signs. The owner's "chào" (left-hand salute, right hand resting), its mirror image and the variants that must fail.
const chao = await matcher.adaptD1Template(fixture('chao.json'), review);
const chaoOwner = fixture('owner-chao-landmarks.json');
const swapPose = i => (i === 0 ? 0 : i % 2 ? i + 1 : i - 1);
const flip = frames => frames.map(f => ({
  timestampMs: f.timestampMs,
  hands: [f.hands[1] && f.hands[1].map(p => [1 - p[0], p[1], p[2]]), f.hands[0] && f.hands[0].map(p => [1 - p[0], p[1], p[2]])],
  pose: Array.from({ length: 33 }, (_, i) => { const p = f.pose[swapPose(i)]; return [1 - p[0], p[1], p[2], p[3]]; }),
}));
const without = (frames, slot) => frames.map(f => ({ ...f, hands: f.hands.map((h, i) => (i === slot ? null : h)) }));
const extractChao = frames => {
  const clip = extractClip(frames, chaoOwner.aspect, 'right', chao.frames);
  return { ...clip, mask: clip.observedMask };
};
// CAMHANDB: shoulders lost in some frames, a lowered salute and a frozen hand must keep failing; the genuine clip passes while the height stays measurable.
const loseShoulders = (frames, fraction) => frames.map((f, i) => (i % 10 < fraction * 10 ? { ...f, pose: f.pose.map((p, j) => (j === 11 || j === 12 ? [p[0], p[1], p[2], 0] : p)) } : f));
const lowerHands = (frames, dy) => frames.map(f => ({ ...f, hands: f.hands.map(h => h && h.map(p => [p[0], p[1] + dy, p[2]])) }));
const frozenAt = frames => frames.map((f, i) => ({ ...f, hands: frames[12].hands.map(h => h && h.map(p => [p[0] + Math.sin(i) * 0.002, p[1] + Math.cos(i * 1.7) * 0.002, p[2]])), pose: frames[12].pose }));
templates.chao = chao;
Object.assign(queries, {
  chaoHalfShoulders: extractChao(loseShoulders(chaoOwner.frames, .5)),
  chaoNoPose: extractChao(loseShoulders(chaoOwner.frames, 1)),
  chaoLowered: extractChao(lowerHands(chaoOwner.frames, .3)),
  chaoLoweredHalfShoulders: extractChao(loseShoulders(lowerHands(chaoOwner.frames, .3), .5)),
  chaoLoweredNoPose: extractChao(loseShoulders(lowerHands(chaoOwner.frames, .3), 1)),
  chaoFrozen: extractChao(frozenAt(chaoOwner.frames)),
  chaoRestingHalfShoulders: extractChao(loseShoulders(without(chaoOwner.frames, 0), .5)),
});
Object.assign(queries, {
  chaoLeft: extractChao(chaoOwner.frames),
  chaoRight: extractChao(flip(chaoOwner.frames)),
  chaoLeftAlone: extractChao(without(chaoOwner.frames, 1)),
  chaoRightAlone: extractChao(without(flip(chaoOwner.frames), 0)),
  chaoRestingOnly: extractChao(without(chaoOwner.frames, 0)),
  chaoRestingOnlyMirrored: extractChao(without(flip(chaoOwner.frames), 1)),
});
add('one-handed chào: left hand, right hand resting in view', 'chaoLeft', 'chao');
add('one-handed chào: right hand (mirror image)', 'chaoRight', 'chao');
add('one-handed chào: left hand alone', 'chaoLeftAlone', 'chao');
add('one-handed chào: right hand alone', 'chaoRightAlone', 'chao');
add('one-handed chào: only the resting hand', 'chaoRestingOnly', 'chao');
add('one-handed chào: only the resting hand, mirrored', 'chaoRestingOnlyMirrored', 'chao');
add('one-handed chào: owner bạn khỏe không clip is another sign', 'owner', 'chao');
add('one-handed chào: shoulders lost in half the frames still passes', 'chaoHalfShoulders', 'chao');
add('one-handed chào: no pose at all is capped (height unmeasurable)', 'chaoNoPose', 'chao');
add('one-handed chào: lowered hand', 'chaoLowered', 'chao');
add('one-handed chào: lowered hand, shoulders lost in half the frames', 'chaoLoweredHalfShoulders', 'chao');
add('one-handed chào: lowered hand, no pose at all', 'chaoLoweredNoPose', 'chao');
add('one-handed chào: frozen hand with detector jitter', 'chaoFrozen', 'chao');
add('one-handed chào: only the resting hand, shoulders lost in half the frames', 'chaoRestingHalfShoulders', 'chao');
add('two-handed bạn khỏe không with the owner chào clip is another sign', 'chaoLeft', 'correct');
// CAMSF: a held static sign (the template barely moves) passes at a fair hand shape when the pose proves the height and the hand is held; each rule fails alone.
let heldSeed = 7;
const heldGauss = () => {
  heldSeed = (heldSeed * 1103515245 + 12345) & 0x7fffffff;
  const u = (heldSeed + 1) / 0x80000000;
  heldSeed = (heldSeed * 1103515245 + 12345) & 0x7fffffff;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos((2 * Math.PI * heldSeed) / 0x80000000);
};
const heldSign = (tpl, fingerError, dy = 0, { durationMs, blind } = {}) => {
  const clip = matcher.decodeTemplate(tpl);
  const offset = Array.from({ length: 126 }, () => fingerError * heldGauss());
  const features = Float64Array.from(clip.features);
  const mask = clip.mask.slice();
  for (let t = 0; t < clip.frames; t++) {
    for (let d = 0; d < 126; d++) features[t * 134 + d] += offset[d];
    for (let d = 127; d < 130; d += 2) features[t * 134 + d] += dy * .65;
    if (blind) mask[t * 134 + 130] = mask[t * 134 + 131] = 0;
  }
  const stretch = (durationMs ?? clip.capture.durationMs) / clip.capture.durationMs;
  return { ...clip, features, mask, timestampsMs: clip.timestampsMs.map(x => x * stretch),
    capture: { ...clip.capture, durationMs: clip.capture.durationMs * stretch, poseCoverage: blind ? 0 : clip.capture.poseCoverage } };
};
for (const [key, id] of [['staticZero', '0 (số không)']]) {
  const tpl = await matcher.adaptD1Template([...fixture('V139-additional-templates.json'), ...fixture('V104-occlusion-templates.json')].find(item => item.words.join() === id).packed, review);
  templates[key] = tpl;
  for (const [suffix, label, query] of [
    ['Fair', 'held at a fair shape', heldSign(tpl, .03)],
    ['High', 'held too high', heldSign(tpl, .03, -.4)],
    ['Low', 'held too low', heldSign(tpl, .03, .4)],
    ['Flash', 'a flash, not a hold', heldSign(tpl, .03, 0, { durationMs: 500 })],
    ['Blind', 'no pose, the height cannot be proven', heldSign(tpl, .03, 0, { blind: true })],
    ['Wrong', 'a hand that does not look like the sign', heldSign(tpl, .12)],
    ['Perfect', 'perfect shape, short', heldSign(tpl, 0, 0, { durationMs: 500 })],
  ]) {
    queries[`${key}${suffix}`] = query;
    add(`static ${id}: ${label}`, `${key}${suffix}`, key);
  }
}
const chaoReference = matcher.decodeTemplate(chao);
const chaoActive = matcher.activeHandSlot(chaoReference);
const chaoKeptObserved = matcher.keepHand(chaoReference, chaoActive);
const chaoKept = matcher.fillHandGaps(chaoKeptObserved, chaoActive);
const chaoMirrored = matcher.mirrorClip(queries.chaoLeft);
const oneHand = {
  active: {
    chao: chaoActive,
    correct: matcher.activeHandSlot(matcher.decodeTemplate(template)),
    ...Object.fromEntries(Object.entries(templates).filter(([k]) => /^wrong\d+$/.test(k)).map(([k, t]) => [k, matcher.activeHandSlot(matcher.decodeTemplate(t))])),
  },
  windows: { trimmed: matcher.handWindows(chaoKept, true), observed: matcher.handWindows(chaoKept, false), signing: matcher.signingWindows(chaoKept, matcher.SIGNING_SPACE_Y) },
  kept: chaoKept,
  mirrored: chaoMirrored,
  trimmed: matcher.trimToHand(matcher.keepHand(chaoMirrored, chaoActive), chaoActive),
  trimmedBridged: matcher.trimToHand(matcher.fillHandGaps(matcher.keepHand(chaoMirrored, chaoActive), chaoActive), chaoActive),
};
// CAMSCORE leniency: the same observed dropout features and web scores travel to Flutter.
const { corpus: gapCorpus, replay: gapReplay } = await import(pathToFileURL(`${website}/scripts/V139-evaluate.mjs`));
function reversed(clip) {
  const reverse = structuredClone(clip);
  for (let t = 0; t < clip.frames; t++) {
    const start = (clip.frames - 1 - t) * 134;
    for (const field of ['features', 'mask'])
      reverse[field].set(clip[field].subarray(start, start + 134), t * 134);
  }
  return reverse;
}
for (const [i, {word, template}] of gapCorpus.entries()) {
  const key = `trackingGap${i}`;
  templates[key] = template;
  queries[key] = gapReplay(template, 'gap25').query;
  add(`bounded tracking gap: ${word}`, key, key);
  const normalKey = `completePhase${i}`;
  queries[normalKey] = gapReplay(template, 'normal').query;
  add(`imprecise complete phase: ${word}`, normalKey, key);
  const reverseKey = `realReverse${i}`;
  const forwardKey = `realForward${i}`;
  queries[forwardKey] = matcher.decodeTemplate(template);
  queries[reverseKey] = reversed(queries[forwardKey]);
  if (i === 0) rejectBoth('rejectSegmentedReverse', reversed(queries[normalKey]), key);
  add(`real forward: ${word}`, forwardKey, key);
  add(`real reverse: ${word}`, reverseKey, key);
}
for (const i of [1, 2, 6]) add(`wrong static zero with tracking gap: ${gapCorpus[i].word}`, `trackingGap${i}`, 'trackingGap0');
// CAMREV: keep the raw reverse and 30% movement regressions identical across clients.
const { normalizeClip } = await import(pathToFileURL(`${website}/lib/sign-practice/normalize.ts`));
const golden = fixture('python-golden.json');
const unpack = encoded => {
  const bytes = Buffer.from(encoded, 'base64');
  return Array.from({length: bytes.length / 8}, (_, i) => bytes.readDoubleLE(i * 8));
};
const hands = unpack(golden.handsF64LE), pose = unpack(golden.poseF64LE);
const raw = {
  fps: 10, aspect: 1, mirrored: false, dominantHand: 'right',
  frames: Array.from({length: 8}, (_, i) => ({
    timestampMs: i * 100,
    hands: [0, 1].map(s => Array.from({length: 21}, (_, j) => hands.slice(i * 126 + s * 63 + j * 3, i * 126 + s * 63 + j * 3 + 3))),
    pose: Array.from({length: 33}, (_, j) => pose.slice(i * 132 + j * 4, i * 132 + j * 4 + 4)),
  })),
};
queries.camrevNormal = normalizeClip(raw, {frames: 32});
const normal = queries.camrevNormal;
templates.camrev = {
  version: 1, featureSchema: 'signvoice-hands-pose-134-v1', frames: 32, dimensions: 134,
  fps: normal.fps, scale: .0001, features: Array.from(normal.features, x => Number.isFinite(x) ? Math.round(x / .0001) : 0),
  mask: Array.from(normal.mask), timestampsMs: Array.from(normal.timestampsMs),
  mirrored: false, dominantHand: 'right', allowMirror: false, motion: 'dynamic', quality: {usable: true},
};
queries.camrevReverse = normalizeClip({...raw, frames: raw.frames.toReversed().map((f, i) => ({...f, timestampMs: i * 100}))}, {frames: 32});
for (const [key, amplitude] of [['camrevPhase30', .3], ['camrevPhase70', .7]]) {
  const query = normalizeClip(raw, {frames: 32});
  for (let t = 0; t < query.frames; t++) for (const d of [126, 127, 128, 129])
    query.features[t * 134 + d] = query.features[d] + (query.features[t * 134 + d] - query.features[d]) * amplitude;
  queries[key] = query;
}
for (const key of ['camrevNormal', 'camrevReverse', 'camrevPhase30', 'camrevPhase70']) add(key, key, 'camrev');
// CAMEASY: shared low-cadence and partial-hand diagnostics, without changing report payloads.
for (const fps of [4, 5, 6.1]) {
  const q = matcher.decodeTemplate(template);
  queries[`cameasyFps${fps}`] = {...q, fps, capture:{...q.capture, fps}};
  add(`cameasy fps ${fps}`, `cameasyFps${fps}`, 'correct');
}
for (const sourceFrames of [3, 4, 5]) {
  const q = matcher.decodeTemplate(template);
  queries[`cameasyFrames${sourceFrames}`] = {...q, capture:{...q.capture, sourceFrames}};
  add(`cameasy frames ${sourceFrames}`, `cameasyFrames${sourceFrames}`, 'correct');
}
for (const missing of [8, 12, 16]) {
  const q = matcher.decodeTemplate(template);
  const seen = Array.from({length:q.frames},(_,t)=>t).filter(t=>q.mask[t*134+27]);
  for (const t of seen.slice(0,missing)) q.mask.fill(0,t*134,t*134+63);
  queries[`cameasyPartial${missing}`] = q;
  add(`cameasy partial ${missing}`, `cameasyPartial${missing}`, 'correct');
}
// CAMSCORE6: real single-hand and two-hand controls, including a held start and finish.
for (const i of [1, 3, 6]) {
  const {word, template} = gapCorpus[i];
  const save = (variant, query) => {
    const key = 'v6' + variant + i;
    queries[key] = query;
    add('v6 ' + variant + ' ' + word, key, 'trackingGap' + i);
  };
  const q = matcher.decodeTemplate(template);
  save('mirror', matcher.mirrorClip(q));
  for (const ratio of [.5, 2]) {
    save(ratio < 1 ? 'fast' : 'slow', {...q,
      timestampsMs: q.timestampsMs.map(ms => ms * ratio),
      capture: {...q.capture, durationMs: q.capture.durationMs * ratio}});
  }
  if (i === 1) {
    const padded = matcher.decodeTemplate(template);
    for (let t = 0; t < q.frames; t++) {
      const src = Math.round(Math.min(1, Math.max(0, (t - 8) / 15)) * (q.frames - 1)) * 134;
      padded.features.set(q.features.subarray(src, src + 134), t * 134);
      padded.mask.set(q.mask.subarray(src, src + 134), t * 134);
      padded.timestampsMs[t] = t * 2000 / (q.frames - 1);
    }
    padded.capture.durationMs = 2000;
    save('padded', padded);
  }
  if (i === 3) {
    for (const variant of ['normal', 'slow', 'fast']) save('replay' + variant, matcher.mirrorClip(gapReplay(template, variant).query));
    // One complete seated repetition from the owner's capture, retimed to fit the two-second option.
    const real = queries.owner;
    for (const durationMs of [1000, 2000]) {
      const ratio = durationMs / real.capture.durationMs;
      save('owner' + durationMs, matcher.mirrorClip({...real,
        timestampsMs: real.timestampsMs.map(ms => ms * ratio),
        fps: real.fps / ratio,
        capture: {...real.capture, durationMs, fps: real.capture.fps / ratio,
          maxHandGapMs: real.capture.maxHandGapMs.map(ms => ms * ratio)}}));
    }
  }
  if (i === 6) {
    const partial = matcher.decodeTemplate(template);
    // Right hand first appears at frame 8. Retain four observations.
    for (let t = 12; t < partial.frames; t++) {
      partial.mask.fill(0, t * 134 + 63, t * 134 + 126);
      partial.mask.fill(0, t * 134 + 128, t * 134 + 130);
      partial.features[t * 134 + 133] = 0;
    }
    partial.capture.maxHandGapMs[1] = partial.capture.durationMs * 20 / 32;
    save('partial', matcher.mirrorClip(partial));
    save('missing', matcher.keepHand(q, 0));
  }
}
// CAMSCORE6 review negatives, through the same observed mask used by capture.
function rejectBoth(key, query, target) {
  queries[key] = query;
  queries[key + 'Mirror'] = matcher.mirrorClip(query);
  add(key, key, target);
  add(key + ' mirrored', key + 'Mirror', target);
}
const { ActiveSpan } = await import(pathToFileURL(`${website}/lib/sign-practice/capture/active-span.ts`));
// A smooth but undersized stroke must fail even at the right tempo.
const small = matcher.decodeTemplate(templates.camrev);
for (let t = 0; t < small.frames; t++) for (let d = 126; d < 130; d++) {
  const i = t * 134 + d;
  small.features[i] = small.features[d] + .2 * (small.features[i] - small.features[d]);
}
rejectBoth('rejectLandmarkNoiseSmallStroke', small, 'camrev');
// Keep the dynamic metadata to check the actual template motion, including a finger-only stroke.
for (const key of ['v6StillShape', 'v6FingerOnly']) {
  const target = templates[key] = structuredClone(templates.camrev);
  for (let t = 0; t < target.frames; t++) {
    for (let d = 126; d < 130; d++) target.features[t * 134 + d] = target.features[d];
    if (key === 'v6FingerOnly') target.features[t * 134 + 24] += Math.round(500 * t / (target.frames - 1));
  }
  const q = queries[key] = matcher.decodeTemplate(target);
  if (key === 'v6StillShape') {
    for (let t = 0; t < q.frames; t++) q.features[t * 134 + 24] += (t % 2) * .001;
  }
  add(key, key, key);
}
rejectBoth('rejectLandmarkNoiseFinger', queries.v6StillShape, 'v6FingerOnly');
const span = new ActiveSpan('dynamic', 3500);
const heldFrame = owner.frames[43];
for (let i = 0; i < 145; i++) {
  span.push({...heldFrame, timestampMs: i * 1000 / 24,
    hands: heldFrame.hands.map(hand => hand.map(([x, y, z]) => [x + (i % 2) * .004, y, z]))}, owner.aspect);
}
rejectBoth('rejectCaptureJitter', extract(span.finish().frames), 'trackingGap3');
function noisyHold(amplitude, seed, gap = 0, scale = 1, dropHands = false, start = 70) {
  const noisy = new ActiveSpan('dynamic', 3500);
  const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const scaled = ([x, y, z, ...rest]) => [.5 + (x - .5) * scale, .5 + (y - .5) * scale, z * scale, ...rest];
  const hands = heldFrame.hands.map(hand => hand.map(scaled));
  const frames = [];
  for (let i = 0; i < 145; i++) {
    const missing = dropHands && i >= start && i < start + gap;
    frames.push({...heldFrame, timestampMs: i * 1000 / 24,
      pose: dropShoulders(heldFrame, i - start, gap).map(scaled),
      hands: hands.map(hand => missing ? null : hand.map(([x, y, z]) =>
        [x + amplitude * noise(), y + amplitude * noise(), z]))});
    noisy.push(frames.at(-1), owner.aspect);
  }
  // Even when segmentation rejects a perfectly still hold, exercise the matcher on all frames.
  const segment = noisy.finish();
  return extract(segment.reasons.length ? frames : segment.frames);
}
function dropShoulders(frame, offset, gap) {
  return frame.pose.map((p, j) => (j === 11 || j === 12) && offset >= 0 && offset < gap ? [...p.slice(0, 3), 0] : p);
}
for (const amplitude of [.00225, .003, .006]) {
  rejectBoth('rejectLandmarkNoise' + amplitude, noisyHold(amplitude, 42), 'trackingGap3');
}
// Pin raw replay parameters, so Flutter exercises its own capture and resampling.
const rawGaps = [];
function recordGap(query, gap, seed, params) {
  for (const mirrored of [false, true]) {
    const r = matcher.matchSign(mirrored ? matcher.mirrorClip(query) : query, templates.trackingGap3);
    rawGaps.push({gap, seed, ...params, mirrored, score: r.score, usable: r.quality.usable, reasons: r.reasons});
  }
}
for (const gap of [2, 3]) {
  for (const seed of [...Array.from({length: 20}, (_, i) => i + 1), 42]) {
    recordGap(noisyHold(.00225, seed, gap), gap, seed);
  }
  const moving = new ActiveSpan('dynamic', 3500);
  for (const [i, frame] of owner.frames.entries()) {
    moving.push({...frame, pose: dropShoulders(frame, i - 28, gap)}, owner.aspect);
  }
  recordGap(extract(moving.finish().frames), gap);
}
// Reproduce R4, then sweep both sides of it with repeatable random landmark noise.
recordGap(noisyHold(.005, 42, 0, .5), 0, 42, {scale: .5, amplitude: .005});
// A gap near the end leaves a noisy two-frame fragment.
recordGap(noisyHold(.01, 115760786, 2, .3, true, 135), 2, 115760786,
  {scale: .3, amplitude: .01, dropHands: true, start: 135});
let state = 42;
for (const scale of [.3, .4, .5, .7, 1, 1.5]) for (const amplitude of [0, .00225, .005, .006, .01]) {
  for (const gap of [0, 1, 2, 3]) for (const dropHands of [false, true]) {
    const seed = state = (Math.imul(state, 22695477) + 1) >>> 0;
    const start = 1 + (seed >>> 8) % 140;
    recordGap(noisyHold(amplitude, seed, gap, scale, dropHands, start), gap, seed, {scale, amplitude, dropHands, start});
  }
}
// A finger detected in two different positions with a gap between them has no observed stroke.
const interrupted = structuredClone(queries.v6StillShape);
for (let t = 14; t < interrupted.frames; t++) {
  if (t < 17) interrupted.mask.fill(0, t * 134, t * 134 + 63);
  else interrupted.features[t * 134 + 24] += .05;
}
rejectBoth('rejectLandmarkNoiseGap', interrupted, 'v6FingerOnly');
// Even for a still target, switching wrist anchors alone cannot establish a live capture.
const anchorOnly = matcher.decodeTemplate(templates.v6StillShape);
anchorOnly.capture.poseCoverage = 1 - 2 / anchorOnly.frames;
for (const t of [5, 25]) {
  anchorOnly.mask.fill(0, t * 134 + 130, t * 134 + 132);
  anchorOnly.features[t * 134 + 127] += .15;
}
rejectBoth('rejectLandmarkNoiseAnchor', anchorOnly, 'v6StillShape');
const jitter = matcher.decodeTemplate(template);
for (let t = 0; t < jitter.frames; t++) {
  jitter.features.set(reference.features.subarray(27 * 134, 28 * 134), t * 134);
  jitter.mask.set(reference.mask.subarray(27 * 134, 28 * 134), t * 134);
  for (const d of [126, 128]) jitter.features[t * 134 + d] += (t % 2) * .0001;
}
rejectBoth('rejectWristJitter', jitter, 'trackingGap3');
function missingHand(tpl, missing) {
  const q = matcher.keepHand(matcher.decodeTemplate(tpl), 1 - missing);
  for (let t = 0; t < q.frames; t++) q.features[t * 134 + 132 + missing] = 0;
  q.capture.maxHandGapMs[missing] = q.capture.durationMs;
  return q;
}
templates.twoActive = speedTemplates.get(speedFixture.corpus[6].id);
rejectBoth('rejectMissingRight', missingHand(templates.twoActive, 1), 'twoActive');
const missingLeft = missingHand(template, 0);
rejectBoth('rejectMissingLeft17', missingLeft, 'trackingGap3');
const sparse = structuredClone(template);
templates.sparse = sparse;
sparse.mask.fill(0, 0, 63);
sparse.mask.fill(0, 126, 128);
sparse.features[132] = 0;
rejectBoth('rejectMissingLeft16', missingLeft, 'sparse');
const regressions = { x1: results(x1), x2: results(x2Vectors()), speed: results(speed) };
const sourceCommit = execFileSync('git', ['-C', website, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
process.stdout.write(JSON.stringify({ sourceCommit, queries, templates, cases, windows, crops, motion, qc, oneHand, regressions, rawGaps },
  (_key, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
