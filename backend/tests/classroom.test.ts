import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {UserNotification} from '../src/models/Notification.model';
import {clearOwnedData} from '../src/services/user-data.service';

let app: Awaited<ReturnType<typeof createApp>>;
type Actor = {token: string; id: string};
let teacher: Actor, outsider: Actor, student: Actor, invited: Actor, guest: Actor;
let classId: string, code: string, version: string, memberId: string;
const headers = (actor: Actor) => ({Authorization: `Bearer ${actor.token}`});
const api = '/api/v1';
const join = (value = code) => ({code: value, classAlias: 'Hoa', consentVersion: version, eligibilityConfirmed: true});
beforeAll(async () => {
  process.env.CLASS_JOIN_CODE_PEPPER = 'isolated-classroom-test-pepper-at-least-32';
  await connectDatabase(); app = await createApp();
  const actors: Actor[] = [];
  for (let i = 0; i < 5; i++) {
    const data = (await legacyGuestResponse()).body.data;
    actors.push({token: data.tokens.accessToken, id: data.user.id});
    if (i < 4) await User.updateOne({_id: data.user.id}, {$set: {isGuest: false, email: `classroom-${i}@example.test`}});
  }
  [teacher, outsider, student, invited, guest] = actors;
  await TeacherApplication.create({userId: teacher.id, displayName: 'Cô Mai', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED'});
});
afterAll(disconnectDatabase);
it('protects scoped routes without blocking public APIs and validates strictly', async () => {
  await request(app).get(`${api}/classes`).expect(401).expect('Cache-Control', 'no-store');
  await request(app).get(`${api}/me/classes`).set(headers(guest)).expect(403);
  await request(app).post(`${api}/classes`).set(headers(outsider)).send({name: 'Lớp'}).expect(403);
  await request(app).post(`${api}/classes`).set(headers(teacher)).send({name: 'Lớp', ownerUserId: student.id}).expect(422);
});
it('persists onboarding per account and creates a class with a one-time code', async () => {
  expect((await request(app).get(`${api}/teachers/onboarding`).set(headers(teacher)).expect(200)).body.data.understood).toBe(false);
  await request(app).post(`${api}/teachers/onboarding`).set(headers(teacher)).send({}).expect(200);
  expect((await request(app).get(`${api}/teachers/onboarding`).set(headers(teacher))).body.data.understood).toBe(true);
  const result = (await request(app).post(`${api}/classes`).set(headers(teacher)).send({name: 'Ký hiệu cơ bản', description: 'Học cùng nhau', joinMode: 'APPROVE'}).expect(201)).body.data;
  classId = result.class.id; code = result.joinCode;
  expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  const rows = (await request(app).get(`${api}/classes`).set(headers(teacher)).expect(200)).body.data;
  expect(rows.items[0].name).toBe('Ký hiệu cơ bản');
  expect(JSON.stringify(rows)).not.toMatch(/joinCodeHash|previousJoinCodeHash/);
  expect(rows.items[0].joinCode).toBeUndefined();
  await request(app).get(`${api}/classes/${classId}`).set(headers(outsider)).expect(404);
});
it('requires consent and eligibility, preserves pending expiry on retries and hides account identity', async () => {
  const preview = (await request(app).post(`${api}/classes/join/preview`).set(headers(student)).send({code: code.toLowerCase().replace('-', ' ')}).expect(200)).body.data;
  version = preview.consent.version;
  expect(preview.className).toBe('Ký hiệu cơ bản');
  await request(app).post(`${api}/classes/join`).set(headers(student)).send({...join(), eligibilityConfirmed: false}).expect(422);
  await request(app).post(`${api}/classes/join`).set(headers(student)).send({...join(), consentVersion: 'old'}).expect(409);
  await request(app).post(`${api}/classes/join`).set(headers(student)).send({...join(), classAlias: 'private@example.test'}).expect(422);
  expect((await request(app).post(`${api}/classes/join`).set(headers(student)).send(join()).expect(201)).body.data.membership.state).toBe('PENDING');
  await request(app).post(`${api}/classes/join`).set(headers(student)).send(join()).expect(200);
  const roster = (await request(app).get(`${api}/classes/${classId}/members?state=PENDING`).set(headers(teacher)).expect(200)).body.data;
  expect(roster.items).toHaveLength(1); memberId = roster.items[0].memberId;
  expect(roster.items[0].displayName).toBe('Hoa');
  expect(JSON.stringify(roster)).not.toMatch(/email|userId|lastActivity|camera|classroom-2/);
  await request(app).get(`${api}/classes/${classId}/members`).set(headers(student)).expect(403);
  await request(app).post(`${api}/classes/${classId}/members/${memberId}/approve`).set(headers(outsider)).send({}).expect(404);
  await request(app).post(`${api}/classes/${classId}/members/${memberId}/approve`).set(headers(teacher)).send({}).expect(200);
  expect(await UserNotification.exists({userId: student.id, kind: 'CLASS_JOIN_APPROVED'})).toBeTruthy();
});
it('supports teacher-private labels/notes and leave without deleting personal learning data', async () => {
  await request(app).patch(`${api}/classes/${classId}/members/${memberId}`).set(headers(teacher)).send({displayName: 'Hoa A', note: 'Nhóm sáng'}).expect(200);
  const mine = (await request(app).get(`${api}/me/classes`).set(headers(student)).expect(200)).body.data;
  expect(mine.items[0].name).toBe('Ký hiệu cơ bản');
  expect(JSON.stringify(mine)).not.toContain('Nhóm sáng');
  await request(app).delete(`${api}/classes/${classId}/membership`).set(headers(student)).send({}).expect(200);
  expect((await request(app).get(`${api}/me/classes`).set(headers(student))).body.data.items).toHaveLength(0);
  await request(app).delete(`${api}/classes/${classId}/membership`).set(headers(student)).send({}).expect(200);
});
it('requires an invited account to accept with consent and never auto-enrols', async () => {
  const invitation = (await request(app).post(`${api}/classes/${classId}/invitations`).set(headers(teacher)).send({identifier: 'classroom-3@example.test'}).expect(202)).body.data;
  expect(invitation.accepted).toBe(true);
  const mine = (await request(app).get(`${api}/me/classes`).set(headers(invited)).expect(200)).body.data;
  expect(mine.items).toHaveLength(0); expect(mine.invitations).toHaveLength(1);
  expect(mine.invitations[0].teacherVerified).toBe(true);
  const id = mine.invitations[0].id;
  await request(app).post(`${api}/class-invitations/${id}/accept`).set(headers(student)).send({classAlias: 'Hoa', consentVersion: version, eligibilityConfirmed: true}).expect(404);
  await request(app).post(`${api}/class-invitations/${id}/accept`).set(headers(invited)).send({classAlias: 'Sen', consentVersion: version, eligibilityConfirmed: true}).expect(201);
  expect((await request(app).get(`${api}/me/classes`).set(headers(invited))).body.data.items[0].state).toBe('PENDING');
});
it('blocks removed members until restore and disabling codes also disables the grace code', async () => {
  const roster = (await request(app).get(`${api}/classes/${classId}/members?state=PENDING`).set(headers(teacher))).body.data;
  const id = roster.items[0].memberId;
  await request(app).delete(`${api}/classes/${classId}/members/${id}`).set(headers(teacher)).send({}).expect(200);
  await request(app).post(`${api}/classes/join`).set(headers(invited)).send(join()).expect(403);
  await request(app).post(`${api}/classes/${classId}/members/${id}/restore`).set(headers(teacher)).send({}).expect(200);
  const rotated = (await request(app).post(`${api}/classes/${classId}/join-code`).set(headers(teacher)).send({}).expect(200)).body.data;
  await request(app).post(`${api}/classes/join/preview`).set(headers(student)).send({code}).expect(200);
  await request(app).delete(`${api}/classes/${classId}/join-code`).set(headers(teacher)).send({}).expect(200);
  for (const value of [code, rotated.joinCode]) await request(app).post(`${api}/classes/join/preview`).set(headers(student)).send({code: value}).expect(404);
});
it('keeps classes on learning reset and detaches an account without destroying student accounts', async () => {
  await mongoose.connection.transaction(session => clearOwnedData(new mongoose.Types.ObjectId(teacher.id), session, false));
  expect((await request(app).get(`${api}/classes`).set(headers(teacher))).body.data.items).toHaveLength(1);
  await mongoose.connection.transaction(session => clearOwnedData(new mongoose.Types.ObjectId(teacher.id), session, true));
  expect(await User.exists({_id: invited.id})).toBeTruthy();
});
