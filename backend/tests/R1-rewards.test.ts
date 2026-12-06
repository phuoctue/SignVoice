import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import express from 'express';
import {once} from 'node:events';
import {resolve} from 'node:path';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {createNextPublicProxy} from '../src/next-public-proxy';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {AuditLog, AuditAction} from '../src/models/AuditLog.model';
import {RewardDefinition, RewardGrant, RewardVoucher, avatarKeys} from '../src/models/Reward.model';
import {grantReward, seedRewards} from '../src/services/rewards.service';
let app: Awaited<ReturnType<typeof createApp>>, admin: string, reader: string, learner: string, userId: Types.ObjectId;
const root = '/api/v1/admin/rewards';
const kinds = ['BADGE', 'TITLE', 'AVATAR_FRAME', 'AVATAR_PICTURE'] as const;
const values = (kind: typeof kinds[number]) => ({name: 'R1 reward', kind, criteria: {type: 'STREAK_DAYS', threshold: 365},
  ...(kind === 'AVATAR_FRAME' ? {frameStyle: 'gold'} : {}), ...(kind === 'AVATAR_PICTURE' ? {avatarKey: 'avatar-01'} : {})});
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const role = await Role.create({name: 'R1 reader', key: 'R1_READER', permissions: ['staff:access', 'rewards:read']});
  for (const name of ['admin', 'reader', 'learner']) {
    const data = (await request(app).post('/api/v1/auth/register').send({email: `r1-${name}@example.test`, password: 'Learning2026!', displayName: name}).expect(201)).body.data;
    const bearer = `Bearer ${data.tokens.accessToken}`;
    if (name === 'admin') {admin = bearer; await User.updateOne({_id: data.user.id}, {$set: {role: 'ADMIN'}});}
    else if (name === 'reader') {reader = bearer; await User.updateOne({_id: data.user.id}, {$set: {customRoleId: role._id}});}
    else {learner = bearer; userId = new Types.ObjectId(data.user.id);}
  }
  await Promise.all([RewardDefinition.init(), RewardGrant.init(), RewardVoucher.init()]);
});
beforeEach(async () => {
  for (const model of [RewardDefinition, RewardGrant, RewardVoucher, AuditLog]) await model.deleteMany({});
});
afterAll(disconnectDatabase);
it.each(kinds)('creates, filters, updates, disables/enables and deletes unused %s with audit', async kind => {
  const item = (await request(app).post(root).set('Authorization', admin).send(values(kind)).expect(201)).body.data;
  const url = `${root}/${item._id}`;
  const list = await request(app).get(`${root}?kind=${kind}`).set('Authorization', reader).expect(200);
  expect(list.body.data.items.map((r: {_id: string}) => r._id)).toContain(item._id);
  await request(app).patch(url).set('Authorization', admin).send({...values(kind), name: 'Updated'}).expect(200);
  await request(app).patch(url).set('Authorization', admin).send({active: false}).expect(200);
  expect((await RewardDefinition.findById(item._id))?.active).toBe(false);
  await request(app).patch(url).set('Authorization', admin).send({active: true}).expect(200);
  const deleted = await request(app).delete(url).set('Authorization', admin).expect(200);
  expect(deleted.body.data).toEqual({id: item._id, deleted: true, archived: false});
  expect(await RewardDefinition.exists({_id: item._id})).toBeNull();
  for (const operation of ['CREATE', 'UPDATE', 'DISABLE', 'ENABLE', 'DELETE'])
    expect(await AuditLog.exists({action: AuditAction.REWARD_UPDATE, resourceId: item._id, 'details.operation': operation})).toBeTruthy();
  await request(app).delete(url).set('Authorization', admin).expect(404);
});
it.each(kinds)('archives granted %s, retaining snapshots and equipment', async kind => {
  const item = await RewardDefinition.create(values(kind));
  const grant = (await grantReward(userId, item._id, {days: 365, startDate: '2026-01-01'}))!;
  await request(app).delete(`${root}/${item._id}`).set('Authorization', admin).expect(200);
  expect((await RewardDefinition.findById(item._id))?.get('archivedAt')).toBeInstanceOf(Date);
  const summary = (await request(app).get('/api/v1/rewards').set('Authorization', learner).expect(200)).body.data;
  expect(summary.catalog).toHaveLength(0); expect(summary.grants[0].name).toBe('R1 reward');
  expect((await request(app).get(root).set('Authorization', admin).expect(200)).body.data.items).toHaveLength(0);
  await request(app).patch(`${root}/${item._id}`).set('Authorization', admin).send({active: true}).expect(404);
  expect(await grantReward(userId, item._id, {days: 366, startDate: '2026-01-01'})).toBeNull();
  if (kind !== 'BADGE') {
    await request(app).post(`/api/v1/rewards/${grant._id}/equip`).set('Authorization', learner).send({equipped: true}).expect(200);
    expect((await request(app).get('/api/v1/rewards/equipment').set('Authorization', learner).expect(200)).body.data.items[0]._id).toBe(String(grant._id));
  }
  expect(await AuditLog.exists({resourceId: item._id, 'details.operation': 'ARCHIVE'})).toBeTruthy();
});
it('keeps deleted defaults archived at next startup', async () => {
  await seedRewards(); const item = (await RewardDefinition.findOne({seedKey: 'BADGE:7'}))!;
  await request(app).delete(`${root}/${item._id}`).set('Authorization', admin).expect(200);
  await seedRewards(); expect((await RewardDefinition.findOne({seedKey: 'BADGE:7'}))?.get('archivedAt')).toBeInstanceOf(Date);
});
it('archives revoked grants even with an inconsistent legacy counter', async () => {
  const item = await RewardDefinition.create(values('BADGE'));
  await RewardGrant.create({userId, definitionId: item._id, period: 'once', name: 'Old', kind: 'BADGE', status: 'REVOKED', streakDays: 365});
  const response = await request(app).delete(`${root}/${item._id}`).set('Authorization', admin).expect(200);
  expect(response.body.data.archived).toBe(true); expect(await RewardGrant.countDocuments()).toBe(1);
});
it('guards permissions and rejects malformed IDs, fields and type-specific input', async () => {
  const item = await RewardDefinition.create(values('BADGE')), url = `${root}/${item._id}`;
  await request(app).delete(url).expect(401);
  for (const token of [reader, learner]) {
    await request(app).post(root).set('Authorization', token).send(values('BADGE')).expect(403);
    await request(app).patch(url).set('Authorization', token).send({active: false}).expect(403);
    await request(app).delete(url).set('Authorization', token).expect(403);
  }
  for (const body of [{...values('AVATAR_FRAME'), frameStyle: 'invalid'}, {...values('AVATAR_PICTURE'), avatarKey: '../secret'}, {...values('BADGE'), criteria: {type: 'STREAK_DAYS', threshold: 0}}])
    await request(app).post(root).set('Authorization', admin).send(body).expect(400);
  await request(app).patch(url).set('Authorization', admin).send({active: false, grantedCount: 0}).expect(400);
  await request(app).delete(`${root}/bad`).set('Authorization', admin).expect(400);
  await request(app).delete(url).set('Authorization', admin).send({force: true}).expect(400);
  await request(app).get(`${root}?kind=invalid`).set('Authorization', admin).expect(400);
  expect(await RewardDefinition.exists({_id: item._id})).toBeTruthy();
});
it('serves every seeded avatar from disk through the same ingress allow-list as Render', async () => {
  await seedRewards();
  const keys = await RewardDefinition.distinct('avatarKey', {kind: 'AVATAR_PICTURE'});
  expect(new Set(keys)).toEqual(new Set(avatarKeys));
  const site = express(); site.use('/avatars', express.static(resolve('../apps/website/public/avatars')));
  const upstream: Server = site.listen(0, '127.0.0.1'); await once(upstream, 'listening');
  const ingress = express(); ingress.use(createNextPublicProxy(new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`), []));
  try {
    for (const key of keys) {
      const image = await request(ingress).get(`/avatars/${key}.svg`).expect(200).expect('Content-Type', /image\/svg\+xml/);
      expect((image.body as Buffer).toString()).toContain('<svg');
      await request(ingress).head(`/avatars/${key}.svg`).expect(200);
    }
    for (const path of ['/avatars/avatar-25.svg', '/avatars/secret.svg', '/avatars/avatar-01.js', '/avatars/nested/avatar-01.svg'])
      await request(ingress).get(path).expect(404);
    await request(ingress).post('/avatars/avatar-01.svg').expect(405);
  } finally {await new Promise<void>(resolve => upstream.close(() => resolve()));}
});

it('rolls back definition and voucher removal if the audit write fails', async () => {
  const item = await RewardDefinition.create(values('BADGE'));
  await RewardVoucher.create({definitionId: item._id, codeHash: 'hash', code: 'PRIVATE'});
  const spy = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable'));
  try {await request(app).delete(`${root}/${item._id}`).set('Authorization', admin).expect(500);}
  finally {spy.mockRestore();}
  expect(await RewardDefinition.exists({_id: item._id})).toBeTruthy();
  expect(await RewardVoucher.countDocuments({definitionId: item._id})).toBe(1);
});
it('serializes deletion against a concurrent grant without orphaning snapshots', async () => {
  const item = await RewardDefinition.create(values('AVATAR_PICTURE'));
  const [deleted, granted] = await Promise.all([
    request(app).delete(`${root}/${item._id}`).set('Authorization', admin),
    grantReward(userId, item._id, {days: 365, startDate: '2026-01-01'}),
  ]);
  expect(deleted.status).toBe(200);
  const definition = await RewardDefinition.findById(item._id);
  if (granted) {
    expect(definition?.get('archivedAt')).toBeInstanceOf(Date);
    expect(await RewardGrant.countDocuments({definitionId: item._id})).toBe(1);
  } else {expect(definition).toBeNull(); expect(await RewardGrant.countDocuments({definitionId: item._id})).toBe(0);}
});
