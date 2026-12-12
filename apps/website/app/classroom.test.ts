import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeClasses, decodeMembers, decodeMyClasses, decodeClassPreview, decodeOnboarding, classJoinHref} from '../lib/classroom.ts';
import {decodeInbox} from '../lib/notifications.ts';
import {safeReturn, authUrl} from '../lib/auth-rules.ts';

const id = 'a'.repeat(24);
test('classroom decoders reject malformed identities and omit private account fields', () => {
  assert.equal(decodeClasses({items: [{id: 'bad'}]}), undefined);
  assert.equal(decodeMembers({items: [{memberId: id, state: 'ACTIVE'}]}), undefined);
  const members = decodeMembers({items: [{memberId: id, displayName: 'Hoa', state: 'ACTIVE', email: 'private@example.test', userId: id}], nextCursor: null});
  assert.equal(members?.items[0].displayName, 'Hoa');
  assert.equal('email' in (members?.items[0] ?? {}), false);
  assert.equal('userId' in (members?.items[0] ?? {}), false);
  assert.equal(decodeMyClasses({items: [], invitations: []})?.items.length, 0);
  assert.equal(decodeClassPreview({className: 'A', teacherName: 'B', joinMode: 'OPEN', consent: {version: 'v1'}})?.consentVersion, 'v1');
  assert.equal(decodeOnboarding({understood: 'true'}), undefined);
  assert.deepEqual(decodeOnboarding({understood: true}), {understood: true});
});
test('QR links contain only the join code and open the consent entry page', () => {
  assert.equal(classJoinHref('ABCD-EFGH', 'vi'), '/app/lop-cua-toi?code=ABCD-EFGH');
  assert.equal(classJoinHref('ABCD-EFGH', 'en'), '/en/app/lop-cua-toi?code=ABCD-EFGH');
});
test('renewal keeps the actual teacher verification independently of suspension', () => {
  for (const teacherVerified of [false, true]) {
    const decoded = decodeMyClasses({items: [{classId: id, name: 'Open draft', teacherName: 'Draft teacher', teacherVerified, state: 'ACTIVE', role: 'STUDENT', suspended: false, consentCurrent: false, consentVersion: 'new'}], invitations: []});
    assert.equal(decoded?.items[0].teacherVerified, teacherVerified);
    assert.equal(decoded?.items[0].suspended, false);
  }
});
test('class notifications link only to the authenticated My classes page', () => {
  const notice = {_id: id, title: 'Invitation', body: 'Review consent', kind: 'CLASS_INVITATION'};
  assert.equal(decodeInbox({items: [{...notice, route: '/app/lop-cua-toi'}]})?.[0].href, '/app/lop-cua-toi');
  assert.equal(decodeInbox({items: [{...notice, route: '/app/lop-cua-toi?code=private'}]})?.[0].href, undefined);
});
test('signed-out QR navigation preserves the class code through login with a bounded return allowlist', () => {
  const join = '/app/lop-cua-toi?code=ABCD-EFGH';
  assert.equal(safeReturn(join), join);
  assert.equal(safeReturn(`/en${join}`), `/en${join}`);
  assert.equal(new URL(authUrl('login', join), 'https://signvoice.test').searchParams.get('returnTo'), join);
  assert.equal(safeReturn(`/app/giao-vien/hoc-sinh?class=${id}`), `/app/giao-vien/hoc-sinh?class=${id}`);
  for (const value of [`${join}&next=https://evil.test`, '/app/lop-cua-toi?code=bad', '//evil.test/app/lop-cua-toi', '/app/giao-vien/hoc-sinh?class=bad']) assert.equal(safeReturn(value), undefined);
});
