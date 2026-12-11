import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeTeacherApplication, decodeTeacherPage, teacherReviewActions, teacherApplicationErrorKey, teacherWorkspaceHref} from '../lib/teacher-application.ts';
import vi from '../messages/vi/teacher.ts';
import en from '../messages/en/teacher.ts';
import {buildAdminModules, decodeAdminAuth} from './(app)/app/quan-tri/quan-tri-data.ts';

const row = {id: '0123456789abcdef01234567', userId: '0123456789abcdef01234568', displayName: 'An', organisation: 'Hoa Mai', role: 'TEACHER', message: '', status: 'PENDING', version: 1, reviewReason: '', reviewedAt: null, createdAt: '2026-12-11T00:00:00.000Z'};
test('teacher application decoder distinguishes no application from malformed private data', () => {
  assert.equal(decodeTeacherApplication(null), null);
  assert.equal(decodeTeacherApplication({}), undefined);
  assert.equal(decodeTeacherApplication({...row, status: 'VERIFIED'}), undefined);
  assert.equal(decodeTeacherApplication({...row, version: 0}), undefined);
  assert.equal(decodeTeacherApplication({...row, isDeaf: 'false'}), undefined);
  assert.equal(decodeTeacherApplication(row)?.displayName, 'An');
  assert.deepEqual(decodeTeacherPage({items: [row], nextCursor: null})?.items, [decodeTeacherApplication(row)]);
  assert.equal(decodeTeacherPage({items: [null], nextCursor: null}), undefined);
});
test('only valid teacher transitions are offered, with matching VI and literal EN copy', () => {
  assert.deepEqual(teacherReviewActions('PENDING'), ['approve', 'reject']);
  assert.deepEqual(teacherReviewActions('APPROVED'), ['revoke']);
  assert.deepEqual(teacherReviewActions('REJECTED'), ['approve']);
  assert.deepEqual(teacherReviewActions('REVOKED'), ['approve']);
  assert.deepEqual(Object.keys(vi).sort(), Object.keys(en).sort());
  assert.equal(vi.applyTitle, 'Đăng ký làm giáo viên');
  assert.equal(en.applyTitle, 'Apply to be a teacher');
});
test('teacher review navigation is available only to administrators with users:write', () => {
  const modules = (role: string, permissions: string[]) => buildAdminModules(decodeAdminAuth({role, customRoleId: 'custom', permissions}));
  assert.ok(modules('USER', ['admin:access', 'users:write']).some(module => module.href === '/app/quan-tri/giao-vien'));
  for (const permissions of [[], ['users:write'], ['staff:access', 'users:write'], ['admin:access']]) {
    assert.ok(!modules('USER', permissions).some(module => module.key === 'teachers'));
  }
});

test('teacher workspace navigation requires session permission even when an application is approved', () => {
  assert.equal(teacherWorkspaceHref([]), undefined);
  assert.equal(teacherWorkspaceHref(['admin:access']), undefined);
  assert.equal(teacherWorkspaceHref(['teacher:use']), '/app/giao-vien');
});

test('resubmission cooldown has a clear message distinct from duplicate applications and rate limiting', () => {
  assert.equal(teacherApplicationErrorKey({status: 409, code: 'TEACHER_REAPPLY_COOLDOWN'}), 'cooldown');
  assert.equal(teacherApplicationErrorKey({status: 409, code: 'TEACHER_APPLICATION_EXISTS'}), 'exists');
  assert.equal(teacherApplicationErrorKey({status: 429}), 'rateLimited');
  assert.equal(teacherApplicationErrorKey({status: 503}), 'saveError');
  assert.match(vi.cooldown, /24 giờ/);
  assert.match(en.cooldown, /24 hours/);
});
