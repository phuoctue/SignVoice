import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {AuditAction, AuditLog} from '../src/models/AuditLog.model';
import {UserNotification} from '../src/models/Notification.model';
import {RewardDefinition, RewardGrant, RewardVoucher} from '../src/models/Reward.model';

let app: Awaited<ReturnType<typeof createApp>>, admin: string, reader: string, learner: string, adminId: string;
const userIds: string[] = [], root = '/api/v1/admin/rewards';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const role = await Role.create({name: 'T1 reader', key: 'T1_READER', permissions: ['staff:access', 'rewards:read']});
  for (const name of ['admin', 'reader', 'learner', 'other']) {
    const data = (await request(app).post('/api/v1/auth/register').send({email: `t1-${name}@example.test`, password: 'Learning2026!', displayName: name}).expect(201)).body.data;
    const token = `Bearer ${data.tokens.accessToken}`;
    if (name === 'admin') {admin = token; adminId = data.user.id; await User.updateOne({_id: adminId}, {$set: {role: 'ADMIN'}});}
    else if (name === 'reader') {reader = token; await User.updateOne({_id: data.user.id}, {$set: {customRoleId: role._id}});}
    else {userIds.push(data.user.id); learner = token;}
  }
  await Promise.all([RewardDefinition.init(), RewardGrant.init(), RewardVoucher.init(), UserNotification.init()]);
}, 120000);
beforeEach(async () => {
  for (const model of [RewardDefinition, RewardGrant, RewardVoucher, UserNotification, AuditLog]) await model.deleteMany({});
});
it('reserves finite stock and vouchers in batches and reports shortages per pair', async () => {
  const finite = await definition({maxGrants: 1}), voucher = await definition({kind: 'VOUCHER_CODE'});
  await RewardVoucher.create({definitionId: voucher._id, codeHash: 'test-hash', code: 'PRIVATE-CODE'});
  const response = await grant([String(finite._id), String(voucher._id)]).expect(200);
  expect(response.body.data.granted).toBe(2); expect(response.body.data.failed).toHaveLength(2);
  expect(response.body.data.failed.map((row: {error: string}) => row.error)).toContain('Kho mã đã hết.');
  expect((await RewardDefinition.findById(finite._id))?.grantedCount).toBe(1);
  expect((await RewardDefinition.findById(voucher._id))?.grantedCount).toBe(1);
  expect((await RewardVoucher.findOne({definitionId: voucher._id}))?.allocatedTo?.toString()).toBe(userIds[0]);
  expect(JSON.stringify(response.body)).not.toContain('PRIVATE-CODE');
});
it('competing bulk requests cannot overspend shared stock for different recipients', async () => {
  const reward = await definition({maxGrants: 1}), ids = [String(reward._id)];
  const responses = await Promise.all(userIds.map(userId => grant(ids, [userId])));
  expect(responses.reduce((sum, response) => sum + response.body.data.granted, 0)).toBe(1);
  expect(await RewardGrant.countDocuments()).toBe(1);
  expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(1);
});
it.each(['audit', 'notification'])('rolls back stock, grants, vouchers and celebrations when batched %s persistence fails', async kind => {
  const reward = await definition({kind: 'VOUCHER_CODE'});
  await RewardVoucher.create({definitionId: reward._id, codeHash: 'rollback-hash', code: 'ROLLBACK-CODE'});
  const audit = vi.spyOn(kind === 'audit' ? AuditLog : UserNotification, 'insertMany').mockRejectedValueOnce(new Error('isolated persistence failure'));
  try {
    const response = await grant([String(reward._id)], [userIds[0]]).expect(200);
    expect(response.body.data.granted).toBe(0); expect(response.body.data.failed).toHaveLength(1);
    expect(await RewardGrant.countDocuments()).toBe(0); expect(await UserNotification.countDocuments()).toBe(0);
    expect((await RewardDefinition.findById(reward._id))?.grantedCount).toBe(0);
    expect((await RewardVoucher.findOne({definitionId: reward._id}))?.allocatedTo).toBeNull();
  } finally {audit.mockRestore();}
});
afterAll(disconnectDatabase);
const definition = (extra = {}) => RewardDefinition.create({name: 'Thưởng thử nghiệm', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 365}, ...extra});
const grant = (rewardIds: string[], recipients = userIds) => request(app).post(`${root}/grant-bulk`).set('Authorization', admin).send({rewardIds, userIds: recipients, reason: 'Sự kiện'});

