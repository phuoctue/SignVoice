import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {RewardDefinition, RewardGrant, RewardVoucher, RewardEvaluation} from '../src/models/Reward.model';
import {evaluateRewards, initializeRewards} from '../src/services/rewards.service';
import {rewardSeedCatalog} from '../src/services/reward-catalog';
import * as retention from '../src/services/learning-retention.service';
import {ensureRewardIndexes} from '../src/services/reward-indexes.service';
import {userTransaction} from '../src/services/user-data.service';

let app: Awaited<ReturnType<typeof createApp>>, userId: Types.ObjectId, adminId: Types.ObjectId, token: string, admin: string;
const now = new Date('2026-12-04T12:30:00Z');
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  async function register(name: string) {
    const data = (await request(app).post('/api/v1/auth/register').send({email: `${name}@example.test`, password: 'Learning2026!', displayName: name}).expect(201)).body.data;
    return {id: new Types.ObjectId(data.user.id), token: `Bearer ${data.tokens.accessToken}`};
  }
  const learner = await register('v130-learner'); userId = learner.id; token = learner.token;
  const owner = await register('v130-admin'); adminId = owner.id; admin = owner.token;
  await User.updateOne({_id: adminId}, {$set: {role: 'ADMIN'}});
  await Promise.all([RewardDefinition.init(), RewardGrant.init(), RewardVoucher.init(), RewardEvaluation.init()]);
});
beforeEach(async () => {
  process.env.STREAK_REWARDS_ENABLED = 'true';
  for (const model of [RewardGrant, RewardDefinition, RewardVoucher, RewardEvaluation, LearningEvent, UserSettings]) await model.collection.deleteMany({});
  await User.deleteMany({_id: {$nin: [userId, adminId]}});
  await User.updateOne({_id: userId}, {$unset: {customRoleId: 1}});
});
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);
const definition = (extra = {}) => RewardDefinition.create({name: 'V130', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 1}, ...extra});
async function activity(instants: string[], owner = userId) {
  // Voucher scenarios require the reserved server-graded origin; H1 covers rejection of self ratings.
  await LearningEvent.create(instants.map(value => ({userId: owner, entryId: new Types.ObjectId(), topicId: new Types.ObjectId(), topicName: 'V130', kind: 'PRACTICE', practiceId: `session:${new Types.ObjectId()}`, score: 10, applied: true, createdAt: new Date(value)})));
}
it('F1 preserves lifetime voucher and revoked evidence across authenticated learning reset', async () => {
  const reward = await definition({kind: 'VOUCHER_CODE'});
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/vouchers`).set('Authorization', admin).send({codes: ['V130-FIRST', 'V130-SECOND']}).expect(200);
  await activity(['2026-12-04T11:30:00Z']); await evaluateRewards(userId, now);
  const grant = (await RewardGrant.findOne({userId}))!;
  await request(app).post(`/api/v1/rewards/${grant._id}/reveal`).set('Authorization', token).send({}).expect(200);
  await request(app).post(`/api/v1/admin/rewards/grants/${grant._id}/revoke`).set('Authorization', admin).send({reason: 'V130 revoke'}).expect(200);
  await request(app).delete('/api/v1/users/data').set('Authorization', token).send({confirm: true}).expect(200);
  await activity(['2026-12-04T11:30:00Z']); await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({userId, definitionId: reward._id})).toBe(1);
  expect((await RewardGrant.findById(grant._id))?.status).toBe('REVOKED');
  expect(await RewardVoucher.countDocuments({allocatedTo: userId})).toBe(1);
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(1);
});
it('F2 starts rewards using existing indexes without any DDL permission', async () => {
  for (const model of [RewardDefinition, RewardGrant, RewardVoucher, RewardEvaluation]) vi.spyOn(model, 'createIndexes').mockRejectedValue(new Error('DDL denied'));
  await expect(initializeRewards()).resolves.toBeUndefined();
  expect(await RewardDefinition.countDocuments()).toBe(rewardSeedCatalog().length);
});
it.each([false, true])('F1 learning APIs cannot allocate a second voucher after reset (await first snapshot: %s)', async waitForSnapshot => {
  const reward = await definition({kind: 'VOUCHER_CODE'});
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/vouchers`).set('Authorization', admin).send({codes: ['RESET-FIRST', 'RESET-SECOND']}).expect(200);
  const topic = await Category.create({name: 'V130 reset', slug: `v130-reset-${waitForSnapshot}`, status: 'ACTIVE'});
  const word = await DictionaryEntry.create({word: 'V130 reset', definition: 'Reset fixture definition', categoryId: topic._id, createdBy: adminId, status: 'PUBLISHED', videoUrl: 'https://fixture.invalid/probe.mp4'});
  const codes: string[] = [];
  const readHistory = retention.learningRewardRetention;
  let captureSnapshot!: (value: Awaited<ReturnType<typeof readHistory>>) => void;
  const firstSnapshot = new Promise<Awaited<ReturnType<typeof readHistory>>>(resolve => {captureSnapshot = resolve;});
  vi.spyOn(retention, 'learningRewardRetention').mockImplementation(async (...args) => {
    const snapshot = await readHistory(...args);
    captureSnapshot(snapshot);
    return snapshot;
  });
  // Learning mutations launch reward evaluation on finish; seed evidence before its first snapshot.
  await activity([new Date().toISOString()]);
  for (let cycle = 0; cycle < 2; cycle++) {
    await request(app).post(`/api/v1/learning/topics/${topic._id}/start`).set('Authorization', token).send({}).expect(200);
    if (!cycle && waitForSnapshot) {
      expect((await firstSnapshot).rewardStreaks).toEqual([expect.objectContaining({days: 1})]);
    }
    await request(app).patch(`/api/v1/learning/words/${word._id}/progress`).set('Authorization', token).send({stage: 'LEARNING'}).expect(200);
    const result = await request(app).get('/api/v1/rewards').set('Authorization', token).expect(200);
    const grant = result.body.data.grants.find((item: {definitionId: string}) => item.definitionId === String(reward._id));
    expect(grant).toBeTruthy();
    const reveal = await request(app).post(`/api/v1/rewards/${grant._id}/reveal`).set('Authorization', token).send({}).expect(200);
    codes.push(reveal.body.data.code);
    if (!cycle) await request(app).delete('/api/v1/users/data').set('Authorization', token).send({confirm: true}).expect(200);
  }
  expect(new Set(codes).size).toBe(1);
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(1);
  expect(await RewardVoucher.countDocuments({allocatedTo: null})).toBe(1);
});
it('F2 fails closed on a missing unique index until explicit owner provisioning', async () => {
  await RewardGrant.collection.dropIndex('userId_1_definitionId_1_period_1');
  try {
    await expect(initializeRewards()).rejects.toThrow('REWARD_INDEXES_NOT_READY:reward_grants');
    expect(await RewardDefinition.countDocuments()).toBe(0);
  } finally {await ensureRewardIndexes(true);}
  await expect(initializeRewards()).resolves.toBeUndefined();
});
it.each(['expired', 'future', 'inactive', 'claimed-expired'])('F3 refuses %s voucher disclosure without changing grant state', async mode => {
  const reward = await definition({kind: 'VOUCHER_CODE'});
  await RewardVoucher.create({definitionId: reward._id, codeHash: 'v130', code: 'DO-NOT-DISCLOSE'});
  await activity(['2026-12-04T11:30:00Z']); await evaluateRewards(userId, now);
  const grant = (await RewardGrant.findOne({userId}))!;
  if (mode === 'claimed-expired') await request(app).post(`/api/v1/rewards/${grant._id}/reveal`).set('Authorization', token).send({}).expect(200);
  await RewardDefinition.updateOne({_id: reward._id}, {$set: mode === 'inactive' ? {active: false} : mode === 'future' ? {validFrom: new Date(Date.now() + 86400000)} : {validTo: new Date(0)}});
  const result = await request(app).post(`/api/v1/rewards/${grant._id}/reveal`).set('Authorization', token).send({}).expect(409);
  expect(JSON.stringify(result.body)).not.toContain('DO-NOT-DISCLOSE');
  expect((await RewardGrant.findById(grant._id))?.status).toBe(mode === 'claimed-expired' ? 'CLAIMED' : 'GRANTED');
});
it('F4 samples at most 50 accounts and exposes continuation for preview', async () => {
  const reward = await definition();
  await User.create(Array.from({length: 51}, (_, i) => ({email: `v130-${i}@example.test`, displayName: 'Sample', passwordHash: 'unused-test-hash', role: 'USER', status: 'ACTIVE'})));
  const compute = vi.spyOn(retention, 'learningRewardRetention');
  const result = await request(app).post(`/api/v1/admin/rewards/${reward._id}/preview`).set('Authorization', admin).send({}).expect(200);
  expect(compute.mock.calls.length).toBeLessThanOrEqual(50);
  expect(result.body.data).toMatchObject({sampled: 50, partial: true});
  expect(result.body.data.nextCursor).toMatch(/^[a-f\d]{24}$/);
  expect(await RewardGrant.countDocuments()).toBe(0);
});
it('F4 coalesces simultaneous owner evaluation before reading history', async () => {
  await definition(); await activity(['2026-12-04T11:30:00Z']);
  const compute = vi.spyOn(retention, 'learningRewardRetention');
  await Promise.all(Array.from({length: 8}, () => evaluateRewards(userId, now)));
  expect(compute).toHaveBeenCalledTimes(1);
  expect(await RewardGrant.countDocuments({userId})).toBe(1);
});
it('F4 skips historical evaluation when there are no active reward definitions', async () => {
  const compute = vi.spyOn(retention, 'learningRewardRetention');
  await evaluateRewards(userId, now);
  expect(compute).not.toHaveBeenCalled();
});
it('F4 checkpoints bounded history and eventually awards an 800-day streak', async () => {
  const reward = await definition({criteria: {type: 'STREAK_DAYS', threshold: 800}});
  await activity(Array.from({length: 805}, (_, i) => new Date(+now - i * 86400000).toISOString()));
  const first = await retention.learningRewardRetention(userId, now);
  expect(first.rewardStreaks.every(streak => streak.days <= 512)).toBe(true);
  await evaluateRewards(userId, now); await evaluateRewards(userId, now);
  expect((await RewardGrant.findOne({definitionId: reward._id}))?.streakDays).toBe(805);
  expect((await evaluateRewards(userId, now))?.streak.days).toBe(805);
});
it('F4 caps grant attempts and resumes the remaining historical streaks', async () => {
  const reward = await definition({oncePerUser: false});
  await activity(Array.from({length: 60}, (_, i) => new Date(+now - i * 2 * 86400000).toISOString()));
  await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(50);
  await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(60);
});
it('F4 aborts expired evaluation transactions before writing stock', async () => {
  await expect(userTransaction(userId, async session => {
    await RewardDefinition.create([{name: 'Deadline', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 1}}], {session});
  }, Date.now() - 1)).rejects.toMatchObject({code: 'REWARD_DEADLINE'});
  expect(await RewardDefinition.countDocuments()).toBe(0);
});
it.each([1, 2])('F5 timezone travel cannot award the same threshold-%i streak twice', async threshold => {
  const reward = await definition({oncePerUser: false, criteria: {type: 'STREAK_DAYS', threshold}});
  await activity(threshold === 1 ? ['2026-12-04T11:30:00Z'] : ['2026-12-03T11:30:00Z', '2026-12-04T11:30:00Z']);
  await request(app).patch('/api/v1/users/settings').set('Authorization', token).send({studyReminder: {enabled: false, hour: 20, minute: 0, weekdays: [1], timezone: 'Etc/GMT+12'}}).expect(200);
  await evaluateRewards(userId, now);
  await request(app).patch('/api/v1/users/settings').set('Authorization', token).send({studyReminder: {enabled: false, hour: 20, minute: 0, weekdays: [1], timezone: 'Pacific/Kiritimati'}}).expect(200);
  await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(1);
});
it.each(['ADMIN', 'CUSTOM'])('F6 denies manual self-grant and self-revoke for %s writers', async mode => {
  const reward = await definition(); let actor = adminId, authorization = admin;
  if (mode === 'CUSTOM') {
    const role = await Role.create({name: 'V130 writer', key: 'V130_WRITER', permissions: ['staff:access', 'rewards:read', 'rewards:write']});
    await User.updateOne({_id: userId}, {$set: {customRoleId: role._id}}); actor = userId; authorization = token;
  }
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/grant`).set('Authorization', authorization).send({userId: String(actor), reason: 'V130 self grant'}).expect(403);
  await activity(['2026-12-04T11:30:00Z'], actor); await evaluateRewards(actor, now);
  const grant = (await RewardGrant.findOne({userId: actor}))!;
  await request(app).post(`/api/v1/admin/rewards/grants/${grant._id}/revoke`).set('Authorization', authorization).send({reason: 'V130 self revoke'}).expect(403);
  expect((await RewardGrant.findById(grant._id))?.status).toBe('GRANTED');
});
