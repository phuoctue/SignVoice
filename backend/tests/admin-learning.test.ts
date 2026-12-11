import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import express from 'express';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {requireManagement} from '../src/common/middlewares/auth.middleware';
import {errorHandler} from '../src/common/middlewares/errorHandler';
import {builtInPermissions} from '../src/services/authorization.service';
import {permissions} from '../src/models/Role.model';
import adminLearningRouter from '../src/routes/admin-learning.routes';
import {resetAdminLearningCache, streakFromDays} from '../src/services/admin-learning.service';

let actor = new Types.ObjectId();
const app = express();
app.use(express.json());
// Test double for requireAuth: permissions come from the x-perms header.
app.use('/admin/learning', (req, _res, next) => {
  req.user = {id: actor, role: req.header('x-role') ?? 'ADMIN', permissions: String(req.header('x-perms') ?? '').split(',').filter(Boolean)} as never;
  next();
}, requireManagement, adminLearningRouter);
app.use(errorHandler);
const asRead = (r: request.Test) => r.set('x-perms', 'learning:read');
const asWrite = (r: request.Test) => r.set('x-perms', 'learning:read,learning:write');
const asStaff = (r: request.Test) => asRead(r).set('x-role', 'STAFF');
const message = (res: request.Response) => JSON.stringify(res.body);

const day = (offset = 0) => new Date(Date.now() - offset * 86400000);
let topicA: Types.ObjectId, topicB: Types.ObjectId, alice: Types.ObjectId, bob: Types.ObjectId, guest: Types.ObjectId, gone: Types.ObjectId;
beforeAll(connectDatabase);
afterAll(disconnectDatabase);
beforeEach(async () => {
  actor = new Types.ObjectId();
  resetAdminLearningCache();
  await Promise.all([User.deleteMany({}), Category.deleteMany({}), DictionaryEntry.deleteMany({}), TopicEnrollment.deleteMany({}),
    WordProgress.deleteMany({}), LearningEvent.deleteMany({}), AuditLog.deleteMany({})]);
  [topicA, topicB, alice, bob, guest, gone] = Array.from({length: 6}, () => new Types.ObjectId());
  await Category.collection.insertMany([
    {_id: topicA, name: 'Gia đình', slug: 'gia-dinh', description: 'Người thân', status: 'ACTIVE', sortOrder: 1, wordCount: 2, createdAt: new Date(), updatedAt: new Date()},
    {_id: topicB, name: 'Màu sắc', slug: 'mau-sac', status: 'ARCHIVED', sortOrder: 2, wordCount: 1, createdAt: new Date(), updatedAt: new Date()},
  ]);
  const entry = (categoryId: Types.ObjectId, word: string) => ({_id: new Types.ObjectId(), word, categoryId, status: 'PUBLISHED'});
  const [e1, e2, e3] = [entry(topicA, 'bố'), entry(topicA, 'mẹ'), entry(topicB, 'đỏ')];
  await DictionaryEntry.collection.insertMany([e1, e2, e3]);
  await User.collection.insertMany([
    {_id: alice, email: 'alice@example.test', displayName: 'Alice', role: 'USER', status: 'ACTIVE', isGuest: false, passwordHash: 'SECRET-HASH', lastLoginAt: day(0)},
    {_id: bob, email: 'bob.x@example.test', displayName: 'Bob', role: 'USER', status: 'ACTIVE', isGuest: false, lastLoginAt: day(5)},
    {_id: guest, displayName: 'Guest', role: 'USER', status: 'ACTIVE', isGuest: true},
    {_id: gone, email: 'gone@example.test', displayName: 'Gone', role: 'USER', status: 'DELETED', isGuest: false},
  ]);
  await TopicEnrollment.collection.insertMany([alice, bob, guest, gone].map(userId => ({userId, topicId: topicA})).concat([{userId: alice, topicId: topicB}]));
  const progress = (userId: Types.ObjectId, entryId: Types.ObjectId, topicId: Types.ObjectId, stage: string, camera: object = {}) =>
    ({userId, entryId, topicId, stage, camera});
  await WordProgress.collection.insertMany([
    progress(alice, e1._id, topicA, 'REMEMBERED', {attempts: 2, passedAt: day(1)}), progress(alice, e2._id, topicA, 'REMEMBERED', {attempts: 1}),
    progress(alice, e3._id, topicB, 'REMEMBERED'), progress(bob, e1._id, topicA, 'LEARNING'),
    progress(guest, e1._id, topicA, 'REMEMBERED', {attempts: 5, passedAt: day(1)}), progress(gone, e1._id, topicA, 'REMEMBERED'),
  ]);
  const event = (userId: Types.ObjectId, createdAt: Date) =>
    ({userId, topicId: topicA, topicName: 'Gia đình', kind: 'SELF_RATED', entryId: e1._id, createdAt});
  await LearningEvent.collection.insertMany([event(alice, day(0)), event(alice, day(1)), event(alice, day(2)), event(bob, day(20)), event(guest, day(0))]);
});

