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
  assert.deepEqual(decodeNavigationCounts({teachers: 5, collections: -1, contentReview: 1.5, users: 90}), {teachers: 5});
  assert.deepEqual(decodeNavigationCounts({teachers: Infinity, collections: '2'}), {});
  assert.throws(() => decodeNavigationCounts(null));
});
