import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {UserNotification} from '../src/models/Notification.model';
import {CollectionTeachingGrant} from '../src/models/CollectionTeachingGrant.model';
import {ensureCollectionTeachingIndexes} from '../src/services/collection-teaching-indexes.service';
import {clearOwnedData} from '../src/services/user-data.service';
import {openPresentation} from '../src/services/presentation-live.service';
import {EventEmitter} from 'node:events';
import type {Response} from 'express';

let app: Awaited<ReturnType<typeof createApp>>;
let owner: string, teacher: string, outsider: string, ownerId: string, teacherId: string, id: string, grant: string;
const code = 'd'.repeat(32), base = '/api/v1/collection-teaching';
const auth = (token: string) => ({Authorization: `Bearer ${token}`});
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const actors = [];
  for (let i = 0; i < 3; i++) {
    const actor = (await legacyGuestResponse()).body.data;
    await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, displayName: i === 0 ? 'Chủ bộ' : 'Giáo viên'}});
    actors.push(actor);
  }
  [owner, teacher, outsider] = actors.map(row => row.tokens.accessToken);
  ownerId = actors[0].user.id; teacherId = actors[1].user.id;
  for (const userId of [ownerId, teacherId]) await TeacherApplication.create({userId, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  id = String((await SignCollection.create({userId: ownerId, name: 'Bộ cộng đồng', shareToken: code}))._id);
});
afterAll(disconnectDatabase);
it('requires teacher approval, an effective share capability and never permits self-request or spoofed status', async () => {
  await request(app).post(`${base}/shared/${code}/request`).send({}).expect(401);
  await request(app).post(`${base}/shared/${code}/request`).set(auth(outsider)).send({}).expect(403);
  await request(app).post(`${base}/shared/${code}/request`).set(auth(owner)).send({}).expect(403);
  await request(app).post(`${base}/shared/${'e'.repeat(32)}/request`).set(auth(teacher)).send({}).expect(404);
  await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({status: 'APPROVED'}).expect(400);
  await request(app).get(`${base}/${id}/lesson`).set(auth(teacher)).expect(404);
});
it('requests once, notifies the owner and restricts the request list and decisions to the owner', async () => {
  const row = (await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({message: 'Xin dùng cho buổi dạy.'}).expect(200)).body.data;
  grant = row.id; expect(row.status).toBe('PENDING');
  await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({}).expect(409);
  await request(app).get(`${base}/${id}/requests`).set(auth(teacher)).expect(404);
  await request(app).post(`${base}/requests/${grant}/approve`).set(auth(outsider)).send({version: 1}).expect(404);
  const list = (await request(app).get(`${base}/${id}/requests`).set(auth(owner)).expect(200)).body.data;
  expect(list.items[0].message).toBe('Xin dùng cho buổi dạy.');
  expect((await UserNotification.findOne({userId: ownerId, key: {$regex: '^COLLECTION_TEACHING:'}}))?.route).toBe(`/app/tu-dien/bo-suu-tap/${id}`);
});
it('rolls back approval on audit failure and serializes concurrent decisions', async () => {
  const spy = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable'));
  try {await request(app).post(`${base}/requests/${grant}/approve`).set(auth(owner)).send({version: 1}).expect(500);} finally {spy.mockRestore();}
  expect((await request(app).get(`${base}/shared/${code}`).set(auth(teacher))).body.data.grant.status).toBe('PENDING');
  const responses = await Promise.all([1, 2].map(() => request(app).post(`${base}/requests/${grant}/approve`).set(auth(owner)).send({version: 1})));
  expect(responses.map(row => row.status).sort()).toEqual([200, 409]);
});
it('exposes approved read-only lessons with attribution, then stops publish and hides the list on revoke', async () => {
  expect((await request(app).get(`${base}/granted`).set(auth(teacher))).body.data.items[0].collectionId).toBe(id);
  const lesson = (await request(app).get(`${base}/${id}/lesson`).set(auth(teacher)).expect(200)).body.data;
  expect(lesson.attribution).toBe('Chủ bộ'); expect(lesson.readOnly).toBe(true);
  await request(app).patch(`/api/v1/sign-collections/${id}`).set(auth(teacher)).send({name: 'stolen', description: ''}).expect(404);
  const live = (await request(app).post('/api/v1/presentations').set(auth(teacher)).send({collectionId: id.toUpperCase(), position: 1, hidden: false, quiz: false}).expect(201)).body.data;
  const frames: string[] = [];
  const stream = Object.assign(new EventEmitter(), {destroyed: false, writableEnded: false,
    status() {return this;}, set() {return this;}, flushHeaders() {}, write(frame: string) {frames.push(frame); return true;},
    end() {this.writableEnded = true; this.emit('close');}});
  await openPresentation(code, live.id, 'grant-test', stream as unknown as Response);
  await request(app).post(`${base}/requests/${grant}/revoke`).set(auth(owner)).send({version: 2}).expect(200);
  await vi.waitFor(() => expect(stream.writableEnded).toBe(true));
  expect(frames.join('')).toContain('event: ended');
  await request(app).post('/api/v1/presentations').set(auth(teacher)).send({collectionId: id, position: 1, hidden: false, quiz: false}).expect(404);
  await request(app).patch(`/api/v1/presentations/${live.id}`).set(auth(teacher)).send({position: 2, hidden: false}).expect(404);
  await request(app).get(`${base}/${id}/lesson`).set(auth(teacher)).expect(404);
  expect((await request(app).get(`${base}/granted`).set(auth(teacher))).body.data.items).toEqual([]);
  expect((await UserNotification.find({userId: teacherId, key: {$regex: '^COLLECTION_TEACHING:'}})).length).toBe(2);
});
it('revokes on unshare permanently, even if the owner re-enables sharing later', async () => {
  await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({}).expect(200);
  await request(app).post(`${base}/requests/${grant}/approve`).set(auth(owner)).send({version: 4}).expect(200);
  await request(app).post(`/api/v1/sign-collections/${id}/share`).set(auth(owner)).send({enabled: false}).expect(200);
  expect((await request(app).get(`${base}/granted`).set(auth(teacher))).body.data.items).toEqual([]);
  await SignCollection.updateOne({_id: id}, {$set: {shareToken: code}});
  await request(app).get(`${base}/${id}/lesson`).set(auth(teacher)).expect(404);
  expect(await mongoose.connection.db!.collection('collection_teaching_grants').countDocuments({collectionId: new mongoose.Types.ObjectId(id), status: 'REVOKED'})).toBe(1);
});
it('rejects requests, supports retry and fails closed on missing indexes and malformed messages', async () => {
  const row = (await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({}).expect(200)).body.data;
  await request(app).post(`${base}/requests/${grant}/reject`).set(auth(owner)).send({version: row.version}).expect(200);
  await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({message: 'a\nb'}).expect(400);
  await CollectionTeachingGrant.collection.dropIndex('collectionId_1_teacherId_1');
  try {await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({}).expect(503);}
  finally {await ensureCollectionTeachingIndexes({provision: true}); await ensureCollectionTeachingIndexes({provision: true});}
});
it('exports grants for both parties without the share capability and cascades on teacher account purge', async () => {
  for (const token of [owner, teacher]) {
    const response = await request(app).get('/api/v1/users/data/export').set(auth(token)).expect(200);
    const exported = JSON.parse(response.text).data.collectionTeachingGrants;
    expect(exported).toHaveLength(1); expect(exported[0].collectionId).toBe(id);
    expect(exported[0].shareToken).toBeUndefined();
  }
  const unrelated = await request(app).get('/api/v1/users/data/export').set(auth(outsider)).expect(200);
  expect(JSON.parse(unrelated.text).data.collectionTeachingGrants).toEqual([]);
  await mongoose.connection.transaction(session => clearOwnedData(new mongoose.Types.ObjectId(teacherId), session, true));
  expect(await CollectionTeachingGrant.countDocuments({teacherId})).toBe(0);
  expect(await AuditLog.countDocuments({resourceType: 'CollectionTeachingGrant', resourceId: grant})).toBe(0);
});
it('bounds malformed teaching requests with the same per-teacher limiter', async () => {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false}});
  await TeacherApplication.create({userId: actor.user.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  for (let index = 0; index < 10; index++) await request(app).post(`${base}/shared/${code}/request`).set(auth(actor.tokens.accessToken)).send({message: 'x'.repeat(501)}).expect(400);
  await request(app).post(`${base}/shared/${code}/request`).set(auth(actor.tokens.accessToken)).send({}).expect(429);
});
