import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Query, Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {guestGrantBody} from './guest-fixture';
import {startMistakesPractice} from '../src/services/learning-mistakes.service';
import {startQueueReview} from '../src/services/learning-review-queue.service';
let app: Awaited<ReturnType<typeof createApp>>, auth: string, user: Types.ObjectId, other: string;
const base = '/api/v1/learning/mistakes';
let entries: InstanceType<typeof DictionaryEntry>[];
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const res = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${res.body.data.tokens.accessToken}`; user = new Types.ObjectId(res.body.data.user.id);
  const second = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  other = `Bearer ${second.body.data.tokens.accessToken}`;
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([ReviewQuiz.deleteMany({}), PracticeSession.deleteMany({}), LearningEvent.deleteMany({}), WordProgress.deleteMany({}),
    TopicEnrollment.deleteMany({}), DictionaryEntry.deleteMany({}), Category.deleteMany({})]);
  const topics = await Category.create([{name: 'Một', slug: 'f2-a'}, {name: 'Hai', slug: 'f2-b'}]);
  entries = await DictionaryEntry.create(Array.from({length: 6}, (_, i) => ({word: `Nghĩa ${i}`, definition: 'Nghĩa',
    categoryId: topics[i % 2]._id, status: 'PUBLISHED', createdBy: user, videoUrl: `https://example.com/f2-${i}.mp4`} )));
  await TopicEnrollment.create(topics.map(t => ({userId: user, topicId: t._id})));
});
afterAll(async () => {vi.restoreAllMocks(); await disconnectDatabase();});
async function attempt(entry: typeof entries[number], score: number, days: number) {
  await ReviewQuiz.create({userId: user, topicId: entry.categoryId, kind: 'VIDEO_CHOICE', status: 'COMPLETED', questions: [],
    completedAt: new Date(Date.now() - days * 86400000), result: {source: 'video-choice', items: [{entryId: String(entry._id), score}]}});
}
it('yêu cầu xác thực, kiểm tra phân trang/cap và trả danh sách trống', async () => {
  await request(app).get(base).expect(401); await request(app).post(`${base}/practice`).send({}).expect(401);
  for (const query of ['?page=0', '?pageSize=51', '?pageSize=abc']) await request(app).get(base + query).set('Authorization', auth).expect(400);
  const data = (await request(app).get(base).set('Authorization', auth).expect(200)).body.data;
  expect(data).toMatchObject({items: [], counts: {total: 0, unresolved: 0, resolved: 0}, pagination: {page: 1, pageSize: 20, total: 0}});
  await expect(startMistakesPractice(user, {limit: 10})).rejects.toMatchObject({code: 'EMPTY_MISTAKES'});
  await request(app).post(`${base}/practice`).set('Authorization', auth).send({}).expect(409);
  await request(app).post(`${base}/practice`).set('Authorization', auth).send({limit: 21}).expect(400);
});
it('cửa sổ 90 ngày, resolved theo lần cuối, counts và trang ổn định', async () => {
  await attempt(entries[0], 0, 89); await attempt(entries[0], 10, 1);
  await attempt(entries[1], 0, 2); await attempt(entries[2], 0, 91);
  let data = (await request(app).get(`${base}?pageSize=1`).set('Authorization', auth).expect(200)).body.data;
  expect(data.counts).toEqual({total: 2, unresolved: 1, resolved: 1});
  expect(data.items[0]).toMatchObject({entryId: String(entries[1]._id), resolved: false, misses: 1});
  data = (await request(app).get(`${base}?page=2&pageSize=1`).set('Authorization', auth).expect(200)).body.data;
  expect(data.items[0]).toMatchObject({entryId: String(entries[0]._id), resolved: true, attempts: 2});
  expect(data.items[0].lastWrongAt).toBeTruthy();
  expect((await request(app).get(base).set('Authorization', other).expect(200)).body.data.items).toEqual([]);
});
it('tạo snapshot đa chủ đề, giữ guard câu/đáp án/owner và hoàn tất idempotent', async () => {
  for (const entry of entries.slice(0, 4)) await attempt(entry, 0, 2);
  const dto = (await request(app).post(`${base}/practice`).set('Authorization', auth).send({limit: 4}).expect(200)).body.data;
  const saved = (await PracticeSession.findById(dto.sessionId))!;
  expect(new Set(saved.questions.map(q => String(q.topicId))).size).toBe(2);
  expect(JSON.stringify(dto)).not.toMatch(/targetEntryId|correctOptionId/);
  const sessionUrl = `/api/v1/learning/practice-sessions/${dto.sessionId}`;
  await request(app).get(sessionUrl).set('Authorization', other).expect(404);
  await request(app).post(`${sessionUrl}/answers`).set('Authorization', auth).send({questionId: 'ngoài-phiên', optionId: 'giả', attempt: 1}).expect(400);
  for (const q of saved.questions) {
    const input = {questionId: q.questionId, optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1};
    await request(app).post(`${sessionUrl}/answers`).set('Authorization', auth).send(input).expect(200);
  }
  const completed = await request(app).post(`${sessionUrl}/complete`).set('Authorization', auth).send({}).expect(200);
  expect(completed.body.data.summary).toEqual({score: 4, total: 4});
  await request(app).post(`${sessionUrl}/complete`).set('Authorization', auth).send({}).expect(200);
  expect(await LearningEvent.countDocuments({userId: user, kind: 'PRACTICE'})).toBe(4);
});
it('không cho chọn từ ngoài sổ lỗi và không phục hồi phiên đã hết hạn', async () => {
  await request(app).post(`${base}/practice`).set('Authorization', auth).send({entryIds: [String(entries[0]._id)]}).expect(400);
  for (const entry of entries.slice(0, 4)) await attempt(entry, 0, 2);
  const dto = (await request(app).post(`${base}/practice`).set('Authorization', auth).send({}).expect(200)).body.data;
  await PracticeSession.updateOne({_id: dto.sessionId}, {$set: {expiresAt: new Date(0)}});
  await request(app).get(`/api/v1/learning/practice-sessions/${dto.sessionId}`).set('Authorization', auth).expect(410);
});
it.each([false, true])('chuẩn hóa ObjectId viết hoa trước khi chọn từ và áp cap (trùng: %s)', async duplicate => {
  await attempt(entries[0], 0, 2);
  const id = String(entries[0]._id);
  const entryIds = duplicate ? [id, id.toUpperCase()] : [id.toUpperCase()];
  const dto = (await request(app).post(`${base}/practice`).set('Authorization', auth).send({entryIds, limit: 1}).expect(200)).body.data;
  const saved = (await PracticeSession.findById(dto.sessionId))!;
  expect(String(saved.userId)).toBe(String(user));
  expect(saved.questions).toHaveLength(1);
  expect(String(saved.questions[0].targetEntryId)).toBe(id);
});

