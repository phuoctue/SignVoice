import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {RewardDefinition, RewardGrant, RewardVoucher} from '../src/models/Reward.model';
import {AuditAction, AuditLog} from '../src/models/AuditLog.model';
import {UserNotification} from '../src/models/Notification.model';
import {evaluateRewards, seedRewards, runRewardsBatch} from '../src/services/rewards.service';
import {learningRetention} from '../src/services/learning-retention.service';

let app: Awaited<ReturnType<typeof createApp>>, userId: Types.ObjectId, token: string, admin: string;
const now = new Date('2026-12-04T12:00:00Z');
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  async function register(name: string) {
    return (await request(app).post('/api/v1/auth/register').send({email: `${name}-${Date.now()}@example.test`, password: 'Learning2026!', displayName: name}).expect(201)).body.data;
  }
  const learner = await register('rewards'); userId = new Types.ObjectId(learner.user.id); token = `Bearer ${learner.tokens.accessToken}`;
  const owner = await register('rewards-admin');
  await User.updateOne({_id: owner.user.id}, {$set: {role: 'ADMIN'}}); admin = `Bearer ${owner.tokens.accessToken}`;
  await Promise.all([RewardDefinition.init(), RewardGrant.init(), RewardVoucher.init(), UserNotification.init()]);
});
beforeEach(async () => {
  vi.stubEnv('STREAK_REWARDS_ENABLED', 'true');
  await RewardGrant.deleteMany({}); await RewardDefinition.deleteMany({}); await RewardVoucher.deleteMany({});
  await LearningEvent.deleteMany({userId}); await UserNotification.deleteMany({userId});
});
afterAll(disconnectDatabase);
afterEach(() => {vi.unstubAllEnvs();});
async function activity(days: number, end = now, owner = userId) {
  // Voucher scenarios require the reserved server-graded origin; H1 covers rejection of self ratings.
  await LearningEvent.create(Array.from({length: days}, (_, i) => ({userId: owner, entryId: new Types.ObjectId(), topicId: new Types.ObjectId(), topicName: 'Rewards', kind: 'PRACTICE', practiceId: `session:${new Types.ObjectId()}`, score: 10, applied: true, createdAt: new Date(+end - i * 86400000)})));
}
const definition = (extra = {}) => RewardDefinition.create({name: 'Tuần 1', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 7}, ...extra});
it('seeds year-long defaults without overwriting admin edits', async () => {
  await seedRewards(); await seedRewards(); expect(await RewardDefinition.countDocuments()).toBe(76);
  await RewardDefinition.updateOne({seedKey: 'BADGE:7'}, {$set: {active: false}}); await seedRewards();
  expect((await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!.active).toBe(false);
});
it('parallel evaluations grant once with one audit and notification, including retroactive completed streaks', async () => {
  const reward = await definition(); await activity(14, new Date('2026-11-20T12:00:00Z'));
  await Promise.all(Array.from({length: 8}, () => evaluateRewards(userId, now)));
  expect(await RewardGrant.countDocuments({userId, definitionId: reward._id})).toBe(1);
  expect(await UserNotification.countDocuments({userId, kind: 'REWARD'})).toBe(1);
  expect(await AuditLog.countDocuments({action: AuditAction.REWARD_GRANT, resourceId: reward._id})).toBe(1);
  const summary = await request(app).get('/api/v1/rewards').set('Authorization', token).expect(200);
  expect(summary.body.data.grants).toHaveLength(1);
  expect(summary.body.data.grants[0]).toMatchObject({name: 'Tuần 1', kind: 'BADGE', status: 'GRANTED'});
  expect(summary.body.data.grants[0].reason).toBeUndefined();
});
it('summary reads automatically evaluate trusted activity and daily batches catch inactive learners', async () => {
  const reward = await definition(); await activity(7); await learningRetention(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id, userId})).toBe(1);
  await RewardGrant.deleteMany({}); await runRewardsBatch(now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id, userId})).toBe(1);
});
it('allocates voucher pool atomically across users, respects stock, never returns voucher secrets in lists', async () => {
  const reward = await definition({kind: 'VOUCHER_CODE', maxGrants: null});
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/vouchers`).set('Authorization', admin).send({codes: ['PRIVATE-CODE', 'PRIVATE-CODE']}).expect(200);
  expect(await RewardVoucher.countDocuments()).toBe(1);
  const other = await User.create({email: `other-${Date.now()}@example.test`, passwordHash: 'unused-test-hash', displayName: 'Other', role: 'USER', status: 'ACTIVE'});
  await activity(7); await activity(7, now, other._id);
  await Promise.all([evaluateRewards(userId, now), evaluateRewards(other._id, now)]);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(1);
  expect(await RewardVoucher.countDocuments({allocatedTo: {$ne: null}})).toBe(1);
  expect((await RewardDefinition.findById(reward._id))!.grantedCount).toBe(1);
  const list = await request(app).get('/api/v1/admin/rewards/grants').set('Authorization', admin).expect(200);
  expect(JSON.stringify(list.body)).not.toContain('PRIVATE-CODE');
});
it('honors validity, disabled flag, stock and revocation without granting again', async () => {
  const reward = await definition(); await activity(7);
  await definition({active: false}); await definition({validTo: new Date('2026-12-01')}); await definition({maxGrants: 0});
  await evaluateRewards(userId, now); expect(await RewardGrant.countDocuments()).toBe(1);
  const grant = await RewardGrant.findOne({definitionId: reward._id});
  await request(app).post(`/api/v1/admin/rewards/grants/${grant!._id}/revoke`).set('Authorization', admin).send({reason: 'Kiểm tra'}).expect(200);
  await evaluateRewards(userId, now); expect(await RewardGrant.countDocuments()).toBe(1);
  await request(app).post(`/api/v1/rewards/${grant!._id}/reveal`).set('Authorization', token).send({}).expect(404);
  process.env.STREAK_REWARDS_ENABLED = 'false'; await definition(); await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments()).toBe(1);
});
it('uses saved timezone across DST calendar days', async () => {
  const at = new Date('2026-11-03T20:00:00Z'); await definition({criteria: {type: 'STREAK_DAYS', threshold: 3}});
  await UserSettings.updateOne({userId}, {$set: {'studyReminder.timezone': 'America/New_York'}}, {upsert: true});
  await LearningEvent.create(['2026-11-01T04:30:00Z', '2026-11-01T06:30:00Z', '2026-11-02T05:30:00Z', '2026-11-03T05:30:00Z'].map(value => ({userId, entryId: new Types.ObjectId(), topicId: new Types.ObjectId(), topicName: 'DST', kind: 'SELF_RATED', createdAt: new Date(value)})));
  await evaluateRewards(userId, at); expect((await RewardGrant.findOne({userId}))!.streakDays).toBe(3);
});
it('supports thresholds beyond the retention window without shifting per-streak idempotency keys', async () => {
  const reward = await definition({oncePerUser: false, criteria: {type: 'STREAK_DAYS', threshold: 401}});
  await activity(405); await learningRetention(userId, now);
  await learningRetention(userId, new Date(+now + 86400000));
  const grants = await RewardGrant.find({definitionId: reward._id});
  expect(grants).toHaveLength(1); expect(grants[0].streakDays).toBe(405);
});
it('does not double-grant a recurring streak when a backfill moves its start date', async () => {
  const reward = await definition({oncePerUser: false}); await activity(7); await evaluateRewards(userId, now);
  await activity(1, new Date(+now - 7 * 86400000)); await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(1);
});
it('preview does not grant, CSV escapes formulas and voucher exhaustion rolls the transaction back', async () => {
  // Keep the MongoDB heartbeat clock real; preview uses the request's current time.
  const previewNow = new Date();
  const activityEnd = new Date(+previewNow - 86400000);
  activityEnd.setUTCHours(12, 0, 0, 0); // Distinct completed days across the saved New York timezone's DST changes.
  const reward = await definition({kind: 'VOUCHER_CODE', name: '=FORMULA'}); await activity(7, activityEnd);
  await evaluateRewards(userId, previewNow);
  expect((await RewardDefinition.findById(reward._id))!.grantedCount).toBe(0);
  expect(await RewardGrant.countDocuments()).toBe(0);
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/vouchers`).set('Authorization', admin).send({codes: ['CODE']}).expect(200);
  const preview = await request(app).post(`/api/v1/admin/rewards/${reward._id}/preview`).set('Authorization', admin).send({}).expect(200);
  expect(preview.body.data.wouldReceive).toBe(1); expect(await RewardGrant.countDocuments()).toBe(0);
  await evaluateRewards(userId, previewNow);
  expect(await RewardGrant.countDocuments({userId,definitionId:reward._id})).toBe(1);
  const csv = await request(app).get('/api/v1/admin/rewards/grants?export=csv').set('Authorization', admin).expect(200);
  expect(csv.body.data.csv).toContain("'=FORMULA"); expect(csv.body.data.csv).not.toContain('CODE');
});
it('enforces auth, separate read/write permissions, owner-only reveals and strict input', async () => {
  const reward = await definition({kind: 'VOUCHER_CODE'}); await activity(7);
  await request(app).get('/api/v1/rewards').expect(401);
  await request(app).get('/api/v1/admin/rewards').set('Authorization', token).expect(403);
  const readRole = await Role.create({name: 'Rewards reader', key: 'REWARDS_READER', permissions: ['staff:access', 'rewards:read']});
  await User.updateOne({_id: userId}, {$set: {customRoleId: readRole._id}});
  await request(app).get('/api/v1/admin/rewards').set('Authorization', token).expect(200);
  await request(app).post('/api/v1/admin/rewards').set('Authorization', token).send({name: 'No'}).expect(403);
  await User.updateOne({_id: userId}, {$unset: {customRoleId: 1}});
  await request(app).post(`/api/v1/admin/rewards/${reward._id}/vouchers`).set('Authorization', admin).send({codes: ['SECRET']}).expect(200);
  await evaluateRewards(userId, now); const grant = await RewardGrant.findOne({userId});
  await request(app).post(`/api/v1/rewards/${grant!._id}/reveal`).set('Authorization', admin).send({}).expect(404);
  const revealed = await request(app).post(`/api/v1/rewards/${grant!._id}/reveal`).set('Authorization', token).send({}).expect(200);
  expect(revealed.body.data.code).toBe('SECRET');
  await request(app).post('/api/v1/admin/rewards').set('Authorization', admin).send({name: 'Bad', criteria: {type: 'STREAK_DAYS', threshold: 0}}).expect(400);
});
