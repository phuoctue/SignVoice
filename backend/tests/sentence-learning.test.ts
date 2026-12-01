import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry } from '../src/models';
import { WordProgress } from '../src/models/Learning.model';
import { SentenceUnit } from '../src/models/SentenceUnit.model';
import { SentenceExercise, SentenceProgress } from '../src/models/SentenceProgress.model';
import { sentenceThreshold, sentenceTopics, startSentenceExercise } from '../src/services/sentence-learning.service';
import { guestGrantBody } from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>;
let auth: string, other: string, userId: Types.ObjectId, topicId: Types.ObjectId;
let entries: Types.ObjectId[], unitId: string;
const base = '/api/v1/learning';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([SentenceUnit.init(), SentenceProgress.init(), SentenceExercise.init(), WordProgress.init()]);
  const a = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const b = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${a.body.data.tokens.accessToken}`; other = `Bearer ${b.body.data.tokens.accessToken}`;
  userId = new Types.ObjectId(a.body.data.user.id);
  const topic = await Category.create({ name: 'Câu kiểm thử', slug: `sentence-${Date.now()}`, status: 'ACTIVE' });
  topicId = topic._id;
  const words = await DictionaryEntry.create(Array.from({ length: 12 }, (_, i) => ({ word: `Từ ${i}`, definition: 'Định nghĩa kiểm thử',
    categoryId: topicId, createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.org/a.mp4' })));
  entries = words.map(w => w._id);
  const units = await SentenceUnit.create(Array.from({ length: 5 }, (_, i) => ({ topicId, order: i + 1, title: `Không được lộ nghĩa ${i}`,
    vietnameseMeaning: `Nghĩa số ${i}`, signGloss: 'Không được lộ gloss', constituentEntryIds: entries, type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED',
    status: i === 4 ? 'DRAFT_NO_MEDIA' : 'PUBLISHED', videoUrl: i === 4 ? '' : 'https://example.org/sentence.mp4', license: 'MIT' })));
  unitId = String(units[0]._id);
}, 90000);
afterAll(async () => { await disconnectDatabase(); });
describe('sentence learning', () => {
  it('uses only visible unlocked distractors and rechecks pending options after content becomes locked', async () => {
    const guest = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
    const poolUser = new Types.ObjectId(guest.body.data.user.id);
    const isolated = await Category.create({ name: 'Distractor policy', slug: 'distractor-policy', status: 'ACTIVE' });
    const words = await DictionaryEntry.create([0, 1].map(i => ({ word: `Pool ${i}`, definition: 'Pool meaning', categoryId: isolated._id,
      createdBy: poolUser, status: 'PUBLISHED', videoUrl: 'https://example.org/pool.mp4' })));
    const units = await SentenceUnit.create(Array.from({ length: 5 }, (_, i) => ({ topicId: isolated._id, order: i + 1,
      title: `Pool ${i}`, vietnameseMeaning: `Private pool meaning ${i}`, constituentEntryIds: [words[i === 0 ? 0 : 1]._id],
      type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: i === 4 ? 'DRAFT_NO_MEDIA' : 'PUBLISHED',
      videoUrl: 'https://example.org/pool-sentence.mp4', license: 'MIT' })));
    await WordProgress.create({ userId: poolUser, entryId: words[0]._id, topicId: isolated._id, stage: 'REMEMBERED' });
    const target = units[0]._id;
    const topic = await sentenceTopics(poolUser, isolated._id);
    expect(topic.units[0].locked).toBe(false);
    expect(topic.units[0].availableExerciseTypes).not.toContain('WATCH_AND_PICK_MEANING');
    await expect(startSentenceExercise(poolUser, target, 'WATCH_AND_PICK_MEANING')).rejects.toMatchObject({ code: 'INSUFFICIENT_DISTRACTORS' });
    expect(await SentenceProgress.countDocuments({ userId: poolUser, unitId: units[4]._id })).toBe(0);
    await WordProgress.create({ userId: poolUser, entryId: words[1]._id, topicId: isolated._id, stage: 'REVIEW' });
    expect((await sentenceTopics(poolUser, isolated._id)).units[0].availableExerciseTypes).toContain('WATCH_AND_PICK_MEANING');
    const exercise = await startSentenceExercise(poolUser, target, 'WATCH_AND_PICK_MEANING');
    expect(new Set(exercise.options.map(o => o.text))).toEqual(new Set(units.slice(0, 4).map(u => u.vietnameseMeaning)));
    // Withdraw a prerequisite after the exercise was issued: cached options must not leak it either.
    await DictionaryEntry.updateOne({ _id: words[1]._id }, { $set: { status: 'DRAFT' } });
    expect((await sentenceTopics(poolUser, isolated._id)).units[0].availableExerciseTypes).not.toContain('WATCH_AND_PICK_MEANING');
    await expect(startSentenceExercise(poolUser, target, 'WATCH_AND_PICK_MEANING')).rejects.toMatchObject({ code: 'INSUFFICIENT_DISTRACTORS' });
  });
  it('uses ceil(80%) and never unlocks an empty prerequisite set', () => {
    for (const [total, required] of [[11, 9], [12, 10], [13, 11]]) {
      expect(sentenceThreshold(total, required - 1)).toBe(false);
      expect(sentenceThreshold(total, required)).toBe(true);
    }
    expect(sentenceThreshold(0, 0)).toBe(false);
  });
  it('requires auth and excludes drafts/answers and locked media', async () => {
    await request(app).get(`${base}/topics/${topicId}/sentences`).expect(401);
    const response = await request(app).get(`${base}/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
    expect(response.body.data.units).toHaveLength(4);
    expect(response.body.data.units[0]).toMatchObject({ locked: true, lockReason: 'WORDS_REQUIRED', unlock: { threshold: 10 } });
    for (const key of ['vietnameseMeaning', 'signGloss', 'allowedOrderings', 'videoUrl', 'constituentEntryIds']) expect(response.body.data.units[0]).not.toHaveProperty(key);
    expect(JSON.stringify(response.body)).not.toContain('Không được lộ');
  });
  it('enforces server-side unlock and persists it across forgetting', async () => {
    await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'WATCH_AND_PICK_MEANING' }).expect(409);
    await WordProgress.create(entries.slice(0, 10).map((entryId, i) => ({ userId, entryId, topicId, stage: i === 0 ? 'REVIEW' : 'REMEMBERED' })));
    const result = await request(app).get(`${base}/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
    expect(result.body.data.summary.unlocked).toBe(4);
    expect(result.body.data.units[0].availableExerciseTypes).toEqual(['WATCH_AND_PICK_MEANING']);
    await WordProgress.updateMany({ userId }, { $set: { stage: 'LEARNING' } });
    const kept = await request(app).get(`${base}/topics/${topicId}/sentences/summary`).set('Authorization', auth).expect(200);
    expect(kept.body.data.unlocked).toBe(4);
    const foreign = await request(app).get(`${base}/topics/${topicId}/sentences/summary`).set('Authorization', other).expect(200);
    expect(foreign.body.data.unlocked).toBe(0);
  });
  it('never exposes or unlocks 25 approved drafts even with valid media and remembered constituents', async () => {
    await WordProgress.updateMany({userId}, {$set: {stage: 'REMEMBERED'}});
    const drafts = await SentenceUnit.create(Array.from({length: 25}, (_, i) => ({topicId, order: 100 + i,
      title: `DRAFT-H${i + 1}`, vietnameseMeaning: `Nghĩa bí mật draft ${i}`, signGloss: 'DRAFT_PRIVATE_GLOSS',
      constituentEntryIds: entries, type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'DRAFT_NO_MEDIA',
      videoUrl: 'https://example.org/draft.mp4', license: 'MIT'})));
    const list = await request(app).get(`${base}/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
    expect(list.body.data.units).toHaveLength(4);
    expect(list.body.data.summary).toMatchObject({total: 4, unlocked: 4});
    expect(JSON.stringify(list.body)).not.toContain('DRAFT');
    const summary = await request(app).get(`${base}/topics/${topicId}/sentences/summary`).set('Authorization', auth).expect(200);
    expect(summary.body.data.total).toBe(4);
    for (const draft of drafts) {
      await request(app).post(`${base}/sentences/${draft._id}/exercises`).set('Authorization', other).send({type: 'WATCH_AND_PICK_MEANING'}).expect(404);
    }
    expect(await SentenceProgress.countDocuments({userId, unitId: {$in: drafts.map(d => d._id)}})).toBe(0);
    await WordProgress.updateMany({userId}, {$set: {stage: 'LEARNING'}});
  });
  it('issues opaque options, validates answers, rejects other owners and counts concurrent retries once', async () => {
    const start = await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'WATCH_AND_PICK_MEANING' }).expect(201);
    const e = start.body.data;
    expect(e.options).toHaveLength(4);
    expect(e).not.toHaveProperty('correctOptionId'); expect(e).not.toHaveProperty('allowedOrderings');
    const stored = await SentenceExercise.findById(e.exerciseId).select('+correctOptionId');
    const body = { exerciseId: e.exerciseId, choiceId: stored!.correctOptionId };
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', other).send(body).expect(404);
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ ...body, choiceId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    const responses = await Promise.all([1, 2].map(() => request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send(body)));
    expect(responses.every(r => r.status === 200 && r.body.data.correct)).toBe(true);
    expect(responses.filter(r => r.body.data.replayed)).toHaveLength(1);
    const p = await SentenceProgress.findOne({ userId, unitId });
    expect(p).toMatchObject({ attempts: 1, firstTryCorrect: 1, meaningCorrect: true, reviewStep: 1 });
    const wrong = e.options.find((o: { id: string }) => o.id !== body.choiceId);
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ ...body, choiceId: wrong.id }).expect(409);
    expect(await WordProgress.countDocuments({ userId, stage: 'LEARNING' })).toBe(10);
  });
  it('rejects expired and changed-version exercises', async () => {
    await WordProgress.bulkWrite(entries.slice(0, 10).map(entryId => ({updateOne: {
      filter: {userId, entryId}, update: {$set: {topicId, stage: 'REMEMBERED'}}, upsert: true,
    }})));
    const start = () => request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'WATCH_AND_PICK_MEANING' });
    const first = (await start()).body.data;
    await SentenceExercise.updateOne({ _id: first.exerciseId }, { $set: { expiresAt: new Date(0) } });
    const expired = await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: first.exerciseId, choiceId: first.options[0].id }).expect(409);
    expect(expired.body.error.code).toBe('EXERCISE_EXPIRED');
    expect(expired.body.error.message).toContain('bắt đầu lại');
    const second = (await start()).body.data;
    await SentenceUnit.updateOne({ _id: unitId }, { $inc: { contentVersion: 1 } });
    const changed = await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: second.exerciseId, choiceId: second.options[0].id }).expect(409);
    expect(changed.body.error.code).toBe('CONTENT_CHANGED');
    expect(changed.body.error.message).toContain('tải lại');
    await SentenceUnit.updateOne({ _id: unitId }, { $set: { contentVersion: 1 } });
  });
  it('only offers ordering with an approved complete sequence and validates permutations', async () => {
    const start = () => request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'ARRANGE_SIGNS' });
    await start().expect(409);
    const valid = entries.map(String);
    await SentenceUnit.updateOne({ _id: unitId }, { $set: { orderable: true, orderReviewStatus: 'OWNER_APPROVED', allowedOrderings: [valid] } });
    const e = (await start().expect(201)).body.data;
    expect(e).not.toHaveProperty('allowedOrderings');
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: e.exerciseId, entryIds: [valid[0]] }).expect(400);
    const result = await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: e.exerciseId, entryIds: valid }).expect(200);
    expect(result.body.data.correct).toBe(true);
  });
  it('records wrong first answers without allowing correction on the same exercise', async () => {
    const e = (await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'WATCH_AND_PICK_MEANING' }).expect(201)).body.data;
    const stored = await SentenceExercise.findById(e.exerciseId).select('+correctOptionId');
    const wrong = e.options.find((o: { id: string }) => o.id !== stored!.correctOptionId);
    const before = await SentenceProgress.findOne({ userId, unitId });
    const result = await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: e.exerciseId, choiceId: wrong.id }).expect(200);
    expect(result.body.data.correct).toBe(false);
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send({ exerciseId: e.exerciseId, choiceId: stored!.correctOptionId }).expect(409);
    const after = await SentenceProgress.findOne({ userId, unitId });
    expect(after!.attempts).toBe(before!.attempts + 1);
    expect(after!.firstTryCorrect).toBe(before!.firstTryCorrect);
    expect(after!.meaningCorrect).toBe(false);
  });
  it('withholds the meaning exercise when fewer than three distinct distractors exist', async () => {
    await SentenceUnit.updateMany({ topicId, _id: { $ne: unitId } }, { $set: { status: 'ARCHIVED' } });
    const list = await request(app).get(`${base}/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
    expect(list.body.data.units[0].availableExerciseTypes).not.toContain('WATCH_AND_PICK_MEANING');
    const result = await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({ type: 'WATCH_AND_PICK_MEANING' }).expect(409);
    expect(result.body.error.code).toBe('INSUFFICIENT_DISTRACTORS');
  });
  it('never reduces denominator when a constituent disappears', async () => {
    await DictionaryEntry.updateOne({ _id: entries[0] }, { $set: { status: 'DRAFT' } });
    const result = await request(app).get(`${base}/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
    expect(result.body.data.units[0]).toMatchObject({ locked: true, lockReason: 'CONTENT_UNAVAILABLE', unlock: { required: 12 } });
  });
  it('rate limits sentence exercise and answer traffic by user', async () => {
    const responses = await Promise.all(Array.from({ length: 31 }, () => request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', other).send({})));
    expect(responses.some(r => r.status === 429)).toBe(true);
    expect(responses.every(r => r.status === 400 || r.status === 429)).toBe(true);
    await request(app).get(`${base}/topics/${topicId}/sentences/summary`).set('Authorization', auth).expect(200);
  });
});
