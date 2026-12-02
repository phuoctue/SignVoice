import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scoringReportPayload} from '../lib/scoring-reports.ts';

test('report contains only allowed metadata for any camera verdict', () => {
  for (const outcome of ['PASS', 'FAIL', 'BYPASS'] as const) {
    const payload = scoringReportPayload({entryId: 'a'.repeat(24), attemptId: 'attempt_1', score: .4,
      quality: .8, reasons: ['LOW_FPS'], templateVersion: '1', scorerVersion: 'v1', durationMs: 3000, outcome},
      {url: `/sign-media/tpl/${'b'.repeat(64)}.json`, status:'READY', version:'1'});
    assert.equal(payload?.verdict, outcome);
    assert.equal(payload?.templateHash, 'b'.repeat(64));
    assert.equal(payload?.client, 'web');
    assert.ok(payload);
    assert.deepEqual(Object.keys(payload).sort(), ['entryId','templateHash','templateVersion','verdict','score','quality','reasons','client','appVersion'].sort());
  }
});
test('report requires the attempt template identity', () => {
  assert.equal(scoringReportPayload(undefined, null), null);
});
test('reports the artifact checksum and binds it to the media identifier', () => {
  const payload = scoringReportPayload({entryId:'a'.repeat(24),attemptId:'attempt_1',score:.8,quality:1,
    reasons:[],templateVersion:'1',scorerVersion:'v1',durationMs:4000,outcome:'PASS'},
    {url:`/sign-media/tpl/${'b'.repeat(64)}.json`,status:'READY',version:'1',hash:'c'.repeat(64)});
  assert.equal(payload?.templateHash, 'c'.repeat(64));
  assert.equal(payload?.templateId, 'b'.repeat(64));
});
test('bypass without a template records explicit absence', () => {
  const payload = scoringReportPayload({entryId:'a'.repeat(24),attemptId:'attempt_1',score:0,quality:0,
    reasons:[],templateVersion:'none',scorerVersion:'v1',durationMs:0,outcome:'BYPASS'}, null);
  assert.equal(payload?.templateHash, null);
  assert.equal(payload?.verdict, 'BYPASS');
});
