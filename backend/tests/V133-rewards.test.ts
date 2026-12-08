import {afterAll, beforeAll, beforeEach, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {User} from '../src/models/User.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {RewardDefinition, RewardEvaluation, RewardGrant, RewardVoucher} from '../src/models/Reward.model';
import {evaluateRewards, grantReward} from '../src/services/rewards.service';

let app: Awaited<ReturnType<typeof createApp>>, userId: Types.ObjectId, admin: string, previewAdmin: string;
const now = new Date('2026-12-04T12:30:00Z');
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const data = (await request(app).post('/api/v1/auth/register').send({email: 'v133@example.test', password: 'Learning2026!', displayName: 'V133'}).expect(201)).body.data;
  userId = new Types.ObjectId(data.user.id); admin = `Bearer ${data.tokens.accessToken}`;
  await User.updateOne({_id: userId}, {$set: {role: 'ADMIN'}});
  const previewer = (await request(app).post('/api/v1/auth/register').send({email: 'v133-preview@example.test', password: 'Learning2026!', displayName: 'Preview'}).expect(201)).body.data;
  previewAdmin = `Bearer ${previewer.tokens.accessToken}`;
  await User.updateOne({_id: previewer.user.id}, {$set: {role: 'ADMIN'}});
  await Promise.all([RewardDefinition.init(), RewardEvaluation.init(), RewardGrant.init(), RewardVoucher.init()]);
}, 120000);
beforeEach(async () => {
  for (const model of [RewardGrant, RewardDefinition, RewardEvaluation, RewardVoucher, LearningEvent, UserSettings]) await model.collection.deleteMany({});
});
afterAll(disconnectDatabase);
it.each(['GRANTED', 'CLAIMED', 'REVOKED'])('normalises a pre-V130 %s recurring voucher once after timezone travel without reallocating stock', async status => {
  const reward = await RewardDefinition.create({name: 'Legacy', kind: 'VOUCHER_CODE', oncePerUser: false, grantedCount: 1, criteria: {type: 'STREAK_DAYS', threshold: 1}});
  const source = new Date('2026-12-04T11:30:00Z');
  await LearningEvent.create({userId, entryId: new Types.ObjectId(), topicId: new Types.ObjectId(), topicName: 'Legacy', kind: 'SELF_RATED', createdAt: source});
  const grant = await RewardGrant.create({userId, definitionId: reward._id, period: '2026-12-03', streakStart: '2026-12-03', streakEnd: '2026-12-03',
    streakDays: 1, grantedAt: new Date('2026-12-04T12:00:00Z'), status, name: 'Legacy', kind: 'VOUCHER_CODE', voucherCode: 'SPENT'});
  await RewardVoucher.create([{definitionId: reward._id, codeHash: 'spent', code: 'SPENT', allocatedTo: userId}, {definitionId: reward._id, codeHash: 'free', code: 'FREE'}]);
  await RewardEvaluation.create({userId, currentStreak: 1, evaluatedAt: grant.grantedAt});
  await UserSettings.create({userId, studyReminder: {timezone: 'Pacific/Kiritimati'}});
  const preview = await request(app).post(`/api/v1/admin/rewards/${reward._id}/preview`).set('Authorization', admin).send({}).expect(200);
  expect(preview.body.data.wouldReceive).toBe(0);
  expect((await RewardGrant.findById(grant._id))?.period).toBe('2026-12-03');
  await evaluateRewards(userId, now); await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(1);
  expect(await RewardGrant.findById(grant._id).select('+voucherCode').lean()).toMatchObject({period: '2026-12-04T11:30:00.000Z', sourceStart: source, sourceEnd: source, status, voucherCode: 'SPENT'});
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(1);
  expect(await RewardVoucher.countDocuments({allocatedTo: null})).toBe(1);
  // A separate streak earned after the legacy grant remains eligible.
  await LearningEvent.create({userId, entryId: new Types.ObjectId(), topicId: new Types.ObjectId(), topicName: 'Later', kind: 'PRACTICE', practiceId: `session:${new Types.ObjectId()}`, score: 10, applied: true, createdAt: new Date('2026-12-08T11:30:00Z')});
  await evaluateRewards(userId, new Date('2026-12-08T12:30:00Z'));
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(2);
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(2);
});
it('marks an incomplete account preview as a lower bound and leaves grants and checkpoints untouched', async () => {
  const reward = await RewardDefinition.create({name: 'Preview', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 1}});
  await User.create(Array.from({length: 51}, (_, i) => ({email: `v133-sample-${i}@example.test`, displayName: 'Sample', passwordHash: 'unused', status: 'ACTIVE'})));
  const result = await request(app).post(`/api/v1/admin/rewards/${reward._id}/preview`).set('Authorization', previewAdmin).send({}).expect(200);
  expect(result.body.data).toMatchObject({sampled: 50, partial: true, totalIsExact: false});
  expect(result.body.data.nextCursor).toMatch(/^[a-f\d]{24}$/);
  expect(await RewardGrant.countDocuments()).toBe(0);
  expect(await RewardEvaluation.countDocuments()).toBe(0);
});
it('retains the lost-calendar alias when subsequent history pages identify the legacy streak differently', async () => {
  const reward = await RewardDefinition.create({name: 'Legacy alias', kind: 'BADGE', oncePerUser: false, grantedCount: 1, criteria: {type: 'STREAK_DAYS', threshold: 1}});
  await RewardGrant.create({userId, definitionId: reward._id, period: '2026-12-03', streakStart: '2026-12-03', streakEnd: '2026-12-03',
    streakDays: 1, grantedAt: now, name: 'Legacy alias', kind: 'BADGE'});
  await grantReward(userId, reward._id, {days: 1, startDate: '2026-12-03', sourceStart: new Date('2026-12-02T10:30:00Z')}, now);
  await grantReward(userId, reward._id, {days: 1, startDate: '2026-12-05', sourceStart: new Date('2026-12-04T11:30:00Z')}, now);
  expect(await RewardGrant.countDocuments({definitionId: reward._id})).toBe(1);
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(1);
});
