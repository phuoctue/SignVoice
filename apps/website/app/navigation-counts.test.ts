import assert from 'node:assert/strict';
import {test} from 'node:test';
import {badgeText, decodeNavigationCounts} from '../lib/navigation-counts.ts';

test('bell caps above 20 and navigation caps above 99 without losing the boundary', () => {
  for (const [count, expected] of [[1, '1'], [5, '5'], [20, '20'], [21, '20+'], [100, '20+']] as const) {
    assert.equal(badgeText(count, 20), expected);
  }
  assert.equal(badgeText(99), '99');
  assert.equal(badgeText(100), '99+');
});

test('only known, nonnegative integer counts are accepted; omitted permissions stay omitted', () => {
  assert.deepEqual(decodeNavigationCounts({collectionRequests: 0}), {collectionRequests: 0});
  assert.deepEqual(decodeNavigationCounts({classRequests: 3, classInvitations: 1}), {classRequests: 3, classInvitations: 1});
  assert.deepEqual(decodeNavigationCounts({teachers: 5, collections: -1, contentReview: 1.5, users: 90}), {teachers: 5});
  assert.deepEqual(decodeNavigationCounts({teachers: Infinity, collections: '2'}), {});
  assert.throws(() => decodeNavigationCounts(null));
});

test('navigation spoken counts match the visual cap in both languages', async () => {
  const {createTranslator} = await import('use-intl/core');
  for (const locale of ['vi', 'en'] as const) {
    const {default: messages} = await import(`../messages/${locale}/app.ts`);
    const t = createTranslator({locale, messages});
    assert.equal(t('pendingActionCount', {count: 99}), locale === 'vi' ? '99 vi\u1ec7c c\u1ea7n x\u1eed l\u00fd' : '99 pending actions');
    assert.equal(t('pendingActionCount', {count: 100}), locale === 'vi' ? 'h\u01a1n 99 vi\u1ec7c c\u1ea7n x\u1eed l\u00fd' : 'more than 99 pending actions');
  }
});
