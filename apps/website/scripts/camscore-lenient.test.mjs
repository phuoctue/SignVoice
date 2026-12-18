import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { corpus, replay } from './V139-evaluate.mjs';
import { matchSign, activeHandSlot, decodeTemplate } from '../lib/sign-practice/matcher.ts';
import { buildScoredAttemptPayload, DEFAULT_CAMERA_POLICY } from '../lib/camera-practice-api.ts';
import { qualifyDirectory } from './camera-qualification.mjs';

test('CAMSCORE v3 tolerates imprecise complete phases while rejecting absent, frozen and short input', () => {
 let genuine = 0, wrong = 0;
 for (const source of corpus) {
  const query = replay(source.template, 'normal').query;
  genuine += Number(matchSign(query, source.template).passed(.5));
  for (const target of corpus) {
   if (source !== target) wrong += Number(matchSign(query, target.template).passed(.5));
   const frozen = {...query, features: Float64Array.from(query.features, (_v, i) => query.features[i % 134]), mask: Uint8Array.from(query.mask, (_v, i) => query.mask[i % 134])};
   const absent = {...query, mask: new Uint8Array(query.mask.length)};
   const short = {...query, capture: {...query.capture, durationMs: 249}};
   for (const invalid of [frozen, absent, short]) assert.equal(matchSign(invalid, target.template).passed(.5), false);
  }
 }
 assert.ok(genuine >= 10, `normal genuine: ${genuine}/11`);
 assert.ok(wrong <= 16, `normal wrong: ${wrong}/110`);
});

test('CAMSCORE bounded tracking gaps pass through the real payload quality gate', () => {
 const samples = corpus.filter(({word}) => ['1', '1 000 000 (một triệu)', 'anh', 'ăn mừng', 'bánh', 'băn khoăn', 'bầu trời'].includes(word));
 assert.equal(samples.length, 7);
 for (const {word, template} of samples) {
  const query = replay(template, 'gap25').query;
  const r = matchSign(query, template);
  assert.equal(r.passed(.5), true, `${word}: ${r.score}`);
  const payload = buildScoredAttemptPayload({attemptId:'camscore_gap_001', entryId:'0123456789abcdef01234567', score:r.score, quality:r.quality, reasons:r.reasons, durationMs:query.capture.durationMs, templateVersion:'1', policy:DEFAULT_CAMERA_POLICY});
  assert.equal(payload.outcome, 'PASS', word);
  assert.ok(payload.quality >= .7, word);
  assert.equal(matchSign(query, template, {quality:{maxGapMs:100}}).passed(.5), false, 'explicit policy stays authoritative');
 }
});

test('CAMSCORE qualification records synthetic tracking variants separately from real learners', async (t) => {
 const directory = mkdtempSync(join(tmpdir(), 'signvoice-camscore-qualification-'));
 t.after(() => rmSync(directory, {recursive:true, force:true}));
 const read = name => JSON.parse(readFileSync(new URL(`../lib/sign-practice/__fixtures__/${name}.json`, import.meta.url), 'utf8'));
 const packed = [...read('V139-additional-templates'), {packed:read('ban-khoe-khong')}, ...read('V104-occlusion-templates').filter(x=>!x.words.includes('bạn khỏe không') && !x.words.includes('bồn rửa mặt')).slice(0,10)];
 assert.equal(packed.length, corpus.length);
 const templates = [], recordings = [];
 const save = (name, data) => writeFileSync(join(directory, name), JSON.stringify(data, (_key,value)=>ArrayBuffer.isView(value)?Array.from(value):value));
 for (const [i, {template}] of corpus.entries()) {
  const hands = activeHandSlot(decodeTemplate(template)) === null ? 2 : 1;
  save(`template-${i}.json`, packed[i].packed);
  templates.push({id:`t${i}`,signId:`s${i}`,signerId:null,file:`template-${i}.json`,motion:'dynamic',dominantHand:'right',hands});
  for (const variant of ['normal', 'gap25']) {
   save(`query-${i}-${variant}.json`, {queries:{sample:replay(template,variant).query}});
   recordings.push({id:`r${i}-${variant}`,signId:`s${i}`,signerId:'p001',file:`query-${i}-${variant}.json`,query:'sample',motion:'dynamic',dominantHand:'right',hands,lighting:'normal',distance:'seated',shoulders:'full',source:'synthetic',consent:'granted'});
  }
 }
 save('qualification.json', {version:1,templates,recordings});
 const report = await qualifyDirectory(directory);
 console.log(JSON.stringify({genuine:report.genuine,impostor:report.impostor,status:report.status}));
 assert.equal(report.genuine.total, 22);
 assert.ok(report.genuine.accepted >= 15);
 assert.equal(report.impostor.total, 220);
 assert.ok(report.impostor.accepted <= 32, 'easier scoring remains within the documented qualification budget');
 assert.equal(report.learnerGenuine.total, 0);
 assert.equal(report.status, 'BLOCKED_DATA');
});

test('CAMSCORE moving wrong signs score below the correct static-zero replay', () => {
 const zero = corpus.find(({word})=>word==='0 (số không)').template;
 for (const word of ['1','1 000 000 (một triệu)','ẩm mốc']) {
  const other = corpus.find(row=>row.word===word).template;
  const wrong = matchSign(replay(other,'gap25').query,zero);
  const correct = matchSign(replay(zero,'gap25').query,zero);
  assert.ok(wrong.score < correct.score, word);
  assert.ok(wrong.quality.usable, word);
 }
});
