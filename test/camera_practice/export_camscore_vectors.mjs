// Export with Node 24 against CAMSCORE commit 93f3dc7a's apps/website directory.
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
for (const target of speedFixture.targets.slice(0, 4)) for (const rate of [1, 2.5]) for (const variant of variants) {
  for (const source of [target.id, target.impostors[0]]) {
    const { query } = attempt(speedTemplates.get(source), rate, variant);
    const r = matcher.matchSign(query, speedTemplates.get(target.id));
    speed.push({ name: `${target.id}/${source}/${rate}/${variant}`, result: { score: r.score, reasons: r.reasons, passed: r.passed(.5) } });
  }
}
const regressions = { x1: results(x1), x2: results(x2Vectors()), speed: results(speed) };
const sourceCommit = execFileSync('git', ['-C', website, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
process.stdout.write(JSON.stringify({ sourceCommit, queries, templates, cases, windows, crops, regressions },
  (_key, value) => ArrayBuffer.isView(value) ? Array.from(value) : value));
