import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildAdminListUrl, decodeAdminStats, validateRejectReason, mapAdminApiError, validateAdminEditorForm} from './(app)/app/quan-tri/quan-tri-data.ts';
import * as sessionFormat from './(app)/app/ho-so/session-format.ts';

test('admin account filters preserve literal search and custom role on the server', () => {
  const path = buildAdminListUrl('users', {search:'QA [one]',role:'custom:51a110ca1d1c700000000001',page:2});
  const url = new URL(path,'https://example.invalid');
  assert.equal(url.searchParams.get('customRoleId'),'51a110ca1d1c700000000001');
  assert.equal(url.searchParams.get('search'),'QA [one]');
  assert.equal(url.searchParams.get('page'),'2');
  assert.equal(new URL(buildAdminListUrl('users',{role:'STAFF'}),'https://example.invalid').searchParams.get('role'),'STAFF');
});
test('moderation limits reasons to 500 and gives a clear stale decision message', () => {
  assert.equal(validateRejectReason('x'.repeat(500)),null);
  assert.ok(validateRejectReason('x'.repeat(501)));
  assert.ok(validateRejectReason('   '));
  assert.equal(mapAdminApiError({status:409,code:'CONTENT_DECISION_CONFLICT'},'failure','staff'),'Nội dung đã được xử lý bởi người khác, tải lại');
});
test('statistics decode additive aggregate groups without exposing personal rows', () => {
  const stats = decodeAdminStats({content:{pending:7,pendingReview:3},learning:{activeLearners7Days:2,rememberedWords:15,cameraAttempts7Days:4}});
  assert.equal(stats.contentPendingReview,3);
  assert.deepEqual(stats.learning,{activeLearners7Days:2,rememberedWords:15,cameraAttempts7Days:4});
  assert.deepEqual(decodeAdminStats({content:{total:0}}).learning,{activeLearners7Days:0,rememberedWords:0,cameraAttempts7Days:0});
});
test('session display masks IPv4 and IPv6 and never falls back to raw malformed IP', () => {
  assert.equal(sessionFormat.maskSessionIp('203.0.113.42'),'203.0.113.xxx');
  assert.equal(sessionFormat.maskSessionIp('::ffff:203.0.113.42'),'203.0.113.xxx');
  assert.equal(sessionFormat.maskSessionIp('203.0.113.42, 10.0.0.1'),'203.0.113.xxx');
  assert.equal(sessionFormat.maskSessionIp('2001:db8::abcd'),'2001:db8:…');
  assert.equal(sessionFormat.maskSessionIp('untrusted'), '');
});
test('dictionary editor sends optional instruction, goal and social usage fields', () => {
  const form = {word:'Hello',definition:'A greeting',videoUrl:'https://example.org/a.mp4',thumbnailUrl:'',category:'51a110ca1d1c700000000001',difficulty:'BEGINNER',status:'DRAFT',tags:'',usageExample:'',instructionText:'  Raise your hand  ',learningGoal:'Say hello',socialUse:'Greeting friends'};
  const result = validateAdminEditorForm('dictionary',form as Parameters<typeof validateAdminEditorForm>[1], {editing:false});
  assert.equal(result.body?.instructionText,'Raise your hand');
  assert.equal(result.body?.learningGoal,'Say hello');
  assert.equal(result.body?.socialUse,'Greeting friends');
  assert.ok(validateAdminEditorForm('dictionary',{...form,instructionText:'x'.repeat(2001)} as Parameters<typeof validateAdminEditorForm>[1], {editing:false}).errors.instructionText);
});
