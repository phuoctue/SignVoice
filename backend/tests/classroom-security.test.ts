import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {Classroom, ClassMembership, ClassInvitation} from '../src/models/Class.model';
import {classConsentVersion} from '../src/services/class-policy';
import {sweepClassrooms} from '../src/services/class-lifecycle.service';
import {clearOwnedData} from '../src/services/user-data.service';
import {WordProgress} from '../src/models/Learning.model';

let app: Awaited<ReturnType<typeof createApp>>;
type Actor = {id: string; token: string};
const headers = (actor: Actor) => ({Authorization: `Bearer ${actor.token}`});
async function actor(teacher = false): Promise<Actor> {
  const data = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: data.user.id}, {$set: {isGuest: false}});
  if (teacher) await TeacherApplication.create({userId: data.user.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  return {id: data.user.id, token: data.tokens.accessToken};
}
async function fixture(mode = 'OPEN') {
  const owner = await actor(true);
  const data = (await request(app).post('/api/v1/classes').set(headers(owner)).send({name: 'Class', joinMode: mode}).expect(201)).body.data;
  return {owner, id: data.class.id as string, code: data.joinCode as string};
}
const join = (code: string) => ({code, classAlias: 'Alias', consentVersion: classConsentVersion, eligibilityConfirmed: true});
beforeAll(async () => {
  process.env.CLASS_JOIN_CODE_PEPPER = 'isolated-security-pepper-at-least-32-chars';
  await connectDatabase(); app = await createApp();
});
afterAll(disconnectDatabase);
it('serializes the last ACTIVE seat across different joining accounts', async () => {
  const {owner, id, code} = await fixture();
  const first = await actor(), second = await actor();
  await Classroom.updateOne({_id: id}, {$set: {memberCount: 59}});
  const results = await Promise.all([first, second].map(user => request(app).post('/api/v1/classes/join').set(headers(user)).send(join(code))));
  expect(results.map(row => row.status).sort()).toEqual([201, 409]);
  expect((await Classroom.findById(id))!.memberCount).toBe(60);
  const roster = (await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data;
  expect(roster.items).toHaveLength(1);
});
it('serializes approvals into the last seat and preserves the losing pending request', async () => {
  const {owner, id, code} = await fixture('APPROVE');
  for (let i = 0; i < 2; i++) await request(app).post('/api/v1/classes/join').set(headers(await actor())).send(join(code)).expect(201);
  const members = await ClassMembership.find({classId: id, role: 'STUDENT'});
  await Classroom.updateOne({_id: id}, {$set: {memberCount: 59}});
  const results = await Promise.all(members.map(member => request(app).post(`/api/v1/classes/${id}/members/${member.id}/approve`).set(headers(owner)).send({})));
  expect(results.map(row => row.status).sort()).toEqual([200, 409]);
  const row = await Classroom.findById(id);
  expect([row!.memberCount, row!.pendingCount]).toEqual([60, 1]);
});
it('keeps the PENDING cap independent and does not renew pending expiry on retry', async () => {
  const {owner, id, code} = await fixture('APPROVE'), student = await actor(), next = await actor();
  await Classroom.updateOne({_id: id}, {$set: {pendingCount: 29, memberCount: 60}});
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const before = await ClassMembership.findOne({classId: id, userId: student.id});
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(200);
  expect(+(await ClassMembership.findById(before!._id))!.pendingExpiresAt!).toBe(+before!.pendingExpiresAt!);
  const full = await request(app).post('/api/v1/classes/join').set(headers(next)).send(join(code)).expect(409);
  expect(full.body.error.code).toBe('CLASS_PENDING_LIMIT');
  await ClassMembership.updateOne({_id: before!._id}, {$set: {pendingExpiresAt: new Date(0)}});
  await request(app).post(`/api/v1/classes/${id}/members/${before!.id}/approve`).set(headers(owner)).send({}).expect(409);
  await sweepClassrooms(); await sweepClassrooms();
  expect((await Classroom.findById(id))!.pendingCount).toBe(29);
  expect(await ClassMembership.exists({_id: before!._id})).toBeNull();
});
it('hides expired consent, inactive students and all rows after archive', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  await ClassMembership.updateOne({classId: id, userId: student.id}, {$set: {consentVersion: 'old'}});
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  await request(app).post(`/api/v1/classes/${id}/consent`).set(headers(student)).send({consentVersion: classConsentVersion, eligibilityConfirmed: true}).expect(200);
  await User.updateOne({_id: student.id}, {$set: {deletionPendingAt: new Date()}});
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  await request(app).post(`/api/v1/classes/${id}/archive`).set(headers(owner)).send({}).expect(200);
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  const deadline = (await Classroom.findById(id))!.retentionUntil;
  await request(app).post(`/api/v1/classes/${id}/archive`).set(headers(owner)).send({}).expect(200);
  expect(+(await Classroom.findById(id))!.retentionUntil!).toBe(+deadline!);
});
it('limits only invalid-code guesses and fails closed when pepper or unique indexes are missing', async () => {
  const {code} = await fixture(), student = await actor();
  for (let i = 0; i < 5; i++) await request(app).post('/api/v1/classes/join').set(headers(student)).send({...join(code), consentVersion: 'old'}).expect(409);
  for (let i = 0; i < 5; i++) await request(app).post('/api/v1/classes/join/preview').set(headers(student)).send({code: 'ZZZZ-ZZZZ'}).expect(404);
  await request(app).post('/api/v1/classes/join/preview').set(headers(student)).send({code}).expect(429).expect('Retry-After', /\d+/);
  const other = await actor(), pepper = process.env.CLASS_JOIN_CODE_PEPPER;
  delete process.env.CLASS_JOIN_CODE_PEPPER;
  try {await request(app).post('/api/v1/classes/join/preview').set(headers(other)).send({code}).expect(503);} finally {process.env.CLASS_JOIN_CODE_PEPPER = pepper;}
  await ClassMembership.collection.dropIndex('classId_1_userId_1');
  try {await request(app).get('/api/v1/me/classes').set(headers(other)).expect(503);} finally {await ClassMembership.createIndexes();}
});
it('exports only owned classroom data and keeps personal mastery on leave/removal/account detach', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const personal = await WordProgress.collection.insertOne({userId: new mongoose.Types.ObjectId(student.id), entryId: new mongoose.Types.ObjectId(), stage: 'REMEMBERED'});
  const exported = (await request(app).get('/api/v1/me/classes/export').set(headers(student)).expect(200)).body.data;
  expect(exported.classMemberships).toHaveLength(1); expect(exported.classesOwned).toHaveLength(0);
  expect(JSON.stringify(exported)).not.toMatch(/joinCodeHash|teacherNote|teacherDisplayName|ownerUserId/);
  const member = await ClassMembership.findOne({classId: id, userId: student.id});
  await request(app).delete(`/api/v1/classes/${id}/members/${member!.id}`).set(headers(owner)).send({}).expect(200);
  const marker = await ClassMembership.findById(member!._id).lean();
  expect(Object.keys(marker!).sort()).toEqual(['_id', 'classId', 'state', 'userId']);
  expect(await WordProgress.collection.findOne({_id: personal.insertedId})).toBeTruthy();
  await mongoose.connection.transaction(session => clearOwnedData(new mongoose.Types.ObjectId(owner.id), session, true));
  const archived = await Classroom.findById(id);
  expect(String(archived!.ownerUserId)).toBe('000000000000000000000000');
  expect(archived!.status).toBe('ARCHIVED');
  expect(await WordProgress.collection.findOne({_id: personal.insertedId})).toBeTruthy();
});
it('keeps invitation receipts identical at capacity without exposing account existence', async () => {
  const {owner, id} = await fixture(), student = await actor();
  await User.updateOne({_id: student.id}, {$set: {email: 'invite-capacity@example.test'}});
  await ClassInvitation.insertMany(Array.from({length: 30}, () => ({classId: id, userId: new mongoose.Types.ObjectId(), invitedBy: owner.id, expiresAt: new Date(Date.now() + 86400000)})));
  const valid = await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: 'invite-capacity@example.test'}).expect(202);
  const missing = await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: 'not-registered@example.test'}).expect(202);
  expect(valid.body).toEqual(missing.body);
  expect(await ClassInvitation.countDocuments({classId: id})).toBe(30);
});
it('paginates My classes without losing memberships beyond the first page', async () => {
  const {owner, id} = await fixture(), student = await actor();
  const next = await Classroom.create({ownerUserId: owner.id, name: 'Second', consentVersion: classConsentVersion});
  for (const classId of [id, next.id]) await ClassMembership.create({classId, userId: student.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Alias', consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date(), joinedAt: new Date()});
  const first = (await request(app).get('/api/v1/me/classes?limit=1').set(headers(student)).expect(200)).body.data;
  expect(first.items).toHaveLength(1); expect(first.nextCursor).toMatch(/^[a-f\d]{24}$/);
  const second = (await request(app).get(`/api/v1/me/classes?limit=1&cursor=${first.nextCursor}`).set(headers(student)).expect(200)).body.data;
  expect(second.items).toHaveLength(1); expect(second.nextCursor).toBeNull();
  expect(first.items[0].classId).not.toBe(second.items[0].classId);
});
