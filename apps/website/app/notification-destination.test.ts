import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeInbox, notificationDestination} from '../lib/notifications.ts';

test('inbox destinations cover learning, rewards, permission requests, teachers, classes and unknown notices', () => {
  const id = 'a'.repeat(24);
  for (const [kind, route, destination] of [
    ['TEACHER', `/app/tu-dien/bo-suu-tap/${id}`, `/app/tu-dien/bo-suu-tap/${id}#collection-grants-title`],
    ['TEACHER', '/app/giao-vien', '/app/giao-vien'],
    ['TEACHER', '/app/ho-so/giao-vien', '/app/ho-so/giao-vien'],
    ['CLASS_INVITATION', '/app/lop-cua-toi', '/app/lop-cua-toi'],
    ['REWARD', '/rewards', '/app/phan-thuong'],
    ['STUDY_REMINDER', '/learn?tab=1', '/app/tu-dien/dang-hoc'],
    ['REVIEW', '/learn?tab=1', '/app/tu-dien/dang-hoc'],
    ['NEW_WORDS', '/learn', '/app/tu-dien'],
    ['UNKNOWN', 'https://evil.invalid', '/app/thong-bao'],
    ['UNKNOWN', '/app/giao-vien', '/app/thong-bao'],
    ['UNKNOWN', '/app/giao-vien?next=https://evil.invalid', '/app/thong-bao'],
  ]) {
    const notice = decodeInbox({items: [{_id: id, title: 'Title', body: 'Body', kind, route}]})?.[0];
    assert.ok(notice);
    assert.equal(notificationDestination(notice), destination);
  }
});

for (const [kind, route, destination] of [
  ['TEACHER', '/app/tu-dien/bo-suu-tap', '/app/tu-dien/bo-suu-tap'],
  ['TEST', '/notifications', '/app/thong-bao'],
]) {
  test(`${kind} backend payload ${route} opens ${destination}`, () => {
    const notice = decodeInbox({items: [{_id: 'a'.repeat(24), title: 'Title', body: 'Body', kind, route}]})?.[0];
    assert.ok(notice);
    assert.equal(notificationDestination(notice), destination);
  });
}
