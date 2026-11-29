import { guestGrantBody } from './guest-fixture';
import { beforeAll, afterAll, afterEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry, User, AuthSession, UserSettings } from '../src/models';
import { TopicEnrollment, WordProgress } from '../src/models/Learning.model';
import { LearningEvent } from '../src/models/LearningEvent.model';
import * as preview from '../src/services/sign-media-preview.service';
import { createPracticeId, generatePracticeQuestions, summarizePracticeResults } from '../../apps/website/app/(app)/app/tu-dien/study-model';

const DAY = 86400000;
let app: Awaited<ReturnType<typeof createApp>>;
let a: string, b: string, userA: Types.ObjectId, userB: Types.ObjectId, topic: Types.ObjectId, otherTopic: Types.ObjectId;
const words: Types.ObjectId[] = []; let draft: Types.ObjectId, foreign: Types.ObjectId;
const url = (id: Types.ObjectId = topic) => `/api/v1/learning/topics/${id}/practice-results`;
const row = (id: Types.ObjectId, correct = true, attempts = 1, direction = 'WORD_TO_VIDEO') => ({ entryId: String(id), direction, correct, attempts });
const progress = (id: Types.ObjectId, userId = userA) => WordProgress.findOne({ userId, entryId: id }).lean();

beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([TopicEnrollment.init(), WordProgress.init(), LearningEvent.init()]);
  const first = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const second = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  a = `Bearer ${first.body.data.tokens.accessToken}`; b = `Bearer ${second.body.data.tokens.accessToken}`;
  userA = new Types.ObjectId(first.body.data.user.id); userB = new Types.ObjectId(second.body.data.user.id);
  const stamp = `practice-${Date.now()}`;
  topic = (await Category.create({ name: `Luyện ${stamp}`, slug: stamp, status: 'ACTIVE' }))._id;
  otherTopic = (await Category.create({ name: `Khác ${stamp}`, slug: `${stamp}-x`, status: 'ACTIVE' }))._id;
  const make = (word: string, categoryId: Types.ObjectId, status = 'PUBLISHED') => DictionaryEntry.create({
    word, definition: 'Nghĩa kiểm thử.', categoryId, createdBy: userA, status, videoUrl: 'https://example.com/s.mp4' });
  for (let i = 0; i < 12; i++) words.push((await make(`Từ ${String(i).padStart(2, '0')}`, topic))._id);
  draft = (await make('Nháp', topic, 'DRAFT'))._id; foreign = (await make('Ngoài', otherTopic))._id;
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await DictionaryEntry.deleteMany({ categoryId: { $in: [topic, otherTopic] } });
  await Category.deleteMany({ _id: { $in: [topic, otherTopic] } });
  for (const userId of [userA, userB]) {
    for (const model of [TopicEnrollment, WordProgress, LearningEvent, AuthSession, UserSettings, User]) await model.collection.deleteMany(model === User ? { _id: userId } : { userId });
  }
  await disconnectDatabase();
});

