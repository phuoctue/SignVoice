import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {clearOwnedData} from '../src/services/user-data.service';
import {teacherReapplyCooldownMs} from '../src/services/teacher-application.service';
import mongoose from 'mongoose';

let app: Awaited<ReturnType<typeof createApp>>;
let user: string, admin: string, staff: string, guest: string, other: string, userId: string;
const headers = (token: string) => ({Authorization: `Bearer ${token}`});
const base = '/api/v1/teachers';
const manage = '/api/v1/admin/teachers';
const form = {displayName: 'Nguyễn An', organisation: 'Trung tâm Hoa Mai', role: 'TEACHER', message: 'Tôi muốn dạy ngôn ngữ ký hiệu.'};
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const actors = [];
  for (let i = 0; i < 5; i++) {
    const actor = (await legacyGuestResponse()).body.data;
    actors.push(actor);
    if (i !== 3) await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, role: i === 1 ? 'ADMIN' : i === 2 ? 'STAFF' : 'USER'}});
  }
  [user, admin, staff, guest, other] = actors.map(actor => actor.tokens.accessToken);
  userId = actors[0].user.id;
});
afterAll(disconnectDatabase);
it('keeps private routes authenticated and restricts applications to permanent accounts', async () => {
  await request(app).get(base + '/me').expect(401);
  await request(app).post(base + '/apply').set(headers(guest)).send(form).expect(403);
  await request(app).get(manage).set(headers(user)).expect(403);
  await request(app).get(manage).set(headers(staff)).expect(200);
  await request(app).get(base + '/me').set(headers(user)).expect(200).expect('Cache-Control', 'no-store');
});
it('validates a submission and never accepts a client-supplied approval or permission', async () => {
  await request(app).post(base + '/apply').set(headers(other)).send({...form, status: 'APPROVED'}).expect(400);
  await request(app).post(base + '/apply').set(headers(other)).send({...form, organisation: ' '}).expect(400);
  const application = (await request(app).post(base + '/apply').set(headers(user)).send(form).expect(200)).body.data;
  expect(application.status).toBe('PENDING');
  expect((await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions).not.toContain('teacher:use');
  await request(app).post(base + '/apply').set(headers(user)).send(form).expect(409);
});
it('restricts review to reviewers, reflects approval in existing sessions, and revokes it immediately', async () => {
  const application = (await request(app).get(base + '/me').set(headers(user)).expect(200)).body.data;
  for (const token of [user, other]) await request(app).post(`${manage}/${application.id}/approve`).set(headers(token)).send({version: application.version}).expect(403);
  expect((await request(app).get(base + '/me').set(headers(other)).expect(200)).body.data).toBeNull();
  await request(app).post(`${manage}/${application.id}/approve`).set(headers(admin)).send({version: application.version}).expect(200);
  expect((await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions).toContain('teacher:use');
  await request(app).post(`${manage}/${application.id}/revoke`).set(headers(admin)).send({version: application.version, reason: 'Kiểm tra lại thông tin'}).expect(409);
  const approved = (await request(app).get(base + '/me').set(headers(user))).body.data;
  await request(app).post(`${manage}/${application.id}/revoke`).set(headers(admin)).send({version: approved.version, reason: ' '}).expect(400);
  await request(app).post(`${manage}/${application.id}/revoke`).set(headers(admin)).send({version: approved.version, reason: 'Kiểm tra lại thông tin'}).expect(200);
  expect((await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions).not.toContain('teacher:use');
  const logs = await AuditLog.find({resourceType: 'TeacherApplication', resourceId: application.id}).lean();
  expect(logs.map(log => log.action)).toEqual(expect.arrayContaining(['TEACHER_APPLY', 'TEACHER_APPROVE', 'TEACHER_REVOKE']));
});
it('supports rejection and resubmission while a role alone cannot bypass teacher approval', async () => {
  await TeacherApplication.updateOne({userId}, {$set: {reviewedAt: new Date(Date.now() - teacherReapplyCooldownMs)}});
  const application = (await request(app).post(base + '/apply').set(headers(user)).send({...form, role: 'INTERPRETER', isDeaf: false}).expect(200)).body.data;
  await request(app).post(`${manage}/${application.id}/reject`).set(headers(admin)).send({version: application.version, reason: 'Vui lòng bổ sung nơi công tác.'}).expect(200);
  const role = new Role({name: 'Teacher test', key: 'TEACHER_TEST'});
  await Role.collection.insertOne({...role.toObject(), permissions: ['teacher:use']});
  await User.updateOne({_id: userId}, {$set: {customRoleId: role._id}});
  expect((await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions).not.toContain('teacher:use');
  await TeacherApplication.updateOne({userId}, {$set: {reviewedAt: new Date(Date.now() - teacherReapplyCooldownMs)}});
  const resubmitted = (await request(app).post(base + '/apply').set(headers(user)).send(form).expect(200)).body.data;
  await request(app).post(`${manage}/${resubmitted.id}/approve`).set(headers(admin)).send({version: resubmitted.version}).expect(200);
  const permissions = (await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions;
  expect(permissions).toEqual(['teacher:use']);
  const list = (await request(app).get(manage + '?status=APPROVED&limit=1').set(headers(admin)).expect(200)).body.data;
  expect(list.items).toHaveLength(1);
  expect(list.items[0].id).toBe(resubmitted.id);
});
it('rolls back approval when its audit write fails and serializes concurrent reviewers', async () => {
  const row = (await request(app).post(base + '/apply').set(headers(other)).send(form).expect(200)).body.data;
  const spy = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable'));
  try {
    await request(app).post(`${manage}/${row.id}/approve`).set(headers(admin)).send({version: row.version}).expect(500);
  } finally {spy.mockRestore();}
  expect((await request(app).get(base + '/me').set(headers(other))).body.data.status).toBe('PENDING');
  const responses = await Promise.all(['approve', 'reject'].map(action => request(app).post(`${manage}/${row.id}/${action}`).set(headers(admin)).send({version: row.version, reason: 'Kiểm tra đồng thời'})));
  expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
  expect(await AuditLog.countDocuments({resourceType: 'TeacherApplication', resourceId: row.id, action: {$in: ['TEACHER_APPROVE', 'TEACHER_REJECT']}})).toBe(1);
});
it('retains approval on learning reset and removes application and its target audit logs on account purge', async () => {
  const id = new mongoose.Types.ObjectId(userId);
  await mongoose.connection.transaction(session => clearOwnedData(id, session, false));
  expect((await request(app).get('/api/v1/auth/me').set(headers(user))).body.data.permissions).toContain('teacher:use');
  const row = await TeacherApplication.findOne({userId: id});
  await mongoose.connection.transaction(session => clearOwnedData(id, session, true));
  expect(await TeacherApplication.exists({userId: id})).toBeNull();
  expect(await AuditLog.countDocuments({resourceType: 'TeacherApplication', resourceId: row!._id})).toBe(0);
});
it('requires the unique ownership index before accepting applications', async () => {
  await TeacherApplication.collection.dropIndex('userId_1');
  try {await request(app).post(base + '/apply').set(headers(user)).send(form).expect(503);}
  finally {await TeacherApplication.createIndexes();}
});
it('limits application attempts including malformed submissions', async () => {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false}});
  const token = actor.tokens.accessToken;
  for (let i = 0; i < 5; i++) await request(app).post(base + '/apply').set(headers(token)).send({}).expect(400);
  await request(app).post(base + '/apply').set(headers(token)).send({}).expect(429).expect('Cache-Control', 'no-store');
});
