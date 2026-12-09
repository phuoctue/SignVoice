import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry } from '../src/models';
import { TopicEnrollment, WordProgress } from '../src/models/Learning.model';
import { LearningEvent } from '../src/models/LearningEvent.model';
import { PracticeSession } from '../src/models/PracticeSession.model';
import { answerPracticeSession, completePracticeSession, getPracticeSession, startPracticeSession } from '../src/services/practice-session.service';
import { guestGrantBody } from './guest-fixture';
import { clearOwnedData, userTransaction } from '../src/services/user-data.service';
import {recordCameraAttempt} from '../src/services/camera-practice.service';

let app: Awaited<ReturnType<typeof createApp>>;
let user: Types.ObjectId, other: Types.ObjectId, topic: Types.ObjectId, auth: string;
const ids: Types.ObjectId[] = [];
const base = '/api/v1/learning/practice-sessions/';
const createUrl = () => `/api/v1/learning/topics/${topic}/practice-sessions`;
const start = (page = 1, review = true) => startPracticeSession(user, topic, { page, review });
async function stored(id: string) { return (await PracticeSession.findById(id))!; }
async function answerAll(id: string) {
  const saved = await stored(id);
  for (const q of saved.questions) await answerPracticeSession(user, new Types.ObjectId(id), {
    questionId: q.questionId, optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1,
  });
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([PracticeSession.init(), TopicEnrollment.init(), WordProgress.init(), LearningEvent.init()]);
  const first = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const second = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${first.body.data.tokens.accessToken}`;
  user = new Types.ObjectId(first.body.data.user.id); other = new Types.ObjectId(second.body.data.user.id);
  topic = (await Category.create({ name: 'Server practice', slug: 'server-practice', status: 'ACTIVE' }))._id;
  for (let index = 0; index < 13; index++) ids.push((await DictionaryEntry.create({
    word: `Word ${String(index).padStart(2, '0')}`, definition: 'Fixture definition', categoryId: topic,
    createdBy: user, status: 'PUBLISHED', videoUrl: `https://example.com/${index}.mp4`,
    thumbnailUrl: `https://example.com/${index}.jpg`, notes: index % 2 ? 'VieSign-10K private notes' : 'QIPEDC private notes',
  }))._id);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await PracticeSession.deleteMany({}); await WordProgress.deleteMany({}); await LearningEvent.deleteMany({});
  await TopicEnrollment.updateOne({ userId: user, topicId: topic }, { $set: { userId: user, topicId: topic } }, { upsert: true });
});
afterAll(async () => { await disconnectDatabase(); });

