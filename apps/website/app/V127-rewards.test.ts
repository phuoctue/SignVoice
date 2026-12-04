import assert from 'node:assert/strict';
import test from 'node:test';
import {decodeRewards, milestoneProgress} from '../lib/rewards.ts';

test('reward payloads validate at the boundary without accepting client voucher secrets', () => {
  assert.equal(decodeRewards({enabled: true, streakDays: -1, grants: []}), undefined);
  const data = decodeRewards({enabled: true, streakDays: 11, next: {id: 'a', name: 'Tuần 2', icon: '🏅', threshold: 14},
    grants: [{_id: 'b', name: 'Tuần 1', kind: 'BADGE', status: 'GRANTED', seenAt: null, voucherCode: 'SECRET'}]});
  assert.ok(data); assert.equal(JSON.stringify(data).includes('SECRET'), false);
  assert.deepEqual(milestoneProgress(data), {remaining: 3, ratio: 11 / 14});
  assert.deepEqual(milestoneProgress({...data, streakDays: 20}), {remaining: 0, ratio: 1});
});
test('feature flag off and absent milestone remain valid', () => {
  const data = decodeRewards({enabled: false, streakDays: 0, next: null, grants: []});
  assert.ok(data); assert.deepEqual(milestoneProgress(data), {remaining: 0, ratio: 0});
});
