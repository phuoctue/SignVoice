import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import {Types} from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {Category, DictionaryEntry} from '../src/models';
import {CollectionTeachingGrant} from '../src/models/CollectionTeachingGrant.model';
import {UserNotification} from '../src/models/Notification.model';
import {authClock} from '../src/services/auth-clock';
import {clearOwnedData, userTransaction} from '../src/services/user-data.service';

let app: Awaited<ReturnType<typeof createApp>>, owner: string, learner: string, teacher: string;
let ownerId: string, learnerId: string, teacherId: string, id: string, copy: string;
const code = '4'.repeat(32), base = '/api/v1/collection-teaching';
const auth = (token: string) => ({Authorization: `Bearer ${token}`});
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const actors = [];
  for (let index = 0; index < 3; index++) {
    const actor = (await legacyGuestResponse()).body.data;
    await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, displayName: index === 0 ? 'Cô Lan' : 'Học viên'}});
    actors.push(actor);
  }
  [owner, learner, teacher] = actors.map(row => row.tokens.accessToken);
  [ownerId, learnerId, teacherId] = actors.map(row => row.user.id);
  await TeacherApplication.create({userId: teacherId, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const category = await Category.create({name: 'Permissions', slug: 'permissions', status: 'ACTIVE'});
  const entry = await DictionaryEntry.create({word: 'Xin chào', definition: 'Chào hỏi', videoUrl: 'https://example.test/hello.mp4', categoryId: category._id, createdBy: ownerId, status: 'PUBLISHED'});
  id = String((await SignCollection.create({userId: ownerId, name: 'Bộ gốc', entryIds: [entry._id], shareToken: code}))._id);
});
afterAll(disconnectDatabase);
it('defaults to view only and prevents saving without LEARN permission', async () => {
  const data = (await request(app).get(`/api/v1/shared-collections/${code}`).expect(200)).body.data.collection;
  expect(data.allowSaveForLearning).toBe(false); expect(data.allowTeaching).toBe(false); expect(data.ownerName).toBe('Cô Lan');
  await request(app).post('/api/v1/sign-collections/import').set(auth(learner)).send({code}).expect(403);
});
it('lets permanent learners request LEARN separately from TEACH and approve without teacher approval', async () => {
  const row = (await request(app).post(`${base}/shared/${code}/request`).set(auth(learner)).send({kind: 'LEARN'}).expect(200)).body.data;
  expect(row.kind).toBe('LEARN');
  await request(app).post(`${base}/shared/${code}/request`).set(auth(learner)).send({kind: 'TEACH'}).expect(403);
  await request(app).post(`${base}/requests/${row.id}/approve`).set(auth(owner)).send({version: 1}).expect(200);
  const saved = (await request(app).post('/api/v1/sign-collections/import').set(auth(learner)).send({code}).expect(200)).body.data;
  expect(saved.origin.collectionId).toBe(id); expect(saved.origin.ownerName).toBe('Cô Lan');
  expect(await SignCollection.countDocuments({userId: learnerId, importedFrom: id})).toBe(1);
});
it('saves with public LEARN permission, preserves provenance and rejects all sharing of a saved copy', async () => {
  await request(app).patch(`${base}/${id}/permissions`).set(auth(owner)).send({allowSaveForLearning: true, allowTeaching: false}).expect(200);
  const saved = (await request(app).post('/api/v1/sign-collections/import').set(auth(teacher)).send({code}).expect(200)).body.data;
  copy = saved._id; expect(saved.origin.collectionId).toBe(id);
  await request(app).post(`/api/v1/sign-collections/${copy}/share`).set(auth(teacher)).send({enabled: true}).expect(403);
  await request(app).post(`/api/v1/sign-collections/${copy}/discovery`).set(auth(teacher)).send({enabled: true}).expect(403);
  await request(app).get(`${base}/${copy}/lesson`).set(auth(teacher)).expect(404);
  expect((await request(app).get(`${base}/owned?page=1`).set(auth(teacher)).expect(200)).body.data.items).toEqual([]);
});
it('requires TEACH independently of LEARN, honors automatic teaching and stops it on permission withdrawal', async () => {
  const learn = (await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({kind: 'LEARN'}).expect(200)).body.data;
  await request(app).post(`${base}/requests/${learn.id}/approve`).set(auth(owner)).send({version: 1}).expect(200);
  await request(app).get(`${base}/${copy}/lesson`).set(auth(teacher)).expect(404);
  await request(app).patch(`${base}/${id}/permissions`).set(auth(owner)).send({allowSaveForLearning: false, allowTeaching: true}).expect(200);
  const lesson = (await request(app).get(`${base}/${copy}/lesson`).set(auth(teacher)).expect(200)).body.data;
  expect(lesson.attribution).toBe('Cô Lan'); expect(lesson.readOnly).toBe(true); expect(lesson.collection._id).toBe(id);
  const live = (await request(app).post('/api/v1/presentations').set(auth(teacher)).send({collectionId: copy, position: 1, hidden: false, quiz: false}).expect(201)).body.data;
  await request(app).patch(`${base}/${id}/permissions`).set(auth(owner)).send({allowSaveForLearning: false, allowTeaching: false}).expect(200);
  await request(app).patch(`/api/v1/presentations/${live.id}`).set(auth(teacher)).send({position: 2, hidden: false}).expect(404);
  await request(app).get(`/api/v1/sign-collections/${copy}`).set(auth(teacher)).expect(200);
  const teach = (await request(app).post(`${base}/shared/${code}/request`).set(auth(teacher)).send({kind: 'TEACH'}).expect(200)).body.data;
  expect(teach.id).not.toBe(learn.id);
  await request(app).post(`${base}/requests/${teach.id}/approve`).set(auth(owner)).send({version: 1}).expect(200);
  await request(app).get(`${base}/${copy}/lesson`).set(auth(teacher)).expect(200);
  const list = (await request(app).get(`${base}/${id}/requests?kind=LEARN`).set(auth(owner)).expect(200)).body.data;
  expect(list.items.every((row: {kind: string}) => row.kind === 'LEARN')).toBe(true);
});
it('blocks permission spoofing and legacy resharing while keeping approved TEACH separate from automatic permission', async () => {
  await request(app).patch(`${base}/${id}/permissions`).set(auth(learner)).send({allowSaveForLearning: true, allowTeaching: true}).expect(404);
  await request(app).patch(`${base}/${id}/permissions`).set(auth(owner)).send({allowSaveForLearning: 'yes', allowTeaching: false}).expect(400);
  await request(app).patch(`${base}/${copy}/permissions`).set(auth(teacher)).send({allowSaveForLearning: true, allowTeaching: true}).expect(403);
  await SignCollection.updateOne({_id: copy}, {$set: {shareToken: '5'.repeat(32), discoverable: true, publishedAt: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 1000)}});
  await request(app).get(`/api/v1/shared-collections/${'5'.repeat(32)}`).expect(404);
  const discover = (await request(app).get('/api/v1/shared-collections').expect(200)).body.data;
  expect(discover.items.map((row: {_id: string}) => row._id)).not.toContain(copy);
  const own = (await request(app).get(`${base}/owned?page=1`).set(auth(teacher)).expect(200)).body.data;
  expect(own.items[0]._id).toBe(copy);
  const live = (await request(app).post('/api/v1/presentations').set(auth(teacher)).send({collectionId: copy, position: 1, hidden: false, quiz: false}).expect(201)).body.data;
  const status = (await request(app).get(`${base}/shared/${code}?kind=TEACH`).set(auth(teacher)).expect(200)).body.data;
  await request(app).post(`${base}/requests/${status.grant.id}/revoke`).set(auth(owner)).send({version: status.grant.version}).expect(200);
  await request(app).patch(`/api/v1/presentations/${live.id}`).set(auth(teacher)).send({position: 2, hidden: false}).expect(404);
  await request(app).get(`${base}/${copy}/lesson`).set(auth(teacher)).expect(404);
});
it('applies the same cooldown, export and account purge to LEARN and TEACH grants', async () => {
  const row = await CollectionTeachingGrant.findOne({collectionId: id, teacherId: learnerId, kind: 'LEARN'});
  await request(app).post(`${base}/requests/${row!.id}/revoke`).set(auth(owner)).send({version: row!.version}).expect(200);
  const notices = await UserNotification.countDocuments({userId: ownerId});
  await request(app).post(`${base}/shared/${code}/request`).set(auth(learner)).send({kind: 'LEARN'}).expect(409);
  expect(await UserNotification.countDocuments({userId: ownerId})).toBe(notices);
  const reviewedAt = new Date(Date.now() - 86400000 + 1000);
  await CollectionTeachingGrant.updateOne({_id: row!._id}, {$set: {reviewedAt}});
  const clock = vi.spyOn(authClock, 'now').mockReturnValue(new Date(+reviewedAt + 86400000));
  try {await request(app).post(`${base}/shared/${code}/request`).set(auth(learner)).send({kind: 'LEARN'}).expect(200);}
  finally {clock.mockRestore();}
  await request(app).get(`/api/v1/sign-collections/${(await SignCollection.findOne({userId: learnerId, importedFrom: id}))!.id}`).set(auth(learner)).expect(200);
  const exported = await request(app).get('/api/v1/users/data/export').set(auth(teacher)).expect(200);
  const grants = JSON.parse(exported.text).data.collectionTeachingGrants;
  expect(grants.map((item: {kind: string}) => item.kind).sort()).toEqual(['LEARN', 'TEACH']);
  expect(grants.every((item: {shareToken?: string}) => !item.shareToken)).toBe(true);
  await userTransaction(new Types.ObjectId(teacherId), session => clearOwnedData(new Types.ObjectId(teacherId), session, true));
  expect(await CollectionTeachingGrant.countDocuments({teacherId})).toBe(0);
});
