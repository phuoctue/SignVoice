import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeTeacherApplication, decodeTeacherPage, teacherReviewActions, teacherApplicationErrorKey, teacherWorkspaceHref, teacherFieldErrors, teacherServerReason, teacherRetryAt, filterTeacherApplications} from '../lib/teacher-application.ts';
import vi from '../messages/vi/teacher.ts';
import en from '../messages/en/teacher.ts';
import {authUrl, safeReturn} from '../lib/auth-rules.ts';
import {buildAdminModules, decodeAdminAuth} from './(app)/app/quan-tri/quan-tri-data.ts';

const row = {id: '0123456789abcdef01234567', userId: '0123456789abcdef01234568', displayName: 'An', organisation: 'Hoa Mai', role: 'TEACHER', message: '', status: 'PENDING', version: 1, reviewReason: '', reviewedAt: null, createdAt: '2026-12-11T00:00:00.000Z'};

test('built-in staff can manage rewards without account, role or session navigation', () => {
  const staff = decodeAdminAuth({role: 'STAFF'});
  assert.ok(staff.can('rewards:write'));
  assert.ok(buildAdminModules(staff).some(module => module.key === 'rewards'));
  for (const key of ['users', 'roles', 'sessions']) assert.ok(!buildAdminModules(staff).some(module => module.key === key));
  const custom = decodeAdminAuth({role: 'STAFF', customRoleId: 'limited', permissions: ['staff:access']});
  assert.ok(!custom.can('rewards:write'));
  assert.ok(!buildAdminModules(custom).some(module => module.key === 'rewards'));
});

test('teacher form flags blank and control-character fields and preserves specific server errors', () => {
  assert.deepEqual(teacherFieldErrors('  ', 'School\n'), {displayName: true, organisation: true});
  assert.deepEqual(teacherFieldErrors('An', 'School'), {displayName: false, organisation: false});
  assert.equal(teacherServerReason({serverMessage: 'Đăng ký giáo viên chưa sẵn sàng.'}, 'Fallback'), 'Đăng ký giáo viên chưa sẵn sàng.');
  assert.equal(teacherServerReason({}, 'Fallback'), 'Fallback');
  assert.equal(teacherRetryAt({status: 'REJECTED', reviewedAt: '2026-12-11T00:00:00Z'}), Date.parse('2026-12-12T00:00:00Z'));
  assert.equal(teacherRetryAt({status: 'PENDING', reviewedAt: null}), null);
  const decoded = decodeTeacherApplication(row);
  assert.ok(decoded);
  assert.equal(filterTeacherApplications([decoded], 'PENDING', 'hoa mai').length, 1);
  assert.equal(filterTeacherApplications([decoded], 'APPROVED', '').length, 0);
});

test('teacher signup survives sign-in in both locales without accepting sibling or external return paths', () => {
  for (const prefix of ['', '/en']) {
    const destination = `${prefix}/app/ho-so/giao-vien`;
    assert.equal(safeReturn(destination), destination);
    const url = new URL(authUrl('login', destination), 'https://example.test');
    assert.equal(url.searchParams.get('returnTo'), destination);
  }
  for (const destination of ['/app/ho-so/giao-vien/unknown', '//evil.test/app/ho-so/giao-vien', 'https://evil.test/app/ho-so/giao-vien']) assert.equal(safeReturn(destination), undefined);
});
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
  assert.deepEqual(teacherReviewActions('REJECTED'), ['approve', 'reset-cooldown']);
  assert.deepEqual(teacherReviewActions('REVOKED'), ['approve', 'reset-cooldown']);
  assert.deepEqual(Object.keys(vi).sort(), Object.keys(en).sort());
  assert.equal(vi.applyTitle, 'Đăng ký làm giáo viên');
  assert.equal(en.applyTitle, 'Apply to be a teacher');
});
test('teacher review navigation follows the scoped review permission for staff and custom roles', () => {
  const modules = (role: string, permissions: string[]) => buildAdminModules(decodeAdminAuth({role, customRoleId: 'custom', permissions}));
  assert.ok(modules('STAFF', ['staff:access', 'teachers:review']).some(module => module.href === '/app/quan-tri/giao-vien'));
  assert.ok(modules('USER', ['teachers:review']).some(module => module.key === 'teachers'));
  for (const permissions of [[], ['users:write'], ['staff:access', 'users:write'], ['admin:access']]) {
    assert.ok(!modules('USER', permissions).some(module => module.key === 'teachers'));
  }
});

test('teacher-only reviewers are not staff but retain their teacher review module', () => {
  const reviewer = decodeAdminAuth({role: 'USER', customRoleId: 'custom', permissions: ['teachers:review']});
  assert.equal(reviewer.isStaff, false);
  assert.ok(buildAdminModules(reviewer).some(module => module.key === 'teachers'));
});

test('a reset clears the client cooldown without losing the original review date', () => {
  assert.equal(teacherRetryAt({status: 'REVOKED', reviewedAt: '2026-12-11T00:00:00Z', cooldownResetAt: '2026-12-11T01:00:00Z'}), null);
  assert.equal(teacherRetryAt({status: 'REVOKED', reviewedAt: '2026-12-11T00:00:00Z', retryAt: null}), null);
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
