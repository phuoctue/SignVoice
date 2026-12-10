import {legacyGuestResponse} from './guest-fixture';
import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import mongoose, {Aggregate, Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import * as sentences from '../src/services/sentence-learning.service';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';

let app: Awaited<ReturnType<typeof createApp>>, auth: string, user: Types.ObjectId;
const base = '/api/v1/learning/review';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const res = await legacyGuestResponse();
  auth = `Bearer ${res.body.data.tokens.accessToken}`; user = new Types.ObjectId(res.body.data.user.id);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([Category.deleteMany({}), DictionaryEntry.deleteMany({}), TopicEnrollment.deleteMany({}),
    WordProgress.deleteMany({}), ReviewQuiz.deleteMany({}), LearningEvent.deleteMany({}), UserSettings.deleteMany({}),
    SentenceProgress.deleteMany({}), SentenceUnit.deleteMany({})]);
});
afterAll(disconnectDatabase);
async function seed() {
  const topics = await Category.create([{name: 'Gia đình', slug: 'f1-a'}, {name: 'Màu sắc', slug: 'f1-b'}]);
  const entries = await DictionaryEntry.create(Array.from({length: 6}, (_, i) => ({word: `Từ ${i}`, definition: 'Nghĩa',
    categoryId: topics[i % 2]._id, status: 'PUBLISHED', createdBy: user, videoUrl: `https://example.com/f1-${i}.mp4`} )));
  await TopicEnrollment.create(topics.map(t => ({userId: user, topicId: t._id})));
  await WordProgress.create(entries.map((e, i) => ({userId: user, entryId: e._id, topicId: e.categoryId, stage: 'REVIEW', nextReviewAt: new Date(Date.now() - (i + 1) * 86400000)})));
  return {topics, entries};
}
it.each([false, true])('overlapping Home reads avoid false degradation and isolate sentence data (queue first: %s)', async queueFirst => {
  const {topics, entries} = await seed();
  const unit = await SentenceUnit.create({topicId: topics[0]._id, order: 1, title: 'Fixture', vietnameseMeaning: 'Private sentence',
    constituentEntryIds: [entries[0]._id], type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED',
    license: 'MIT', videoUrl: 'https://example.org/sentence.mp4'});
  await SentenceProgress.create({userId: user, unitId: unit._id, contentVersion: 1,
    unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW'});
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => {release = resolve;});
  const started = new Promise<void>(resolve => {entered = resolve;});
  const original = Aggregate.prototype.exec;
  let held = false;
  let queryDeadline!: AbortSignal;
  const spy = vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(async function(this: Aggregate<unknown[]>) {
    if (this.model().modelName === SentenceProgress.modelName && !held) {
      held = true;
      queryDeadline = this.options.signal as AbortSignal;
      const result = original.call(this);
      entered();
      const rows = await result;
      // Hold the result after MongoDB runs, so the test gate cannot expire its query deadline.
      await gate;
      return rows;
    }
    return original.call(this);
  });
  const pending: Promise<unknown>[] = [];
  try {
    const progressPath = '/api/v1/learning/progress', queuePath = `${base}/queue`;
    const first = request(app).get(queueFirst ? queuePath : progressPath).set('Authorization', auth).then(res => res);
    pending.push(first);
    await started;
    // Exercise overlap even after the real query deadline has expired.
    await new Promise<void>(resolve => {
      if (queryDeadline.aborted) resolve();
      else queryDeadline.addEventListener('abort', () => resolve(), {once: true});
    });
    const second = request(app).get(queueFirst ? progressPath : queuePath).set('Authorization', auth).then(res => res);
    pending.push(second);
    const other = await legacyGuestResponse();
    const otherQueue = await request(app).get(`${base}/queue`)
      .set('Authorization', `Bearer ${other.body.data.tokens.accessToken}`).expect(200);
    expect(otherQueue.body.data.counts.words).toBe(0);
    expect(otherQueue.body.data.counts.sentences).toBe(0);
    release();
    const results = await Promise.all([first, second]);
    for (const res of results) {
      expect(res.status).toBe(200);
      expect(res.body.data.degraded).not.toBe(true);
    }
    expect(results[queueFirst ? 1 : 0].body.data.summary.sentenceReview).toBe(1);
    expect(results[queueFirst ? 0 : 1].body.data.counts).toMatchObject({words: 6, sentences: 1});
  } finally {release(); await Promise.allSettled(pending); spy.mockRestore();}
});
it('yêu cầu xác thực cho cả hai route và từ chối CAMERA/thời lượng sai', async () => {
  await request(app).get(`${base}/queue`).expect(401);
  await request(app).post(`${base}/start`).send({format: 'RECALL', minutes: 5}).expect(401);
  for (const body of [{format: 'CAMERA', minutes: 5}, {format: 'RECALL', minutes: 1}])
    await request(app).post(`${base}/start`).set('Authorization', auth).send(body).expect(400);
});
it('trả trạng thái trống thân thiện và không tạo quiz trống', async () => {
  const res = await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200);
  expect(res.body.data).toMatchObject({items: [], estimatedMinutes: 0, degraded: false, counts: {words: 0, sentences: 0, total: 0}});
  expect(res.body.data.message).toBeTruthy();
  await request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'RECALL', minutes: 5}).expect(409);
});
it('gộp chủ đề, ưu tiên từ sai ba lần, loại chủ đề ẩn và áp dụng cap ngày', async () => {
  const {topics, entries} = await seed();
  await UserSettings.create({userId: user, learningGoals: {newWords: 5, reviewWords: 2}});
  await LearningEvent.collection.insertMany(Array.from({length: 3}, (_, i) => ({userId: user, topicId: topics[0]._id,
    entryId: entries[0]._id, kind: 'PRACTICE', score: 0, createdAt: new Date(Date.now() - (i + 1) * 86400000)})));
  let data = (await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data;
  expect(data.items).toHaveLength(2); expect(data.items[0]).toMatchObject({entryId: String(entries[0]._id), stubborn: true});
  await Category.updateOne({_id: topics[1]._id}, {$set: {status: 'ARCHIVED'}});
  data = (await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data;
  expect(data.counts.words).toBe(3); expect(data.items.every((x: {topicId: string}) => x.topicId === String(topics[0]._id))).toBe(true);
});
it('giữ từ khi câu lỗi và trả 200 degraded khi truy vấn từ lỗi', async () => {
  await seed(); vi.spyOn(sentences, 'sentenceReviewDue').mockRejectedValue({code: 50});
  expect((await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data).toMatchObject({degraded: true, counts: {words: 6, sentences: null}});
  vi.spyOn(WordProgress, 'aggregate').mockImplementation(() => {throw {code: 50};});
  expect((await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data).toMatchObject({degraded: true, items: []});
  await request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'RECALL', minutes: 5}).expect(503);
});
it('chặn mục tiêu hết ngày và kiểm tra lại cap lúc nộp draft cũ', async () => {
  const {entries} = await seed();
  const draft = (await request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'VIDEO_CHOICE', minutes: 5}).expect(200)).body.data;
  const saved = (await ReviewQuiz.findById(draft._id))!;
  await request(app).patch(`/api/v1/learning/quizzes/${draft._id}/answers`).set('Authorization', auth)
    .send({answers: saved.questions.map(q => q.correctOptionId)}).expect(200);
  await UserSettings.create({userId: user, learningGoals: {newWords: 5, reviewWords: 1}});
  await request(app).post(`/api/v1/learning/quizzes/${draft._id}/submit`).set('Authorization', auth).send({}).expect(409);
  await ReviewQuiz.create({userId: user, topicId: entries[0].categoryId, kind: 'VIDEO_CHOICE', status: 'COMPLETED', questions: [],
    completedAt: new Date(), result: {source: 'video-choice', items: [{entryId: String(entries[0]._id), score: 0}]}});
  const data = (await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data;
  expect(data).toMatchObject({items: [], estimatedMinutes: 0, counts: {reviewedToday: 1, remaining: 0}});
  await request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'RECALL', minutes: 5}).expect(409);
});
it.each(['RECALL', 'VIDEO_CHOICE'])('tạo quiz %s đa chủ đề, giữ snapshot đáp án phía server và dùng route nộp cũ', async format => {
  await seed();
  const res = await request(app).post(`${base}/start`).set('Authorization', auth).send({format, minutes: 5}).expect(200);
  const quiz = await ReviewQuiz.findById(res.body.data._id);
  expect(quiz!.questions.length).toBeGreaterThan(1);
  expect(new Set(quiz!.questions.map(q => q.topicId)).size).toBe(2);
  expect(JSON.stringify(res.body.data)).not.toMatch(/correctOptionId|aliases|definition/);
  if (format === 'VIDEO_CHOICE') {
    await request(app).patch(`/api/v1/learning/quizzes/${quiz!._id}/answers`).set('Authorization', auth)
      .send({answers: quiz!.questions.map(q => q.correctOptionId)}).expect(200);
    const done = await request(app).post(`/api/v1/learning/quizzes/${quiz!._id}/submit`).set('Authorization', auth).send({}).expect(200);
    expect(done.body.data.result.score).toBe(10);
    expect((await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data.counts.reviewedToday).toBe(6);
  }
});
it('không đưa lại từ đã ôn hôm nay vào phần mục tiêu còn lại', async () => {
  const {entries} = await seed();
  await ReviewQuiz.create({userId: user, topicId: entries[0].categoryId, kind: 'VIDEO_CHOICE', status: 'COMPLETED', questions: [],
    completedAt: new Date(), result: {source: 'video-choice', items: [{entryId: String(entries[0]._id), score: 0}]}});
  const data = (await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data;
  expect(data.counts.reviewedToday).toBe(1);
  expect(data.items.some((item: {entryId: string}) => item.entryId === String(entries[0]._id))).toBe(false);
});
it('không resume draft vượt mục tiêu vừa giảm và không tạo hai draft khi bấm đồng thời', async () => {
  await seed();
  const start = () => request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'RECALL', minutes: 5});
  const [a, b] = await Promise.all([start(), start()]);
  expect(a.status).toBe(200); expect(b.status).toBe(200); expect(a.body.data._id).toBe(b.body.data._id);
  await UserSettings.create({userId: user, learningGoals: {newWords: 5, reviewWords: 1}});
  const reduced = await start().expect(200);
  expect(reduced.body.data.questions).toHaveLength(1);
});
it('gộp câu đến hạn với từ trong cùng cap, lỗi câu không làm start từ thất bại', async () => {
  const {topics} = await seed();
  vi.spyOn(sentences, 'sentenceReviewDue').mockResolvedValue({units: [{id: 'bài-câu', topicId: String(topics[0]._id), title: 'Bài học câu 1',
    progress: {nextReviewAt: new Date(0)}}], summary: {due: 1}, limit: 200} as never);
  const data = (await request(app).get(`${base}/queue`).set('Authorization', auth).expect(200)).body.data;
  expect(data.items[0]).toMatchObject({type: 'SENTENCE', unitId: 'bài-câu'}); expect(data.counts.total).toBe(7);
  vi.spyOn(sentences, 'sentenceReviewDue').mockRejectedValue({code: 50});
  await request(app).post(`${base}/start`).set('Authorization', auth).send({format: 'RECALL', minutes: 5}).expect(200);
});