describe('practice results', () => {
  it('requires auth, strict valid bodies, enrollment and topic-owned published words', async () => {
    await request(app).post(url()).send({ results: [row(words[0])] }).expect(401);
    for (const body of [{}, { results: [] }, { results: Array.from({ length: 21 }, () => row(words[0])) },
      { results: [{ ...row(words[0]), attempts: 6 }] }, { results: [{ ...row(words[0]), attempts: 0 }] },
      { results: [{ ...row(words[0]), direction: 'SIDEWAYS' }] }, { results: [{ ...row(words[0]), extra: 1 }] },
      { results: [{ ...row(words[0]), entryId: 'bad' }] }, { results: [row(words[0])], practiceId: 'short' }, { results: [row(words[0])], userId: 'x' }]) {
      await request(app).post(url()).set('Authorization', a).send(body).expect(400);
    }
    await request(app).post(url('bad' as unknown as Types.ObjectId)).set('Authorization', a).send({ results: [row(words[0])] }).expect(400);
    await request(app).post(url()).set('Authorization', a).send({ results: [row(words[0])] }).expect(409);
    await request(app).post(`/api/v1/learning/topics/${topic}/start`).set('Authorization', a).send({}).expect(200);
    for (const bad of [draft, foreign, new Types.ObjectId()]) {
      await request(app).post(url()).set('Authorization', a).send({ results: [row(words[0]), row(bad)] }).expect(400);
    }
    expect(await LearningEvent.countDocuments({ userId: userA, kind: 'PRACTICE' })).toBe(0);
    expect(await WordProgress.countDocuments({ userId: userA })).toBe(0);
  });

  it('promotes only words that pass the threshold and schedules the first review', async () => {
    const response = await request(app).post(url()).set('Authorization', a).send({ practiceId: 'practice-001', results: [
      row(words[0]), row(words[1], true, 2),
      row(words[2], true, 3), row(words[3], false, 1),
      row(words[4]), { ...row(words[4], false, 1), direction: 'VIDEO_TO_MEANING' },
    ] }).expect(200);
    const updated = new Map<string, { stage: string; nextReviewAt: string | null; promoted: boolean }>(response.body.data.updated.map((item: { entryId: string }) => [item.entryId, item]));
    expect(response.body.data.replayed).toBe(false);
    expect(updated.size).toBe(5);
    expect(updated.get(String(words[0]))).toMatchObject({ stage: 'REMEMBERED', promoted: true });
    for (const id of [words[1], words[2], words[3], words[4]]) expect(updated.get(String(id))).toMatchObject({ stage: 'LEARNING', nextReviewAt: null, promoted: false });
    const saved = (await progress(words[0]))!;
    expect(saved).toMatchObject({ stage: 'REMEMBERED', reviewStep: 1 });
    expect(Math.round((+saved.nextReviewAt! - Date.now()) / DAY)).toBe(3);
    expect(await progress(words[1])).toBeNull();
    const events = await LearningEvent.find({ userId: userA, kind: 'PRACTICE' }).lean();
    expect(events).toHaveLength(5);
    expect(events.find(event => String(event.entryId) === String(words[0]))).toMatchObject({ applied: true, score: 10, firstLearning: true, stage: 'REMEMBERED', practiceId: 'practice-001' });
    expect(events.find(event => String(event.entryId) === String(words[1]))).toMatchObject({ applied: false, score: 0, stage: 'LEARNING' });
  });

  it('is idempotent per practiceId and never lets a replay promote more words', async () => {
    const before = await WordProgress.find({ userId: userA }).lean();
    const replay = await request(app).post(url()).set('Authorization', a).send({ practiceId: 'practice-001', results: [row(words[0]), row(words[2])] }).expect(200);
    expect(replay.body.data.replayed).toBe(true);
    expect(replay.body.data.updated.map((item: { entryId: string; stage: string; promoted: boolean }) => [item.entryId, item.stage, item.promoted]))
      .toEqual([[String(words[0]), 'REMEMBERED', false], [String(words[2]), 'LEARNING', false]]);
    expect(await WordProgress.find({ userId: userA }).lean()).toEqual(before);
    expect(await LearningEvent.countDocuments({ userId: userA, kind: 'PRACTICE' })).toBe(5);
    const fresh = await request(app).post(url()).set('Authorization', a).send({ practiceId: 'practice-002', results: [row(words[2])] }).expect(200);
    expect(fresh.body.data.updated[0]).toMatchObject({ stage: 'REMEMBERED', promoted: true });
  });

  it('keeps review-due and REVIEW words quiz-gated and not-yet-due words untouched', async () => {
    const dueAt = new Date(Date.now() - 1000), later = new Date(Date.now() + 10 * DAY);
    await WordProgress.insertMany([
      { userId: userA, topicId: topic, entryId: words[5], stage: 'REVIEW', reviewStep: 2 },
      { userId: userA, topicId: topic, entryId: words[6], stage: 'REMEMBERED', nextReviewAt: dueAt, reviewStep: 1 },
      { userId: userA, topicId: topic, entryId: words[7], stage: 'REMEMBERED', nextReviewAt: later, reviewStep: 3 },
    ]);
    const response = await request(app).post(url()).set('Authorization', a).send({ results: [row(words[5]), row(words[6]), row(words[7])] }).expect(200);
    expect(response.body.data.updated.map((item: { stage: string; promoted: boolean }) => [item.stage, item.promoted]))
      .toEqual([['REVIEW', false], ['REVIEW', false], ['REMEMBERED', false]]);
    expect(await progress(words[5])).toMatchObject({ stage: 'REVIEW', reviewStep: 2, nextReviewAt: null });
    expect(await progress(words[6])).toMatchObject({ stage: 'REMEMBERED', reviewStep: 1 });
    expect(+(await progress(words[6]))!.nextReviewAt!).toBe(+dueAt);
    expect(+(await progress(words[7]))!.nextReviewAt!).toBe(+later);
    await request(app).patch(`/api/v1/learning/words/${words[6]}/progress`).set('Authorization', a).send({ stage: 'REMEMBERED' }).expect(409);
  });

  it('only writes the caller’s own data and requires the caller to be enrolled', async () => {
    await request(app).post(url()).set('Authorization', b).send({ results: [row(words[8])] }).expect(409);
    expect(await WordProgress.countDocuments({ userId: userB })).toBe(0);
    expect(await progress(words[8])).toBeNull();
  });

  it('feeds today’s learned count only for words promoted by practice', async () => {
    const today = await request(app).get('/api/v1/learning/today').set('Authorization', a).expect(200);
    expect(today.body.data.today.learned).toBe(2);
  });
});