it('grants every pair, audits and creates unseen celebrations and notifications; retry skips all pairs', async () => {
  const rewards = await Promise.all([definition(), definition()]);
  const ids = rewards.map(row => String(row._id));
  const response = await grant(ids).expect(200);
  expect(response.body.data).toEqual({granted: 4, skipped: [], failed: []});
  expect(await RewardGrant.countDocuments({seenAt: null, grantedBy: adminId, reason: 'Sự kiện'})).toBe(4);
  expect(await UserNotification.countDocuments({kind: 'REWARD'})).toBe(4);
  expect(await AuditLog.countDocuments({action: AuditAction.REWARD_GRANT, userId: adminId})).toBe(4);
  const retry = await grant(ids).expect(200);
  expect(retry.body.data.granted).toBe(0); expect(retry.body.data.skipped).toHaveLength(4);
  expect(retry.body.data.failed).toEqual([]); expect(await RewardGrant.countDocuments()).toBe(4);
});
it('skips an owned repeatable reward, grants remaining pairs, and deduplicates input', async () => {
  const reward = await definition({oncePerUser: false}), rewardId = String(reward._id);
  await RewardGrant.create({userId: userIds[0], definitionId: reward._id, period: 'old-period', name: reward.name, kind: 'BADGE', streakDays: 1});
  const response = await grant([rewardId, rewardId], [...userIds, userIds[0]]).expect(200);
  expect(response.body.data.granted).toBe(1);
  expect(response.body.data.skipped).toEqual([{userId: userIds[0], rewardId, reason: 'Học viên đã có phần thưởng này.'}]);
  expect(response.body.data.failed).toEqual([]);
});
it('reports pair failures without losing successful grants and retains the single endpoint', async () => {
  const reward = await definition(), unavailable = await definition({active: false});
  const response = await grant([String(reward._id), String(unavailable._id)]).expect(200);
  expect(response.body.data.granted).toBe(2); expect(response.body.data.failed).toHaveLength(2);
  expect(response.body.data.failed[0].error).toBe('Đã cấp, đã hết hoặc ngoài thời hạn.');
  const self = await grant([String(reward._id)], [adminId]).expect(200);
  expect(self.body.data.failed[0].error).toBe('Không thể tự cấp phần thưởng.');
  const single = await definition();
  await request(app).post(`${root}/${single._id}/grant`).set('Authorization', admin).send({userId: userIds[0], reason: 'Thưởng thêm'}).expect(201);
});
it('serializes simultaneous requests for the same pair', async () => {
  const reward = await definition({oncePerUser: false}), ids = [String(reward._id)];
  const responses = await Promise.all([grant(ids, [userIds[0]]), grant(ids, [userIds[0]])]);
  expect(responses.map(row => row.status)).toEqual([200, 200]);
  expect(responses.reduce((total, row) => total + row.body.data.granted, 0)).toBe(1);
  expect(responses.reduce((total, row) => total + row.body.data.skipped.length, 0)).toBe(1);
});
it('validates limits, IDs, reason and permissions before creating grants', async () => {
  const reward = await definition(), body = {rewardIds: [String(reward._id)], userIds, reason: 'Sự kiện'};
  await request(app).post(`${root}/grant-bulk`).send(body).expect(401);
  for (const token of [reader, learner]) await request(app).post(`${root}/grant-bulk`).set('Authorization', token).send(body).expect(403);
  for (const invalid of [{...body, reason: '  a '}, {...body, rewardIds: []}, {...body, userIds: []}, {...body, userIds: ['invalid']},
    {...body, rewardIds: Array.from({length: 21}, () => String(new Types.ObjectId()))},
    {...body, userIds: Array.from({length: 51}, () => String(new Types.ObjectId()))}, {...body, extra: true}]) {
    await request(app).post(`${root}/grant-bulk`).set('Authorization', admin).send(invalid).expect(400);
  }
  expect(await RewardGrant.countDocuments()).toBe(0);
});
