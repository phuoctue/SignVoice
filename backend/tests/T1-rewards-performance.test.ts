import {afterAll, beforeAll, expect, it} from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {User} from '../src/models/User.model';
import {RewardDefinition, RewardGrant} from '../src/models/Reward.model';
import {AuditAction, AuditLog} from '../src/models/AuditLog.model';
import {UserNotification} from '../src/models/Notification.model';
import {grantRewardsBulk} from '../src/services/rewards.service';
import {loadFactor} from './load-tolerance';

beforeAll(connectDatabase, 30000);
afterAll(disconnectDatabase);
it('grants 50 by 20 pairs with batched persistence within the local 8 second budget', async () => {
  const users = await User.insertMany(Array.from({length: 51}, (_, i) => ({email: `t1-perf-${i}@example.test`, displayName: `T1 ${i}`})));
  const rewards = await RewardDefinition.insertMany(Array.from({length: 20}, (_, i) => ({name: `T1 ${i}`, kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 365}})));
  await Promise.all([RewardGrant.init(), RewardDefinition.init(), UserNotification.init(), AuditLog.init()]);
  const counts: Record<string, number> = {};
  mongoose.set('debug', (collection: string, method: string) => {const key = `${collection}.${method}`; counts[key] = (counts[key] || 0) + 1;});
  const factorBefore = loadFactor();
  const start = performance.now();
  let result: Awaited<ReturnType<typeof grantRewardsBulk>>;
  try {result = await grantRewardsBulk(rewards.map(row => row._id), users.slice(1).map(row => row._id), users[0]._id, 'Benchmark F1');}
  finally {mongoose.set('debug', false);}
  const elapsedMs = Math.round(performance.now() - start);
  console.log('T1_F1_PERFORMANCE ' + JSON.stringify({elapsedMs, granted: result.granted, counts}));
  expect(result).toEqual({granted: 1000, skipped: [], failed: []});
  expect(await RewardGrant.countDocuments({seenAt: null})).toBe(1000);
  expect(await AuditLog.countDocuments({action: AuditAction.REWARD_GRANT})).toBe(1000);
  expect(await UserNotification.countDocuments({kind: 'REWARD', read: false})).toBe(1000);
  expect(counts['reward_grants.find']).toBe(1);
  expect(counts['reward_grants.insertMany']).toBe(1);
  expect(counts['audit_logs.insertMany']).toBe(1);
  expect(counts['user_notifications.insertMany']).toBe(1);
  // The 8 s budget is for a quiet machine; the batching counts above are the machine-independent guard.
  expect(elapsedMs).toBeLessThan(8000 * Math.max(factorBefore, loadFactor()));
}, 120000);

it('returns the full 1000-pair HTTP result within 8 seconds including authorization', async () => {
  const app = await createApp();
  const auth = (await request(app).post('/api/v1/auth/register').send({email: 't1-http-admin@example.test', password: 'Learning2026!', displayName: 'HTTP Admin'}).expect(201)).body.data;
  await User.updateOne({_id: auth.user.id}, {$set: {role: 'ADMIN'}});
  const users = await User.insertMany(Array.from({length: 50}, (_, i) => ({email: `t1-http-${i}@example.test`, displayName: `HTTP ${i}`})));
  const rewards = await RewardDefinition.insertMany(Array.from({length: 20}, (_, i) => ({name: `HTTP ${i}`, kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 365}})));
  const factorBefore = loadFactor();
  const start = performance.now();
  const response = await request(app).post('/api/v1/admin/rewards/grant-bulk').set('Authorization', `Bearer ${auth.tokens.accessToken}`)
    .send({rewardIds: rewards.map(row => String(row._id)), userIds: users.map(row => String(row._id)), reason: 'Benchmark HTTP F1'}).expect(200);
  const elapsedMs = Math.round(performance.now() - start);
  console.log('T1_F1_HTTP_PERFORMANCE ' + JSON.stringify({elapsedMs, granted: response.body.data.granted}));
  expect(response.body.data).toEqual({granted: 1000, skipped: [], failed: []});
  expect(await RewardGrant.countDocuments({userId: {$in: users.map(row => row._id)}, seenAt: null})).toBe(1000);
  expect(elapsedMs).toBeLessThan(8000 * Math.max(factorBefore, loadFactor()));
}, 120000);