describe('self-rated progress is idempotent', () => {
  it('does not push the review date or add history when "remembered" repeats', async () => {
    const path = `/api/v1/learning/words/${words[9]}/progress`;
    const first = await request(app).patch(path).set('Authorization', a).send({ stage: 'REMEMBERED' }).expect(200);
    expect(first.body.data).toMatchObject({ stage: 'REMEMBERED', reviewStep: 1 });
    const events = await LearningEvent.countDocuments({ userId: userA, entryId: words[9] });
    const stored = (await progress(words[9]))!;
    const again = await request(app).patch(path).set('Authorization', a).send({ stage: 'REMEMBERED' }).expect(200);
    expect(again.body.data.nextReviewAt).toBe(first.body.data.nextReviewAt);
    expect(await progress(words[9])).toEqual(stored);
    expect(await LearningEvent.countDocuments({ userId: userA, entryId: words[9] })).toBe(events);
  });
  it('resets the step on LEARNING and keeps it on REVIEW', async () => {
    const path = `/api/v1/learning/words/${words[9]}/progress`;
    const rate = (stage: string) => request(app).patch(path).set('Authorization', a).send({ stage }).expect(200);
    await rate('LEARNING');
    expect(await progress(words[9])).toMatchObject({ stage: 'LEARNING', reviewStep: 0, nextReviewAt: null });
    await rate('REMEMBERED'); await rate('REVIEW');
    expect(await progress(words[9])).toMatchObject({ stage: 'REVIEW', reviewStep: 1, nextReviewAt: null });
    await request(app).patch(path).set('Authorization', a).send({ stage: 'LEARNING' }).expect(409);
  });
  it('rate limits rapid progress writes per account without touching other accounts', async () => {
    const path = `/api/v1/learning/words/${words[10]}/progress`;
    const statuses: number[] = [];
    for (let i = 0; i < 125; i++) statuses.push((await request(app).patch(path).set('Authorization', a).send({ stage: 'INVALID' })).status);
    expect(statuses.filter(status => status === 429).length).toBeGreaterThan(0);
    expect(statuses[0]).toBe(400);
    await request(app).patch(path).set('Authorization', b).send({ stage: 'LEARNING' }).expect(409);
  }, 150000);
});

describe('topic reading', () => {
  it('reports the first page that still has a LEARNING word', async () => {
    await WordProgress.deleteMany({ userId: userA });
    const resume = async () => (await request(app).get(`/api/v1/learning/topics/${topic}?page=2&stage=REMEMBERED`).set('Authorization', a).expect(200)).body.data.resumePage;
    expect(await resume()).toBe(1);
    await WordProgress.insertMany(words.slice(0, 10).map(entryId => ({ userId: userA, topicId: topic, entryId, stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + DAY) })));
    expect(await resume()).toBe(2);
    const filtered = await request(app).get(`/api/v1/learning/topics/${topic}?stage=LEARNING`).set('Authorization', a).expect(200);
    expect(filtered.body.data.items.map((item: {studyPage: number}) => item.studyPage)).toEqual([2, 2]);
    await WordProgress.insertMany(words.slice(10).map(entryId => ({ userId: userA, topicId: topic, entryId, stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + DAY) })));
    expect(await resume()).toBeNull();
  });
  it('skips inline thumbnails only when inlineThumbs=0', async () => {
    const inline = vi.spyOn(preview, 'addInlineThumbnails');
    const lean = await request(app).get(`/api/v1/learning/topics/${topic}?inlineThumbs=0`).set('Authorization', a).expect(200);
    expect(inline).not.toHaveBeenCalled();
    expect(lean.body.data.items).toHaveLength(10);
    for (const query of ['', '?inlineThumbs=1']) {
      await request(app).get(`/api/v1/learning/topics/${topic}${query}`).set('Authorization', a).expect(200);
    }
    expect(inline).toHaveBeenCalledTimes(2);
    await request(app).get(`/api/v1/learning/topics/${topic}?inlineThumbs=2`).set('Authorization', a).expect(400);
  });

  it('accepts the generated web payload through the strict route and records concurrent retries once', async () => {
    const page = words.slice(0, 10).map((id, i) => ({
      id: String(id), word: `Từ ${i}`, stage: 'LEARNING' as const, categoryName: 'Kiểm thử',
      videoPath: `/sign-media/${i}.mp4`, imagePaths: [], definition: '', usageExample: '',
    }));
    const questions = generatePracticeQuestions(page, 'web-contract');
    expect(questions).toHaveLength(10);
    const results = summarizePracticeResults(questions.map((question, index) => ({
      entryId: question.target.id, direction: question.direction, correct: index !== 2, attempts: index === 2 ? 5 : index % 3 + 1,
    }))).payload;
    const practiceId = createPracticeId();
    const send = () => request(app).post(url()).set('Authorization', a).send({ practiceId, results }).expect(200);
    const responses = await Promise.all([send(), send()]);
    expect(responses.map(({ body }) => body.data.replayed).sort()).toEqual([false, true]);
    expect(await LearningEvent.countDocuments({ userId: userA, practiceId })).toBe(10);
  });
});
