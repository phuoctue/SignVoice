import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeTeacherSession, teacherProgress} from '../lib/teacher-workspace.ts';
import {decodeInbox, notificationAge} from '../lib/notifications.ts';
import {teacherRetryAt} from '../lib/teacher-application.ts';

test('teacher progress reflects real collections, a completed presentation read and sharing', () => {
  assert.deepEqual(teacherProgress([], undefined), [false, false, false]);
  assert.deepEqual(teacherProgress([{total: 0, sharing: ''}], undefined), [false, false, false]);
  assert.deepEqual(teacherProgress([{total: 2, sharing: ''}], undefined), [true, false, false]);
  assert.deepEqual(teacherProgress([{total: 2, sharing: 'link'}], {id: 'a'.repeat(24), at: 1000}), [true, true, true]);
  assert.equal(decodeTeacherSession('{"id":"other","at":1000}'), undefined);
  assert.equal(decodeTeacherSession('{"id":"aaaaaaaaaaaaaaaaaaaaaaaa","at":-1}'), undefined);
  assert.equal(decodeTeacherSession('{"id":"aaaaaaaaaaaaaaaaaaaaaaaa","at":1e100}'), undefined);
  assert.equal(decodeTeacherSession('{"id":["aaaaaaaaaaaaaaaaaaaaaaaa"],"at":1000}'), undefined);
  assert.equal(decodeTeacherSession('broken'), undefined);
  assert.deepEqual(decodeTeacherSession('{"id":"aaaaaaaaaaaaaaaaaaaaaaaa","at":1000}'), {id: 'a'.repeat(24), at: 1000});
});

test('notification metadata preserves safe dates and kinds for type icons and relative time', () => {
  const rows = decodeInbox({items: [{_id: 'a'.repeat(24), title: 'Approved', body: 'Ready', kind: 'TEACHER_APPROVED', createdAt: '2026-12-11T12:00:00Z'}]});
  assert.equal(rows?.[0].kind, 'TEACHER_APPROVED');
  assert.equal(rows?.[0].createdAt, '2026-12-11T12:00:00Z');
  assert.deepEqual(notificationAge('2026-12-11T12:00:00Z', Date.parse('2026-12-11T12:03:00Z')), {value: -3, unit: 'minute'});
  assert.deepEqual(notificationAge('2026-12-11T12:00:00Z', Date.parse('2026-12-12T12:00:00Z')), {value: -1, unit: 'day'});
  assert.equal(notificationAge('invalid', 0), undefined);
  assert.equal(notificationAge(undefined, 0), undefined);
  assert.equal(decodeInbox({items: [{_id: 'a'.repeat(24), title: 'A', body: 'B', createdAt: 'invalid'}]})?.[0].createdAt, undefined);
});

test('teacher notification destinations use only the existing application/workspace allowlist', () => {
  const notice = { _id: 'a'.repeat(24), title: 'Teacher', body: 'Ready' };
  for (const route of ['/app/giao-vien', '/app/ho-so/giao-vien']) assert.equal(decodeInbox({items: [{...notice, route}]})?.[0].href, route);
  for (const route of ['https://evil.test', '//evil.test', '/app/giao-vien/unknown']) assert.equal(decodeInbox({items: [{...notice, route}]})?.[0].href, undefined);
});

test('teacher gate respects an explicit retry date or reset instead of adding a new 24-hour wait', () => {
  const row = {status: 'REVOKED' as const, reviewedAt: '2026-12-11T12:00:00Z'};
  assert.equal(teacherRetryAt({...row, retryAt: null}), null);
  assert.equal(teacherRetryAt({...row, cooldownResetAt: '2026-12-11T13:00:00Z'}), null);
  assert.equal(teacherRetryAt({...row, retryAt: '2026-12-11T14:00:00Z'}), Date.parse('2026-12-11T14:00:00Z'));
});
