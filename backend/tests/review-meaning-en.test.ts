import {afterAll, beforeAll, beforeEach, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {SignCollection} from '../src/models/SignCollection.model';

let app: Awaited<ReturnType<typeof createApp>>, user: Types.ObjectId, auth: string, topic: Types.ObjectId;
let entries: InstanceType<typeof DictionaryEntry>[];
const meaning = {text: 'A greeting', source: 'EDITOR', status: 'APPROVED', updatedAt: new Date('2026-12-10T00:00:00Z')};
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const res = await request(app).post('/api/v1/auth/register').send({email: 'x5-fixture@example.test', password: 'Fixture1234', displayName: 'X5 fixture'}).expect(201);
  user = new Types.ObjectId(res.body.data.user.id); auth = `Bearer ${res.body.data.tokens.accessToken}`;
});
beforeEach(async () => {
  await Promise.all([ReviewQuiz.deleteMany({}), WordProgress.deleteMany({}), TopicEnrollment.deleteMany({}),
    DictionaryEntry.deleteMany({}), Category.deleteMany({}), SignCollection.deleteMany({})]);
  topic = (await Category.create({name: 'Meaning fixture', slug: 'meaning-fixture', status: 'ACTIVE'}))._id;
  entries = await DictionaryEntry.create(Array.from({length: 4}, (_, i) => ({word: `Từ ${i}`, definition: `Nghĩa ${i}`,
    categoryId: topic, createdBy: user, status: 'PUBLISHED', videoUrl: `https://example.com/meaning-${i}.mp4`,
    ...(i < 2 ? {meaningEn: {...meaning, status: i ? 'DRAFT' : 'APPROVED', updatedBy: user}} : {})})));
  await TopicEnrollment.create({userId: user, topicId: topic});
  await WordProgress.create(entries.map(e => ({userId: user, topicId: topic, entryId: e._id, stage: 'REVIEW'})));
});
afterAll(disconnectDatabase);

it.each(['CAMERA', 'VIDEO_CHOICE', 'VIDEO_RECALL', 'COLLECTION', 'QUEUE_CHOICE', 'QUEUE_RECALL'])('snapshots sanitized meaning for %s without exposing answers early', async format => {
  let path = `/api/v1/learning/topics/${topic}/quiz`, body: Record<string, unknown> = {format};
  if (format === 'COLLECTION') {
    const collection = await SignCollection.create({userId: user, name: 'Fixture', entryIds: entries.map(e => e._id)});
    path = `/api/v1/sign-collections/${collection._id}/quiz`; body = {};
  } else if (format.startsWith('QUEUE')) {
    path = '/api/v1/learning/review/start'; body = {format: format === 'QUEUE_RECALL' ? 'RECALL' : 'VIDEO_CHOICE', minutes: 5};
  }
  const res = await request(app).post(path).set('Authorization', auth).send(body).expect(200);
  const stored = (await ReviewQuiz.findById(res.body.data._id).lean())!;
  const approved = stored.questions.find(q => q.entryId === String(entries[0]._id));
  expect(approved.meaningEn).toMatchObject({text: meaning.text, status: 'APPROVED'});
  expect(approved.meaningEn).not.toHaveProperty('updatedBy');
  expect(stored.questions.find(q => q.entryId === String(entries[1]._id)).meaningEn.status).toBe('DRAFT');
  expect(stored.questions.find(q => q.entryId === String(entries[2]._id)).meaningEn).toBeUndefined();
  if (format !== 'CAMERA') expect(JSON.stringify(res.body.data)).not.toMatch(/A greeting|meaningEn|correctOptionId/);
  if (format === 'CAMERA') return;
  const quizPath = `/api/v1/learning/quizzes/${stored._id}`;
  if (stored.kind === 'VIDEO_CHOICE') {
    await request(app).patch(`${quizPath}/answers`).set('Authorization', auth).send({answers: stored.questions.map(q => q.correctOptionId)}).expect(200);
  } else {
    for (const q of stored.questions) {
      const checked = await request(app).post(`${quizPath}/check`).set('Authorization', auth).send({entryId: q.entryId, answer: q.word}).expect(200);
      const response = checked.body.data.questions.find((row: any) => row.entryId === q.entryId).response;
      expect(response.meaningEn?.status).toBe(q.meaningEn?.status);
      if (response.meaningEn) expect(response.meaningEn).not.toHaveProperty('updatedBy');
    }
  }
  const result = (await request(app).post(`${quizPath}/submit`).set('Authorization', auth).send({}).expect(200)).body.data.result;
  expect(result.score).toBe(10);
  expect(result.items.find((row: any) => row.entryId === String(entries[0]._id)).meaningEn.text).toBe(meaning.text);
  expect(JSON.stringify(result)).not.toContain('updatedBy');
});

it('returns sanitized queue, mistakes and insights meanings and keeps legacy quiz results readable', async () => {
  const queue = (await request(app).get('/api/v1/learning/review/queue').set('Authorization', auth).expect(200)).body.data;
  expect(queue.items.find((q: any) => q.entryId === String(entries[0]._id)).meaningEn.text).toBe(meaning.text);
  expect(JSON.stringify(queue)).not.toContain('updatedBy');
  const quiz = await ReviewQuiz.create({userId: user, topicId: topic, kind: 'VIDEO_CHOICE', status: 'COMPLETED', completedAt: new Date(),
    questions: entries.map((e, i) => ({entryId: String(e._id), word: e.word, definition: e.definition, aliases: [],
      ...(i < 2 ? {meaningEn: {...meaning, status: i ? 'DRAFT' : 'APPROVED', updatedBy: user}} : {})})),
    result: {source: 'video-choice', score: 0, items: entries.map(e => ({entryId: String(e._id), word: e.word, score: 0, stage: 'REVIEW'}))}});
  for (const path of ['/api/v1/learning/mistakes', '/api/v1/learning/insights?days=7', `/api/v1/learning/quizzes/${quiz._id}`]) {
    const data = (await request(app).get(path).set('Authorization', auth).expect(200)).body.data;
    const items = data.weakWords?.items ?? data.result?.items ?? data.items;
    expect(items.find((q: any) => q.entryId === String(entries[0]._id)).meaningEn).toMatchObject({text: meaning.text, status: 'APPROVED'});
    expect(items.find((q: any) => q.entryId === String(entries[1]._id)).meaningEn.status).toBe('DRAFT');
    expect(items.find((q: any) => q.entryId === String(entries[2]._id)).meaningEn).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain('updatedBy');
  }
});