it('gives STAFF read-only learning access and ADMIN every learning permission', () => {
  expect(builtInPermissions.STAFF).toContain('learning:read');
  expect(builtInPermissions.STAFF).not.toContain('learning:write');
  expect(builtInPermissions.ADMIN).toEqual(expect.arrayContaining(['learning:read', 'learning:write']));
  expect(permissions).toEqual(expect.arrayContaining(['learning:read', 'learning:write']));
});

it('enforces learning:read for GET and learning:write for PATCH', async () => {
  expect((await request(app).get('/admin/learning/overview').set('x-perms', 'dictionary:read')).status).toBe(403);
  expect((await request(app).get('/admin/learning/topics').set('x-perms', 'users:read')).status).toBe(403);
  expect((await request(app).get('/admin/learning/learners')).status).toBe(403);
  const denied = await asRead(request(app).patch(`/admin/learning/topics/${topicA}`).send({title: 'Gia đình mới'}));
  expect(denied.status).toBe(403);
  expect(message(denied)).toMatch(/quyền/);
  expect((await Category.findById(topicA))!.name).toBe('Gia đình');
});

it('counts only real learners in the overview', async () => {
  const res = await asRead(request(app).get('/admin/learning/overview'));
  expect(res.status).toBe(200);
  const data = res.body.data;
  expect(data).toMatchObject({learners: 2, activeLast7Days: 1, wordsRemembered: 3, cameraAttempted: 2, cameraPassed: 1, cameraPassRate: 0.5});
  expect(data.topTopics).toEqual([{topicId: String(topicA), title: 'Gia đình', learners: 2, completionRate: 0.5}]);
});

it('lists topics with computed stats, status filter, escaped search and a 50-row cap', async () => {
  const all = (await asRead(request(app).get('/admin/learning/topics'))).body.data;
  expect(all.total).toBe(2);
  expect(all.items[0]).toMatchObject({id: String(topicA), title: 'Gia đình', description: 'Người thân', wordCount: 2, learners: 2,
    completionRate: 0.5, status: 'PUBLISHED', order: 1});
  expect(all.items[1]).toMatchObject({title: 'Màu sắc', status: 'HIDDEN', learners: 1, completionRate: 1});
  const hidden = (await asRead(request(app).get('/admin/learning/topics?status=HIDDEN'))).body.data;
  expect(hidden.items.map((item: {title: string}) => item.title)).toEqual(['Màu sắc']);
  expect((await asRead(request(app).get('/admin/learning/topics?search=.*'))).body.data.total).toBe(0);
  expect((await asRead(request(app).get('/admin/learning/topics?search=gia'))).body.data.total).toBe(1);
  const tooMany = await asRead(request(app).get('/admin/learning/topics?limit=51'));
  expect(tooMany.status).toBe(400);
  expect(message(tooMany)).toMatch(/tối đa 50/);
  expect((await asRead(request(app).get('/admin/learning/topics?status=NOPE'))).status).toBe(400);
});

it('patches a topic, maps HIDDEN to ARCHIVED and writes an audit entry', async () => {
  const res = await asWrite(request(app).patch(`/admin/learning/topics/${topicA}`).send({title: ' Gia đình & bạn bè ', status: 'HIDDEN', order: 9}));
  expect(res.status).toBe(200);
  expect(res.body.data).toMatchObject({id: String(topicA), title: 'Gia đình & bạn bè', status: 'HIDDEN', order: 9, wordCount: 2});
  expect(await Category.findById(topicA).lean()).toMatchObject({name: 'Gia đình & bạn bè', status: 'ARCHIVED', sortOrder: 9});
  const [audit] = await AuditLog.find({action: 'LEARNING_TOPIC_UPDATE'}).lean();
  expect(String(audit.userId)).toBe(String(actor));
  expect(audit.details).toMatchObject({changes: {status: {from: 'ACTIVE', to: 'ARCHIVED'}, sortOrder: {from: 1, to: 9}}});
});