it('trả lỗi hợp lệ nhanh khi 500 video chỉ có hai nhóm alias, không lưu snapshot dở dang', async () => {
  const target = entries[0];
  await DictionaryEntry.deleteMany({_id: {$ne: target._id}});
  await DictionaryEntry.insertMany(Array.from({length: 500}, (_, i) => ({word: `Word ${i}`, definition: 'Nghĩa',
    aliases: [i % 2 ? 'class-A' : 'class-B'], categoryId: target.categoryId, status: 'PUBLISHED', createdBy: user,
    videoUrl: `https://example.com/pathological-${i}.mp4`})));
  await attempt(target, 0, 2);
  const elapsed: number[] = [];
  // Warm the DB/HTTP path once; a median tolerates a scheduling/GC pause during the full suite.
  for (let run = 0; run < 4; run++) {
    const start = performance.now();
    const res = await request(app).post(`${base}/practice`).set('Authorization', auth)
      .send({entryIds: [String(target._id)], limit: 1}).expect(409);
    if (run) elapsed.push(performance.now() - start);
    expect(res.body).toMatchObject({success: false, error: {code: 'PRACTICE_UNAVAILABLE'}});
    expect(await PracticeSession.countDocuments({userId: user})).toBe(0);
  }
  // Includes real auth, Mongo reads and a transaction; still rejects pathological selection within one second.
  expect(elapsed.sort((a, b) => a - b)[1]).toBeLessThan(1000);
});

it.each(['MISTAKES', 'TODAY'])('giới hạn thời gian đọc snapshot %s và phạm vi chủ đề', async source => {
  await attempt(entries[0], 0, 2);
  await WordProgress.create({userId: user, entryId: entries[0]._id, topicId: entries[0].categoryId, stage: 'REVIEW'});
  const reads: {model: string; op: string; filter: Record<string, any>; options: Record<string, any>}[] = [];
  const exec = Query.prototype.exec;
  const spy = vi.spyOn(Query.prototype, 'exec').mockImplementation(function(this: Query<unknown, unknown>, ...args) {
    const options = this.getOptions();
    if (options.session && ['Category', 'TopicEnrollment', 'DictionaryEntry', 'PracticeSession', 'ReviewQuiz'].includes(this.model.modelName)
      && ['find', 'findOne', 'countDocuments'].includes(this.op))
      reads.push({model: this.model.modelName, op: this.op, filter: this.getFilter(), options});
    return exec.apply(this, args);
  });
  try {
    if (source === 'MISTAKES') await startMistakesPractice(user, {entryIds: [String(entries[0]._id)], limit: 1});
    else await startQueueReview(user, {format: 'VIDEO_CHOICE', minutes: 5});
  } finally {spy.mockRestore();}
  expect(reads.length).toBeGreaterThanOrEqual(4);
  for (const read of reads) {
    expect(read.options.maxTimeMS, `${read.model}.${read.op}`).toBeGreaterThan(0);
    expect(read.options.maxTimeMS).toBeLessThanOrEqual(1500);
    if (read.model === 'Category') {
      if (read.filter._id) expect(read.filter._id.$in.map(String)).toEqual([String(entries[0].categoryId)]);
      else expect(read.options.limit).toBeLessThanOrEqual(100);
    }
    if (read.model === 'DictionaryEntry' && !read.filter._id) {
      expect(read.filter.categoryId.$in.map(String)).toContain(String(entries[0].categoryId));
      expect(read.filter.categoryId.$in.length).toBeLessThanOrEqual(101);
      expect(read.options.limit).toBeLessThanOrEqual(500);
    }
  }
});
