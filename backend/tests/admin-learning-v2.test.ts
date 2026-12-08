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
import {requireManagement} from '../src/common/middlewares/auth.middleware';
import {errorHandler} from '../src/common/middlewares/errorHandler';
import adminRouter from '../src/routes/admin.routes';
import {learningCsvCell, resetAdminLearningV2Cache} from '../src/services/admin-learning-v2.service';
const app = express(); app.use(express.json());
app.use((req, _res, next) => {
  if (req.header('x-role')) req.user = {id: new Types.ObjectId(), role: req.header('x-role'), isGuest: false,
    permissions: req.header('x-perms') === 'none' || req.header('x-role') === 'USER' ? [] : ['learning:read']} as never;
  next();
});
app.use('/api/v1/admin', adminRouter); app.use(errorHandler);
const read = (test: request.Test) => test.set('x-role', 'STAFF');
const base = '/api/v1/admin/learning';
let topic: Types.ObjectId, entry: Types.ObjectId, user: Types.ObjectId;
beforeAll(connectDatabase); afterAll(disconnectDatabase);
beforeEach(async () => {
  vi.restoreAllMocks(); resetAdminLearningV2Cache();
  await Promise.all([User.deleteMany({}), Category.deleteMany({}), DictionaryEntry.deleteMany({}),
    TopicEnrollment.deleteMany({}), WordProgress.deleteMany({}), LearningEvent.deleteMany({})]);
  topic = new Types.ObjectId(); entry = new Types.ObjectId(); user = new Types.ObjectId();
  await Category.collection.insertOne({_id: topic, name: '=Chủ đề', status: 'ACTIVE'});
  await DictionaryEntry.collection.insertOne({_id: entry, word: '+Từ', categoryId: topic, status: 'PUBLISHED'});
});
it.each(['funnel', 'hard-words', 'export'])('route %s yêu cầu đăng nhập/quyền và STAFF được đọc', async route => {
  const path = route === 'funnel' ? `${base}/topics/${topic}/funnel` : route === 'export' ? `${base}/export?type=learners` : `${base}/hard-words`;
  await request(app).get(path).expect(401);
  await request(app).get(path).set('x-role', 'USER').expect(403);
  await request(app).get(path).set('x-role', 'STAFF').set('x-perms', 'none').expect(403);
  await read(request(app).get(path)).expect(200);
  if (route === 'funnel') expect((await read(request(app).get(path))).body.data).toMatchObject({enrolled: 0, started: 0, remembered: 0, completed: 0});
  if (route === 'hard-words') expect((await read(request(app).get(path))).body.data.items).toEqual([]);
});
async function seed() {
  const ids = [user, new Types.ObjectId(), new Types.ObjectId()];
  await User.collection.insertMany(ids.map((_id, i) => ({_id, displayName: '=Tên', email: `pii${i}@example.test`, isGuest: false, status: 'ACTIVE'})));
  await TopicEnrollment.create(ids.map(userId => ({userId, topicId: topic})));
  await WordProgress.create([{userId: ids[0], topicId: topic, entryId: entry, stage: 'REMEMBERED'},
    {userId: ids[1], topicId: topic, entryId: entry, stage: 'LEARNING'}]);
  await LearningEvent.collection.insertMany([
    {userId: ids[0], topicId: topic, entryId: entry, kind: 'PRACTICE', score: 0},
    {userId: ids[1], topicId: topic, entryId: entry, kind: 'QUIZ_REVIEWED', score: 10},
    {userId: ids[0], topicId: topic, entryId: entry, kind: 'CAMERA', camera: {outcome: 'FAIL', reasons: ['NO_HANDS', 'NO_HANDS', 'LOW_LIGHT']}},
    {userId: ids[1], topicId: topic, entryId: entry, kind: 'CAMERA', camera: {outcome: 'PASS', reasons: []}},
  ]);
  return ids;
}
it('phễu có mẫu số nhất quán và drop-off, không đếm khách/tài khoản đã xóa', async () => {
  await seed();
  const data = (await read(request(app).get(`${base}/topics/${topic}/funnel`)).expect(200)).body.data;
  expect(data).toMatchObject({enrolled: 3, started: 2, remembered: 1, completed: 1,
    dropOff: {enrolledToStarted: {count: 1}, startedToRemembered: {count: 1}, rememberedToCompleted: {count: 0}}});
  await read(request(app).get(`${base}/topics/sai/funnel`)).expect(400);
  await read(request(app).get(`${base}/topics/${new Types.ObjectId()}/funnel`)).expect(404);
});
it('từ khó: rate, lý do dedupe, trang/cap, cache 60 giây', async () => {
  await seed();
  const path = `${base}/hard-words?topicId=${topic}&pageSize=1`;
  const data = (await read(request(app).get(path)).expect(200)).body.data;
  expect(data.items[0]).toMatchObject({entryId: String(entry), attempts: 2, wrong: 1, wrongRate: 0.5,
    cameraAttempts: 2, cameraFailures: 1, cameraFailureRate: 0.5});
  expect(data.items[0].topCameraReasons).toEqual([{reason: 'LOW_LIGHT', count: 1}, {reason: 'NO_HANDS', count: 1}]);
  await LearningEvent.deleteMany({});
  expect((await read(request(app).get(path)).expect(200)).body.data).toEqual(data);
  const now = Date.now(); vi.spyOn(Date, 'now').mockReturnValue(now + 60001);
  expect((await read(request(app).get(path)).expect(200)).body.data.items).toEqual([]);
  expect((await read(request(app).get(`${base}/hard-words?page=2`)).expect(200)).body.data.items).toEqual([]);
  for (const query of ['page=0', 'pageSize=51', 'topicId=sai']) await read(request(app).get(`${base}/hard-words?${query}`)).expect(400);
});
it('escape dấu nháy/xuống dòng và công thức có khoảng trắng hoặc ký tự điều khiển', () => {
  for (const value of ['=1+1', '+1', '-1', '@SUM(A1)', '  =1', '\t1', '\r1', '\n1', '\u0000=1']) expect(learningCsvCell(value)).toContain("'");
  expect(learningCsvCell('Tên "A"\nB')).toBe('"Tên ""A""\nB"');
});
it.each(['funnel', 'hard-words', 'learners'])('CSV %s UTF-8 BOM, không email, chặn công thức', async type => {
  await seed();
  const res = await read(request(app).get(`${base}/export?type=${type}`)).expect(200);
  expect(res.headers['content-type']).toMatch(/text\/csv.*utf-8/);
  expect(res.text.charCodeAt(0)).toBe(0xfeff);
  expect(res.text).not.toMatch(/@example|email/i);
  expect(res.text).toContain(type === 'hard-words' ? "'+Từ" : type === 'funnel' ? "'=Chủ đề" : "'=Tên");
  expect(res.text.split('\r\n').length).toBeLessThanOrEqual(5002);
});
it('CSV học viên giữ kết quả từng người, thứ tự và loại khách, tài khoản xóa, enrollment mồ côi', async () => {
  const ids = await seed(), second = new Types.ObjectId();
  await User.updateOne({_id: ids[1]}, {$set: {isGuest: true}});
  await User.updateOne({_id: ids[2]}, {$set: {status: 'DELETED'}});
  await User.collection.insertOne({_id: second, displayName: 'Second learner', status: 'ACTIVE', isGuest: false});
  await TopicEnrollment.create([
    {userId: ids[0], topicId: new Types.ObjectId()},
    {userId: second, topicId: topic},
    {userId: new Types.ObjectId(), topicId: topic},
  ]);
  const res = await read(request(app).get(`${base}/export?type=learners`)).expect(200);
  expect(res.text.trimEnd().split('\r\n').slice(1)).toEqual([
    `"${ids[0]}","'=Tên","2","1"`,
    `"${second}","Second learner","1","0"`,
  ]);
});
it('CSV học viên giới hạn 5000, lỗi DB không trả CSV thành công giả', async () => {
  await User.collection.insertMany(Array.from({length: 5001}, (_, i) => ({_id: new Types.ObjectId(), displayName: `Người ${i}`, status: 'ACTIVE', isGuest: false})));
  await User.collection.insertMany([
    {_id: new Types.ObjectId('000000000000000000000001'), displayName: 'Excluded guest', status: 'ACTIVE', isGuest: true},
    {_id: new Types.ObjectId('000000000000000000000002'), displayName: 'Excluded deleted', status: 'DELETED', isGuest: false},
  ]);
  const ids = await User.find({}).select('_id').lean();
  await TopicEnrollment.collection.insertMany(ids.map(row => ({userId: row._id, topicId: topic})));
  await TopicEnrollment.collection.insertOne({userId: new Types.ObjectId('000000000000000000000003'), topicId: topic});
  await TopicEnrollment.create({userId: ids[0]._id, topicId: new Types.ObjectId()});
  await WordProgress.create([
    {userId: ids[0]._id, topicId: topic, entryId: entry, stage: 'REMEMBERED'},
    {userId: ids[0]._id, topicId: topic, entryId: new Types.ObjectId(), stage: 'LEARNING'},
  ]);
  const res = await read(request(app).get(`${base}/export?type=learners`)).expect(200);
  expect(res.text.trimEnd().split('\r\n')).toHaveLength(5001);
  expect(res.text).not.toContain('Excluded');
  expect(res.text).toContain(`"${ids[0]._id}","Người 0","2","1"`);
  resetAdminLearningV2Cache();
  vi.spyOn(WordProgress, 'aggregate').mockImplementation(() => {throw new Error('Hết thời gian');});
  await read(request(app).get(`${base}/export?type=learners`)).expect(500);
  vi.spyOn(LearningEvent, 'aggregate').mockImplementation(() => {throw new Error('Hết thời gian');});
  await read(request(app).get(`${base}/hard-words`)).expect(500);
  await read(request(app).get(`${base}/export?type=hard-words`)).expect(500);
  await read(request(app).get(`${base}/export?type=sai`)).expect(400);
});