describe('server issued practice sessions', () => {
  it('bounds a late-page session to the latest 60 words and resumes its full bounded snapshot', async () => {
    const extras = await DictionaryEntry.insertMany(Array.from({length: 87}, (_, i) => ({
      word: `Word ${String(i + 13).padStart(2, '0')}`, definition: 'Bounded fixture', categoryId: topic,
      createdBy: user, status: 'PUBLISHED', videoUrl: `https://example.com/${i + 13}.mp4`,
    })));
    try {
      const result = await start(5, false);
      const saved = await stored(result.sessionId);
      expect(new Set(saved.questions.map(q => String(q.targetEntryId))).size).toBe(60);
      expect(saved.questions.length).toBeLessThanOrEqual(120);
      expect((await start(5, false)).sessionId).toBe(result.sessionId);
      expect((await getPracticeSession(user, saved._id)).sessionId).toBe(result.sessionId);
      expect(saved.questions.some(q => String(q.targetEntryId) === String(extras.at(-1)!._id))).toBe(true);
    } finally {await DictionaryEntry.deleteMany({_id: {$in: extras.map(row => row._id)}});}
  });
  it('resumes one OPEN session under concurrent creation and never serializes answer keys or raw source', async () => {
    const [a, b] = await Promise.all([start(), start()]);
    expect(a.sessionId).toBe(b.sessionId);
    expect(await PracticeSession.countDocuments({ status: 'OPEN' })).toBe(1);
    expect(a.questions).toHaveLength(13);
    const serialized = JSON.stringify(a);
    for (const field of ['targetEntryId', 'entryId', 'correctIndex', 'private notes', 'correctOptionId']) expect(serialized).not.toContain(field);
    for (const q of a.questions) {
      expect(q.options).toHaveLength(4);
      expect(q.options.every(o => !ids.some(id => o.optionId.includes(String(id))))).toBe(true);
      if (q.direction === 'WORD_TO_VIDEO') expect(q.options.every(o => !('label' in o))).toBe(true);
      else expect(q.prompt).not.toHaveProperty('label');
    }
  });
  it('owner scopes every operation, checks enrollment and rejects unavailable pages', async () => {
    const s = await start(); const id = new Types.ObjectId(s.sessionId);
    for (const call of [() => getPracticeSession(other, id), () => answerPracticeSession(other, id, { questionId: s.questions[0].questionId, optionId: s.questions[0].options[0].optionId, attempt: 1 }), () => completePracticeSession(other, id, true)]) {
      await expect(call()).rejects.toMatchObject({ statusCode: 404, code: 'PRACTICE_SESSION_NOT_FOUND' });
    }
    await expect(startPracticeSession(other, topic, { page: 1 })).rejects.toMatchObject({ code: 'NOT_ENROLLED' });
    await expect(start(3)).rejects.toMatchObject({ code: 'PRACTICE_PAGE_NOT_FOUND' });
  });
  it('grades on the server, replays each attempt exactly and serializes racing different submissions', async () => {
    const s = await start(), id = new Types.ObjectId(s.sessionId), saved = await stored(s.sessionId), q = saved.questions[0];
    const correct = q.options.find(o => String(o.entryId) === String(q.targetEntryId))!;
    const wrong = q.options.find(o => o.optionId !== correct.optionId)!;
    const body = { questionId: q.questionId, optionId: wrong.optionId, attempt: 1 };
    const [a, b] = await Promise.all([answerPracticeSession(user, id, body), answerPracticeSession(user, id, body)]);
    expect(a).toEqual(b); expect(a).toMatchObject({ correct: false, attempts: 1, requeue: true, remaining: 13 });
    expect(a).not.toHaveProperty('correctOptionId');
    await expect(answerPracticeSession(user, id, { ...body, optionId: correct.optionId })).rejects.toMatchObject({ code: 'PRACTICE_ATTEMPT_CONFLICT' });
    await expect(answerPracticeSession(user, id, { ...body, optionId: 'outside' })).rejects.toMatchObject({ code: 'INVALID_PRACTICE_OPTION' });
    await expect(answerPracticeSession(user, id, { ...body, attempt: 3 })).rejects.toMatchObject({ code: 'PRACTICE_ATTEMPT_CONFLICT' });
    const racing = await Promise.allSettled([answerPracticeSession(user, id, { ...body, attempt: 2 }), answerPracticeSession(user, id, { ...body, optionId: correct.optionId, attempt: 2 })]);
    expect(racing.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await stored(s.sessionId)).questions[0].attempts).toHaveLength(2);
    const resumed = await getPracticeSession(user, id);
    expect(resumed.questions[0].attempts).toBe(2);
    expect((await stored(s.sessionId)).firstAttemptCorrectByEntry.get(String(q.targetEntryId))).toBe(false);
  });
  it('caps attempts at five and only reveals the answer after correct or exhaustion', async () => {
    const s = await start(), id = new Types.ObjectId(s.sessionId), q = (await stored(s.sessionId)).questions[0];
    const correct = q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId;
    const optionId = q.options.find(o => o.optionId !== correct)!.optionId;
    for (let attempt = 1; attempt <= 5; attempt++) {
      const result = await answerPracticeSession(user, id, { questionId: q.questionId, optionId, attempt });
      if (attempt < 5) expect(result).not.toHaveProperty('correctOptionId');
      else expect(result).toMatchObject({ correctOptionId: correct, requeue: false, attempts: 5 });
    }
    expect((await getPracticeSession(user, id)).questions[0]).toMatchObject({ exhausted: true, correctOptionId: correct });
    await expect(answerPracticeSession(user, id, { questionId: q.questionId, optionId: correct, attempt: 5 })).rejects.toMatchObject({ statusCode: 409 });
    await expect(completePracticeSession(user, id)).rejects.toMatchObject({ code: 'PRACTICE_INCOMPLETE' });
  });
  it('expires after two hours, persists EXPIRED and creates a fresh open session', async () => {
    const s = await start(), id = new Types.ObjectId(s.sessionId);
    await PracticeSession.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    await expect(getPracticeSession(user, id)).rejects.toMatchObject({ statusCode: 410 });
    await expect(answerPracticeSession(user, id, { questionId: s.questions[0].questionId, optionId: s.questions[0].options[0].optionId, attempt: 1 })).rejects.toMatchObject({ statusCode: 410 });
    await expect(completePracticeSession(user, id, true)).rejects.toMatchObject({ statusCode: 410 });
    expect((await stored(s.sessionId)).status).toBe('EXPIRED');
    expect((await start()).sessionId).not.toBe(s.sessionId);
    expect(await LearningEvent.countDocuments({})).toBe(0);
  });
  it('completes transactionally once, preserves REVIEW/due/remembered stages and stores stable replay', async () => {
    const due = new Date(Date.now() - 86400000), future = new Date(Date.now() + 86400000);
    await WordProgress.insertMany([
      { userId: user, topicId: topic, entryId: ids[0], stage: 'REVIEW', reviewStep: 2 },
      { userId: user, topicId: topic, entryId: ids[1], stage: 'REMEMBERED', nextReviewAt: due, reviewStep: 3 },
      { userId: user, topicId: topic, entryId: ids[2], stage: 'REMEMBERED', nextReviewAt: future, reviewStep: 4 },
    ]);
    const s = await start(), id = new Types.ObjectId(s.sessionId); await answerAll(s.sessionId);
    const [a, b] = await Promise.all([completePracticeSession(user, id), completePracticeSession(user, id)]);
    expect(a).toEqual(b); expect(a.summary).toEqual({ score: 13, total: 13 });
    expect(a.updated.filter(u => u.promoted)).toHaveLength(10);
    expect(await LearningEvent.countDocuments({ userId: user, practiceId: `session:${id}` })).toBe(13);
    const records = await WordProgress.find({ userId: user }).sort({ entryId: 1 }).lean();
    expect(records.find(p => String(p.entryId) === String(ids[0]))).toMatchObject({ stage: 'REVIEW', reviewStep: 2 });
    expect(records.find(p => String(p.entryId) === String(ids[1]))).toMatchObject({ stage: 'REMEMBERED', nextReviewAt: due, reviewStep: 3 });
    expect(records.find(p => String(p.entryId) === String(ids[2]))).toMatchObject({ nextReviewAt: future, reviewStep: 4 });
    expect(records.find(p => String(p.entryId) === String(ids[3]))).toMatchObject({ stage: 'REMEMBERED', reviewStep: 1 });
    expect(Math.round((+records.find(p => String(p.entryId) === String(ids[3]))!.nextReviewAt! - Date.now()) / 86400000)).toBe(3);
    await PracticeSession.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });
    expect(await completePracticeSession(user, id)).toEqual(a);
    await expect(answerPracticeSession(user, id, { questionId: s.questions[0].questionId, optionId: s.questions[0].options[0].optionId, attempt: 1 })).rejects.toMatchObject({ code: 'PRACTICE_SESSION_COMPLETED' });
  });
  it('skip never promotes unattempted or retried words, aggregates both directions, and rolls back failed completion', async () => {
    const s = await start(), id = new Types.ObjectId(s.sessionId), saved = await stored(s.sessionId), q = saved.questions[0];
    const correct = q.options.find(o => String(o.entryId) === String(q.targetEntryId))!;
    const wrong = q.options.find(o => o.optionId !== correct.optionId)!;
    await answerPracticeSession(user, id, { questionId: q.questionId, optionId: wrong.optionId, attempt: 1 });
    await answerPracticeSession(user, id, { questionId: q.questionId, optionId: correct.optionId, attempt: 2 });
    const original = LearningEvent.insertMany;
    vi.spyOn(LearningEvent, 'insertMany').mockRejectedValueOnce(new Error('fixture failure'));
    await expect(completePracticeSession(user, id, true)).rejects.toThrow('fixture failure');
    expect((await stored(s.sessionId)).status).toBe('OPEN'); expect(await WordProgress.countDocuments({})).toBe(0);
    vi.mocked(LearningEvent.insertMany).mockRestore(); expect(LearningEvent.insertMany).toBe(original);
    const done = await completePracticeSession(user, id, true);
    expect(done.summary).toEqual({ score: 0, total: 13 }); expect(done.updated.every(u => !u.promoted)).toBe(true);
  });
  it('V102 expires an old ten-word snapshot on resume and recreates full coverage', async () => {
    const id = (await start()).sessionId;
    const saved = await stored(id);
    await PracticeSession.updateOne({_id: saved._id}, {$set: {questions: saved.questions.slice(0, 10)}});
    await expect(getPracticeSession(user, saved._id)).rejects.toMatchObject({statusCode: 410});
    const fresh = await start();
    expect(fresh.sessionId).not.toBe(id); expect(fresh.questions).toHaveLength(13);
    await PracticeSession.updateOne({_id: fresh.sessionId}, {$set: {questions: saved.questions.slice(0, 10)}});
    expect((await start()).questions).toHaveLength(13);
  });
  it('V102 covers all thirteen words and fails closed if even the thirteenth has no video', async () => {
    const saved = await stored((await start()).sessionId);
    expect(new Set(saved.questions.map(q => String(q.targetEntryId)))).toEqual(new Set(ids.map(String)));
    await DictionaryEntry.updateOne({ _id: ids[12] }, { $set: { videoUrl: '' } });
    await PracticeSession.deleteMany({});
    await expect(start()).rejects.toMatchObject({ code: 'PRACTICE_UNAVAILABLE' });
    await DictionaryEntry.updateOne({ _id: ids[12] }, { $set: { videoUrl: 'https://example.com/12.mp4' } });
  });
  it('requires all directions of a word to pass on first attempt', async () => {
    const s = await start(), id = new Types.ObjectId(s.sessionId), saved = await stored(s.sessionId);
    const q = (await PracticeSession.findById(saved._id).lean())!.questions[0];
    const { randomUUID } = await import('node:crypto');
    await PracticeSession.updateOne({ _id: id }, { $push: { questions: { ...q, questionId: randomUUID(), direction: q.direction === 'WORD_TO_VIDEO' ? 'VIDEO_TO_MEANING' : 'WORD_TO_VIDEO' } } });
    await answerPracticeSession(user, id, { questionId: q.questionId, optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1 });
    const result = await completePracticeSession(user, id, true);
    expect(result.summary).toEqual({ score: 0, total: 13 });
    expect(result.updated.find(u => u.entryId === String(q.targetEntryId))!.promoted).toBe(false);
  });
  it('V102 final-page practice covers all 23 words across completed pages, even without optional review', async () => {
    const extra = await DictionaryEntry.create(Array.from({length: 10}, (_, i) => ({
      word: `Word ${i + 13}`, definition: 'Fixture definition', categoryId: topic,
      createdBy: user, status: 'PUBLISHED', videoUrl: `https://example.com/${i + 13}.mp4`,
    })));
    try {
      const {topicWords} = await import('../src/services/learning.service');
      const first = await topicWords(user, topic, 1, undefined, {inlineThumbs: false});
      const last = await topicWords(user, topic, 2, undefined, {inlineThumbs: false});
      expect(first.pagination).toMatchObject({pageSize: 20, pages: 2, total: 23});
      expect(first.items).toHaveLength(20); expect(last.items).toHaveLength(3);
      expect(last.items.every(w => w.studyPage === 2)).toBe(true);
      expect(last.items.every(w => w.unlocked === false)).toBe(true);
      // The UI records NO_TEMPLATE receipts when finishing these quiz-only lessons, before final-page practice.
      for (const [index, word] of [...first.items, ...last.items].entries()) {
        await recordCameraAttempt(user, topic, {attemptId: `v102_no_template_${index}`, entryId: String(word._id),
          score: 0, quality: 0, reasons: [], templateVersion: 'none', scorerVersion: 'landmark-dtw-v1', durationMs: 0,
          outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE'});
      }
      expect(await WordProgress.countDocuments({userId: user, stage: 'REMEMBERED'})).toBe(0);
      const unlocked = await topicWords(user, topic, 2, undefined, {inlineThumbs: false});
      expect(unlocked.items.every(w => w.unlocked === true)).toBe(true);
      const saved = await stored((await start(2, false)).sessionId);
      expect(new Set(saved.questions.map(q => String(q.targetEntryId)))).toEqual(new Set([...ids, ...extra.map(e => e._id)].map(String)));
      await answerAll(String(saved._id));
      expect((await completePracticeSession(user, saved._id)).summary).toEqual({score: 23, total: 23});
    } finally {
      await DictionaryEntry.deleteMany({_id: {$in: extra.map(e => e._id)}});
    }
  });
  it('invalidates owned sessions on data reset so old completion cannot restore cleared progress', async () => {
    const s = await start();
    await userTransaction(user, session => clearOwnedData(user, session));
    expect(await PracticeSession.countDocuments({ userId: user })).toBe(0);
    await expect(completePracticeSession(user, new Types.ObjectId(s.sessionId), true)).rejects.toMatchObject({ code: 'PRACTICE_SESSION_NOT_FOUND' });
  });
  it('exposes strict authenticated routes with no-store, enforces attempts and documents legacy deprecation', async () => {
    await request(app).post(createUrl()).send({ page: 1 }).expect(401);
    for (const body of [{}, { page: '1' }, { page: 0 }, { page: 1, review: 'yes' }, { page: 1, seedSalt: 'x'.repeat(33) }, { page: 1, answers: [] }]) await request(app).post(createUrl()).set('Authorization', auth).send(body).expect(400);
    const response = await request(app).post(createUrl()).set('Authorization', auth).send({ page: 1 }).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const s = response.body.data;
    await request(app).get(base + s.sessionId).set('Authorization', auth).expect(200);
    await request(app).post(base + s.sessionId + '/answers').set('Authorization', auth).send({ questionId: s.questions[0].questionId, optionId: s.questions[0].options[0].optionId }).expect(400);
    await request(app).post(base + s.sessionId + '/answers').set('Authorization', auth).send({ questionId: s.questions[0].questionId, optionId: s.questions[0].options[0].optionId, attempt: 1, correct: true }).expect(400);
    await request(app).post(base + s.sessionId + '/complete').set('Authorization', auth).send({}).expect(409);
    await request(app).post(base + s.sessionId + '/complete').set('Authorization', auth).send({ skipRemaining: true }).expect(200);
    const { readFileSync } = await import('node:fs'); const { parse } = await import('yaml');
    const spec = parse(readFileSync('docs/openapi.yaml', 'utf8'));
    expect(spec.paths['/api/v1/learning/topics/{id}/practice-results'].post.deprecated).toBe(true);
    for (const path of ['/api/v1/learning/topics/{id}/practice-sessions', '/api/v1/learning/practice-sessions/{id}', '/api/v1/learning/practice-sessions/{id}/answers', '/api/v1/learning/practice-sessions/{id}/complete']) expect(spec.paths[path]).toBeDefined();
  });
  it('limits creation to twenty requests per account per minute including resume', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await request(app).post(createUrl()).set('Authorization', auth).send({ page: 1 })).status);
    expect(statuses).toContain(200); expect(statuses.at(-1)).toBe(429);
  });
});