it('rejects empty, unknown or invalid PATCH bodies and unknown ids in Vietnamese', async () => {
  for (const body of [{}, {slug: 'x'}, {title: 'a'}, {status: 'DELETED'}, {order: -1}, {order: 1.5}, {title: 'x'.repeat(51)}]) {
    expect((await asWrite(request(app).patch(`/admin/learning/topics/${topicA}`).send(body))).status).toBe(400);
  }
  expect((await asWrite(request(app).patch('/admin/learning/topics/not-an-id').send({title: 'Hợp lệ'}))).status).toBe(400);
  const missing = await asWrite(request(app).patch(`/admin/learning/topics/${new Types.ObjectId()}`).send({title: 'Hợp lệ'}));
  expect(missing.status).toBe(404);
  expect(message(missing)).toMatch(/không tồn tại/);
  expect(await AuditLog.countDocuments({action: 'LEARNING_TOPIC_UPDATE'})).toBe(0);
});

it('lists learners without guests, deleted accounts or secrets and searches name/email literally', async () => {
  const res = await asRead(request(app).get('/admin/learning/learners'));
  expect(res.status).toBe(200);
  const {items, total} = res.body.data;
  expect(total).toBe(2);
  expect(items.map((item: {displayName: string}) => item.displayName)).toEqual(['Alice', 'Bob']);
  expect(items[0]).toMatchObject({userId: String(alice), email: 'alice@example.test', wordsRemembered: 3, streak: 3, topicsCompleted: 1});
  expect(items[0].lastActiveAt).toBeTruthy();
  expect(items[1]).toMatchObject({wordsRemembered: 0, streak: 0, topicsCompleted: 0});
  expect(JSON.stringify(res.body)).not.toMatch(/SECRET-HASH|passwordHash|token/i);
  expect((await asRead(request(app).get('/admin/learning/learners?search=bob.x'))).body.data.total).toBe(1);
  expect((await asRead(request(app).get('/admin/learning/learners?search=b.b'))).body.data.total).toBe(0);
  expect((await asRead(request(app).get('/admin/learning/learners?search=ALICE'))).body.data.items).toHaveLength(1);
  expect((await asRead(request(app).get('/admin/learning/learners?limit=1&page=2'))).body.data.items[0].displayName).toBe('Bob');
  expect((await asRead(request(app).get('/admin/learning/learners?limit=100'))).status).toBe(400);
});

it('returns per-topic progress for one learner and 404 for guests and deleted users', async () => {
  const res = await asRead(request(app).get(`/admin/learning/learners/${alice}`));
  expect(res.status).toBe(200);
  expect(res.body.data.learner).toMatchObject({userId: String(alice), wordsRemembered: 3, streak: 3, topicsCompleted: 1});
  expect(res.body.data.topics).toEqual([
    expect.objectContaining({topicId: String(topicA), title: 'Gia đình', status: 'PUBLISHED', wordCount: 2, remembered: 2, cameraPassed: 1, progress: 1, completed: true}),
    expect.objectContaining({topicId: String(topicB), status: 'HIDDEN', wordCount: 1, remembered: 1, completed: true}),
  ]);
  for (const id of [guest, gone, new Types.ObjectId()]) expect((await asRead(request(app).get(`/admin/learning/learners/${id}`))).status).toBe(404);
  expect((await asRead(request(app).get('/admin/learning/learners/xyz'))).status).toBe(400);
});

it('masks every staff list/detail email, including search and pagination, without changing ADMIN access', async () => {
  for (const path of ['/learners', '/learners?search=alice', '/learners?limit=1&page=2', `/learners/${alice}`]) {
    const res = await asStaff(request(app).get(`/admin/learning${path}`));
    expect(res.status).toBe(200);
    expect(message(res)).not.toMatch(/alice@example.test|bob.x@example.test/);
    const rows = res.body.data.items ?? [res.body.data.learner];
    expect(rows.every((row: {emailMasked: boolean}) => row.emailMasked)).toBe(true);
  }
  const detail = await asStaff(request(app).get(`/admin/learning/learners/${alice}`));
  expect(detail.body.data.learner.email).toBe('a***@example.test');
  const admin = await asRead(request(app).get(`/admin/learning/learners/${alice}`));
  expect(admin.body.data.learner).toMatchObject({email: 'alice@example.test', emailMasked: false});
});

