import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {ClassMembership} from '../src/models/Class.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {classConsentVersion} from '../src/services/class-policy';

let app: Awaited<ReturnType<typeof createApp>>;
type Actor = {id: string; token: string};
let teacher: Actor, student: Actor, stranger: Actor;
let classId: string, sessionId: string, studentPath: string;
const auth = (actor: Actor) => ({Authorization: `Bearer ${actor.token}`});
const api = '/api/v1';
const code = 'f'.repeat(32);
beforeAll(async () => {
  process.env.CLASS_JOIN_CODE_PEPPER = 'isolated-tquiz-classroom-pepper-at-least-32';
  await connectDatabase(); app = await createApp();
  const actors: Actor[] = [];
  for (let i = 0; i < 3; i++) {
    const data = (await legacyGuestResponse()).body.data;
    await User.updateOne({_id: data.user.id}, {$set: {isGuest: false}});
    actors.push({id: data.user.id, token: data.tokens.accessToken});
  }
  [teacher, student, stranger] = actors;
  await TeacherApplication.create({userId: teacher.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const classroom = (await request(app).post(`${api}/classes`).set(auth(teacher)).send({name: 'Adult class'}).expect(201)).body.data.class;
  classId = classroom.id;
  await ClassMembership.create({classId, userId: student.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Learner',
    consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date()});
  const collection = await SignCollection.create({userId: teacher.id, name: 'Lesson', shareToken: code});
  sessionId = (await request(app).post(`${api}/presentations`).set(auth(teacher)).send({collectionId: String(collection._id), position: 1, hidden: true, quiz: true}).expect(201)).body.data.id;
  studentPath = `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&choices=4&session=${sessionId}`;
});
afterAll(disconnectDatabase);

it('publishes an owned live session to an existing class without exposing member data', async () => {
  const path = `${api}/classes/${classId}/presentation`;
  await request(app).get(path).expect(401);
  await request(app).post(path).set(auth(stranger)).send({sessionId, studentPath}).expect(404);
  await request(app).post(path).set(auth(student)).send({sessionId, studentPath}).expect(403);
  await request(app).post(path).set(auth(teacher)).send({sessionId, studentPath: '//evil.test/'}).expect(422);
  await request(app).post(path).set(auth(teacher)).send({sessionId, studentPath: studentPath + '&redirect=https://evil.test'}).expect(422);
  await request(app).post(`${api}/classes/${classId.toUpperCase()}/presentation`).set(auth(teacher)).send({sessionId, studentPath: studentPath + '&sign=123&order=seed'}).expect(200);
  expect((await request(app).get(path).set(auth(student)).expect(200)).body.data).toEqual({studentPath});
  expect((await request(app).get(`${api}/classes/${classId.toUpperCase()}/presentation`).set(auth(student)).expect(200)).body.data).toEqual({studentPath});
  const listed = (await request(app).get(`${api}/me/classes`).set(auth(student)).expect(200)).body.data;
  expect(listed.items.find((item: {classId: string}) => item.classId === classId).studentPath).toBe(studentPath);
  await ClassMembership.updateOne({classId, userId: teacher.id}, {$set: {state: 'PENDING'}});
  const unbound = (await request(app).get(`${api}/me/classes`).set(auth(student)).expect(200)).body.data;
  expect(unbound.items.every((item: {studentPath: string | null}) => item.studentPath === null)).toBe(true);
  await ClassMembership.updateOne({classId, userId: teacher.id}, {$set: {state: 'ACTIVE'}});
  await request(app).get(path).set(auth(stranger)).expect(404);
});
it('requires active consent and adult eligibility and removes ended sessions', async () => {
  const path = `${api}/classes/${classId}/presentation`;
  for (const change of [{state: 'PENDING'}, {consentVersion: 'old'}, {eligibilityConfirmedAt: null}, {state: 'REMOVED'}]) {
    await ClassMembership.updateOne({classId, userId: student.id}, {$set: change});
    await request(app).get(path).set(auth(student)).expect(404);
    const listed = (await request(app).get(`${api}/me/classes`).set(auth(student)).expect(200)).body.data;
    expect(listed.items.every((item: {studentPath: string | null}) => item.studentPath === null)).toBe(true);
    await ClassMembership.updateOne({classId, userId: student.id}, {$set: {state: 'ACTIVE', consentVersion: classConsentVersion, eligibilityConfirmedAt: new Date()}});
  }
  await request(app).delete(`${api}/presentations/${sessionId}`).set(auth(teacher)).expect(204);
  expect((await request(app).get(path).set(auth(student)).expect(200)).body.data).toEqual({studentPath: null});
  await request(app).post(path).set(auth(teacher)).send({sessionId, studentPath}).expect(404);
});
it('documents the additive class presentation operations', () => {
  const spec = parse(readFileSync('docs/openapi.yaml', 'utf8'));
  const path = spec.paths['/api/v1/classes/{id}/presentation'];
  expect(path.get.security).toEqual([{bearerAuth: []}]);
  expect(path.post.requestBody.content['application/json'].schema.required).toEqual(['sessionId', 'studentPath']);
});