it('reveals one email only after an authorized POST and records actor/target without copying email into audit', async () => {
  const path = `/admin/learning/learners/${alice}/reveal-email`;
  expect((await request(app).post(path)).status).toBe(403);
  expect((await asStaff(request(app).get(path))).status).toBe(404);
  expect(await AuditLog.countDocuments({action: 'LEARNING_EMAIL_REVEAL'})).toBe(0);
  const res = await asStaff(request(app).post(path));
  expect(res.status).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body.data).toEqual({email: 'alice@example.test'});
  const logs = await AuditLog.find({action: 'LEARNING_EMAIL_REVEAL'}).lean();
  expect(logs).toHaveLength(1);
  expect(String(logs[0].userId)).toBe(String(actor));
  expect(String(logs[0].resourceId)).toBe(String(alice));
  expect(logs[0]).toMatchObject({actorRole: 'STAFF', resourceType: 'User', success: true});
  expect(JSON.stringify(logs)).not.toContain('alice@example.test');
  // Revealing never unmasks later list/detail requests.
  expect(message(await asStaff(request(app).get(`/admin/learning/learners/${alice}`)))).not.toContain('alice@example.test');
  for (const id of [guest, gone, new Types.ObjectId()]) {
    expect((await asStaff(request(app).post(`/admin/learning/learners/${id}/reveal-email`))).status).toBe(404);
  }
  expect((await asStaff(request(app).post('/admin/learning/learners/xyz/reveal-email'))).status).toBe(400);
});

it('never releases email when the audit write fails', async () => {
  const audit = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable'));
  try {
    const res = await asStaff(request(app).post(`/admin/learning/learners/${alice}/reveal-email`));
    expect(res.status).toBe(500);
    expect(message(res)).not.toContain('alice@example.test');
  } finally { audit.mockRestore(); }
});

it('does not match STAFF searches against email, while ADMIN retains email search', async () => {
  for (const search of ['alice@example', 'alice@example.test', 'bob.x', 'example.test']) {
    const path = `/admin/learning/learners?search=${encodeURIComponent(search)}`;
    const staff = await asStaff(request(app).get(path));
    expect(staff.status).toBe(200);
    expect(staff.body.data).toMatchObject({items: [], total: 0});
    expect((await asRead(request(app).get(path))).body.data.total).toBeGreaterThan(0);
  }
  expect((await asStaff(request(app).get('/admin/learning/learners?search=Alice'))).body.data.total).toBe(1);
  expect(await AuditLog.countDocuments({action: 'LEARNING_EMAIL_REVEAL'})).toBe(0);
});

it('limits email reveal to 20 per minute per viewer across learners without limiting GETs or another viewer', async () => {
  const firstActor = actor;
  for (let i = 0; i < 20; i++) {
    const target = i % 2 ? alice : bob;
    expect((await asStaff(request(app).post(`/admin/learning/learners/${target}/reveal-email`))).status).toBe(200);
  }
  const denied = await asStaff(request(app).post(`/admin/learning/learners/${alice}/reveal-email`));
  expect(denied.status).toBe(429);
  expect(denied.body.error.code).toBe('RATE_LIMITED');
  expect(denied.headers['retry-after']).toBeTruthy();
  expect(message(denied)).not.toContain('alice@example.test');
  expect(await AuditLog.countDocuments({userId: firstActor, action: 'LEARNING_EMAIL_REVEAL'})).toBe(20);
  expect((await asStaff(request(app).get(`/admin/learning/learners/${alice}`))).status).toBe(200);
  actor = new Types.ObjectId();
  expect((await asStaff(request(app).post(`/admin/learning/learners/${alice}/reveal-email`))).status).toBe(200);
});

it('computes streaks from consecutive local days, letting an unstudied today keep yesterday alive', () => {
  const now = new Date('2026-12-07T05:00:00Z');
  expect(streakFromDays(['2026-12-07', '2026-12-06', '2026-12-05', '2026-12-02'], now)).toBe(3);
  expect(streakFromDays(['2026-12-06', '2026-12-05'], now)).toBe(2);
  expect(streakFromDays(['2026-12-04'], now)).toBe(0);
});
