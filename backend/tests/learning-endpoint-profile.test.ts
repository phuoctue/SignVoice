import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import mongoose, {Types} from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {guestGrantBody} from './guest-fixture';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';

let app: Awaited<ReturnType<typeof createApp>>, auth: string, userId: Types.ObjectId;
const parents = Array.from({length: 12}, () => new Types.ObjectId());
const topics = Array.from({length: 300}, () => new Types.ObjectId());
const words = topics.flatMap(categoryId => Array.from({length: 12}, (_, i) => ({_id: new Types.ObjectId(), categoryId,
  word: `Word ${String(i).padStart(2, '0')}`, definition: `Meaning ${i}`, aliases: [], status: 'PUBLISHED',
  videoUrl: `https://example.test/video-${i}.mp4`, imageUrls: [], notes: '', createdBy: new Types.ObjectId()})));
const units = Array.from({length: 73}, (_, i) => ({_id: new Types.ObjectId(), topicId: topics[0], order: i + 1,
  title: `Sentence ${i}`, vietnameseMeaning: `Meaning of sentence ${i}`, type: 'SENTENCE', status: 'PUBLISHED',
  reviewStatus: 'OWNER_APPROVED', license: 'MIT', contentVersion: 1, constituentEntryIds: words.slice(0, 5).map(w => w._id),
  videoUrl: 'https://example.test/sentence.mp4', orderable: false, allowedOrderings: []}));
type Query = {collection: string; method: string; args: unknown[]};
let queries: Query[] | undefined;
let templateFolder: string | undefined;
let clientIp = '192.0.2.1';
beforeAll(async () => {
  const started = performance.now();
  await connectDatabase(); app = await createApp();
  // Give auxiliary actors distinct real-client addresses, including on the pre-fix IP limiter baseline.
  app.set('trust proxy', 'loopback');
  console.log('V47_STARTUP_MS', Math.round(performance.now() - started));
  await Promise.all([Category.init(), DictionaryEntry.init(), TopicEnrollment.init(), WordProgress.init(), SentenceUnit.init(), SentenceProgress.init(), ReviewQuiz.init(), PracticeSession.init(), LearningEvent.init()]);
  const guest = await request(app).post('/api/v1/auth/guest').set('X-Forwarded-For', clientIp).send(guestGrantBody()).expect(201);
  auth = `Bearer ${guest.body.data.tokens.accessToken}`; userId = new Types.ObjectId(guest.body.data.user.id);
  await Category.collection.insertMany([...parents.map((_id, i) => ({_id, name: `Parent ${i}`, slug: `profile-parent-${i}`, status: 'ACTIVE', sortOrder: i})),
    ...topics.map((_id, i) => ({_id, name: `Topic ${i}`, slug: `profile-topic-${i}`, parentId: parents[i % 12], status: 'ACTIVE', sortOrder: i + 12}))]);
  await DictionaryEntry.collection.insertMany(words);
  await TopicEnrollment.create(topics.slice(0, 17).map(topicId => ({userId, topicId})));
  await WordProgress.create(words.slice(0, 200).map((w, i) => ({userId, topicId: w.categoryId, entryId: w._id,
    stage: i < 5 ? 'REMEMBERED' : i % 2 ? 'REVIEW' : 'LEARNING', nextReviewAt: i < 5 ? new Date(Date.now() + 86400000) : new Date(0)})));
  await SentenceUnit.collection.insertMany(units);
  await LearningEvent.collection.insertMany(Array.from({length: 1200}, (_, i) => ({userId, topicId: topics[0],
    entryId: words[i % 12]._id, kind: 'PRACTICE', score: i % 2, topicName: 'Profile topic', createdAt: new Date(Date.now() - 120000 + i)})));
  await SentenceProgress.create(units.map(u => ({userId, unitId: u._id, contentVersion: 1, unlockedAt: new Date(),
    firstTryCorrect: 1, attempts: 1, stage: 'REVIEW', nextReviewAt: new Date(0)})));
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('isolated provider offline')));
  mongoose.set('debug', (collection: string, method: string, ...args: unknown[]) => queries?.push({collection, method, args}));
}, 90000);
afterAll(async () => {mongoose.set('debug', false); vi.unstubAllGlobals(); vi.unstubAllEnvs(); await disconnectDatabase();
  if (templateFolder) await rm(templateFolder, {recursive: true, force: true});});

// Explain actual captured read shapes without transaction/session options or credentials.
async function explain(q: Query) {
  const collection = mongoose.connection.db!.collection(q.collection);
  const options = (q.args[1] || {}) as Record<string, never>;
  const filter = q.args[0] as Record<string, never>;
  let plan: unknown;
  if (q.method === 'aggregate') plan = await collection.aggregate(q.args[0] as never[]).explain('executionStats');
  else if (q.method === 'find' || q.method === 'findOne') {
    let cursor = collection.find(filter, {projection: options.projection, sort: options.sort});
    if (options.skip) cursor = cursor.skip(options.skip);
    if (q.method === 'findOne' || options.limit) cursor = cursor.limit(options.limit || 1);
    plan = await cursor.explain('executionStats');
  } else if (q.method === 'countDocuments') plan = await collection.aggregate([{$match: filter}, {$count: 'total'}]).explain('executionStats');
  else return;
  const indexes = new Set<string>(), scans = new Set<string>(), stages = new Set<string>();
  const lookups: Record<string, unknown>[] = [];
  let documents = 0, keys = 0;
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return;
    const n = node as Record<string, unknown>;
    if (typeof n.indexName === 'string') indexes.add(n.indexName);
    if (typeof n.stage === 'string') stages.add(n.stage);
    if (n.$lookup) lookups.push({from: (n.$lookup as {from: string}).from, indexes: n.indexesUsed,
      documents: n.totalDocsExamined, keys: n.totalKeysExamined, scans: n.collectionScans});
    if (n.stage === 'COLLSCAN') scans.add(q.collection);
    if (Array.isArray(n.indexesUsed)) for (const name of n.indexesUsed) indexes.add(String(name));
    if (typeof n.totalDocsExamined === 'number') documents = Math.max(documents, n.totalDocsExamined);
    if (typeof n.totalKeysExamined === 'number') keys = Math.max(keys, n.totalKeysExamined);
    for (const [key, value] of Object.entries(n)) if (key !== 'rejectedPlans' && key !== 'allPlansExecution') visit(value);
  }
  visit(plan);
  return {collection: q.collection, method: q.method, indexes: [...indexes], scans: [...scans], stages: [...stages], lookups, documents, keys};
}
it('profiles realistic learning HTTP flows and bounds sentence batch query growth', async () => {
  const base = '/api/v1/learning', topic = `${base}/topics/${topics[0]}`;
  const results: Record<string, unknown>[] = [];
  async function measure(name: string, run: () => PromiseLike<request.Response>, samples = 10, setup?: () => Promise<void>) {
    const times: number[] = [], counts: number[] = [];
    let captured: Query[] = [];
    for (let i = 0; i < samples; i++) {
      await setup?.(); queries = [];
      const started = performance.now(), response = await run();
      times.push(performance.now() - started); counts.push(queries.length);
      if (!i || i === samples - 1) captured.push(...queries);
      queries = undefined;
      expect(response.status, `${name}: ${JSON.stringify(response.body)}`).toBe(200);
    }
    const seen = new Set<string>(), plans = [];
    for (const q of captured) {
      const signature = JSON.stringify([q.collection, q.method, q.args[0]]);
      if (seen.has(signature)) continue;
      seen.add(signature);
      const plan = await explain(q); if (plan) plans.push(plan);
    }
    times.sort((a, b) => a - b);
    const result = {name, samples, p50: +times[Math.ceil(samples * .5) - 1].toFixed(2), p95: +times[Math.ceil(samples * .95) - 1].toFixed(2),
      queryMin: Math.min(...counts), queryMax: Math.max(...counts), plans};
    results.push(result); return result;
  }
  const get = (url: string) => request(app).get(url).set('Authorization', auth).set('X-Forwarded-For', clientIp);
  const post = (url: string, body = {}) => request(app).post(url).set('Authorization', auth).set('X-Forwarded-For', clientIp).send(body);
  await measure('categories tree', () => get('/api/v1/categories'));
  await measure('parent page', () => get('/api/v1/categories/profile-parent-0'));
  await measure('sub-topic page', () => get('/api/v1/categories/profile-topic-0'));
  await measure('topics explore', () => get(`${base}/topics`));
  await measure('topic words + camera gates', () => get(`${topic}?inlineThumbs=0`));
  await measure('dang-hoc', () => get(`${base}/progress`));
  await measure('progress summary', () => get(`${base}/progress/summary?parentId=${parents[0]}`));
  await measure('review summary', () => get(`${base}/progress?stage=REVIEW`));
  await measure('review due words', () => get(`${topic}?stage=REVIEW&inlineThumbs=0`));
  const sentence = await measure('sentence units 73', () => get(`${topic}/sentences`));
  await measure('sentence topic summary', () => get(`${topic}/sentences/summary`));
  await measure('sentence review due', () => get(`${base}/sentences/review-due`));
  await measure('practice start cold', () => post(`${topic}/practice-sessions`, {page: 1, review: false}), 3,
    async () => {await PracticeSession.deleteMany({userId});});
  await measure('practice start review history', () => post(`${topic}/practice-sessions`, {page: 1, review: true}), 3,
    async () => {await PracticeSession.deleteMany({userId});});
  const saved = (await PracticeSession.findOne({userId}))!;
  const q = saved.questions.find(q => q.direction !== 'CAMERA')!;
  await measure('practice answer cold', () => post(`${base}/practice-sessions/${saved._id}/answers`, {
    questionId: q.questionId, optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1}), 3,
    async () => {await PracticeSession.updateOne({_id: saved._id}, {$set: {questions: saved.questions, firstAttemptCorrectByEntry: {}}});});
  await measure('practice complete ten promotions', () => post(`${base}/practice-sessions/${saved._id}/complete`, {skipRemaining: true}), 3,
    async () => {
      await LearningEvent.deleteMany({userId, practiceId: `session:${saved._id}`});
      await WordProgress.updateMany({userId, entryId: {$in: saved.questions.map(q => q.targetEntryId)}}, {$set: {stage: 'LEARNING', reviewedAt: null, nextReviewAt: null}});
      const questions = saved.questions.map(q => ({...JSON.parse(JSON.stringify(q)), attempts: [{optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, correct: true, remaining: 0}]}));
      await PracticeSession.updateOne({_id: saved._id}, {$set: {status: 'OPEN', completion: null, questions}});
    });
  let attempt = 0;
  const cameraCooldown = () => LearningEvent.collection.updateMany({userId, kind: 'CAMERA'}, {$set: {createdAt: new Date(Date.now() - 2001)}}).then(() => {});
  await measure('camera bypass missing template', () => post(`${topic}/camera-attempts`, {attemptId: `profile_camera_${++attempt}`, entryId: String(words[0]._id),
    score: 0, quality: 0, templateVersion: '1', scorerVersion: 'landmark-dtw-v1', durationMs: 0, outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE'}), 3, cameraCooldown);
  await measure('quiz start cold', () => post(`${topic}/quiz`, {format: 'CAMERA'}), 3, async () => {
    await ReviewQuiz.deleteMany({userId});
    await WordProgress.updateMany({userId, topicId: topics[0]}, {$set: {stage: 'REVIEW', reviewedAt: null, nextReviewAt: new Date(0)}});
  });
  const quiz = (await ReviewQuiz.findOne({userId, status: 'DRAFT'}))!;
  await measure('quiz resume', () => get(`${base}/quizzes/${quiz._id}`));
  await ReviewQuiz.updateOne({_id: quiz._id}, {$set: {captures: quiz.questions.map((q: {entryId: string; word: string}) => ({entryId: q.entryId, recognizedLabel: q.word}))}});
  await measure('quiz submit cold', () => post(`${base}/quizzes/${quiz._id}/submit`), 3, async () => {
    await ReviewQuiz.updateOne({_id: quiz._id}, {$set: {status: 'DRAFT', result: null, gradingToken: '', gradingUntil: null, completedAt: null}});
    await LearningEvent.deleteMany({userId, quizId: quiz._id, kind: 'QUIZ_REVIEWED'});
    await WordProgress.updateMany({userId, topicId: topics[0]}, {$set: {stage: 'REVIEW', reviewedAt: null, nextReviewAt: new Date(0)}});
  });
  await measure('coach static fallback', () => post(`${base}/coach`), 3);
  await measure('analysis static fallback', () => post(`${base}/analysis`), 3);
  const originalAuth = auth, originalUser = userId;
  for (const format of ['VIDEO_CHOICE', 'VIDEO_RECALL'] as const) {
    clientIp = format === 'VIDEO_CHOICE' ? '192.0.2.2' : '192.0.2.3';
    const guest = await request(app).post('/api/v1/auth/guest').set('X-Forwarded-For', clientIp).send(guestGrantBody()).expect(201);
    auth = `Bearer ${guest.body.data.tokens.accessToken}`; userId = new Types.ObjectId(guest.body.data.user.id);
    await TopicEnrollment.create({userId, topicId: topics[0]});
    await WordProgress.create(words.slice(0, 12).map(w => ({userId, topicId: topics[0], entryId: w._id, stage: 'REVIEW'})));
    await measure(`${format} start cold`, () => post(`${topic}/quiz`, {format}), 3, async () => {await ReviewQuiz.deleteMany({userId});});
    const quiz = (await ReviewQuiz.findOne({userId, status: 'DRAFT'}))!;
    await measure(`${format} resume`, () => get(`${base}/quizzes/${quiz._id}`));
    await measure(`${format} submit cold`, () => post(`${base}/quizzes/${quiz._id}/submit`), 3, async () => {
      await ReviewQuiz.updateOne({_id: quiz._id}, {$set: {status: 'DRAFT', result: null, gradingToken: '', gradingUntil: null, completedAt: null,
        answers: quiz.questions.map(q => format === 'VIDEO_CHOICE' ? q.correctOptionId : q.word),
        recallResponses: format === 'VIDEO_RECALL' ? quiz.questions.map(q => ({entryId: q.entryId, answer: q.word, match: 'EXACT', usedHint: false, assessment: null})) : []}});
      await LearningEvent.deleteMany({userId, quizId: quiz._id, kind: 'QUIZ_REVIEWED'});
      await WordProgress.updateMany({userId, topicId: topics[0]}, {$set: {stage: 'REVIEW', reviewedAt: null, nextReviewAt: new Date(0)}});
    });
  }
  templateFolder = await mkdtemp(path.join(tmpdir(), 'v47-profile-template-'));
  vi.stubEnv('CAMERA_TEMPLATE_DIR', templateFolder);
  const mediaId = createHash('sha256').update('v47-profile-ready').digest('hex');
  const bytes = JSON.stringify({version: 1, mediaId, fixturePayload: 'a'.repeat(5000)});
  await writeFile(path.join(templateFolder, `${mediaId}.json`), bytes);
  await writeFile(path.join(templateFolder, 'manifest.json'), JSON.stringify({version: 1, media: {[mediaId]: {status: 'READY', processed: true,
    templateFile: `${mediaId}.json`, templateSha256: createHash('sha256').update(bytes).digest('hex')}}}));
  await DictionaryEntry.updateOne({_id: words[0]._id}, {$set: {videoUrl: `https://zz-last.example/sign-media/${mediaId}.mp4`}});
  let readyAttempt = 0;
  await measure('camera READY attempt', () => post(`${topic}/camera-attempts`, {attemptId: `profile_ready_${++readyAttempt}`, entryId: String(words[0]._id),
    score: .9, quality: .9, templateVersion: '1', scorerVersion: 'landmark-dtw-v1', durationMs: 4000, outcome: 'PASS'}), 3, cameraCooldown);
  await measure('public template old origin', () => get(`/sign-media/tpl/${mediaId}.json`));
  auth = originalAuth; userId = originalUser; clientIp = '192.0.2.1';
  console.log('V47_ENDPOINT_PROFILE', JSON.stringify({fixture: {topics: 312, words: 3600, sentenceUnits: 73, enrolledWords: 200}, results}));
  expect(sentence.queryMax).toBeLessThanOrEqual(25);
  // Performance indexes are optional: preserve startup/readiness and reads before owner provisioning.
  for (const [model, name] of [
    [Category, 'status_1_sortOrder_1__id_1'], [Category, 'parentId_1_status_1_sortOrder_1__id_1'],
    [DictionaryEntry, 'categoryId_1_status_1_word_1__id_1'], [LearningEvent, 'userId_1_entryId_1_topicId_1_kind_1_createdAt_-1__id_-1'],
  ] as const) {
    if ((await model.collection.indexes()).some(index => index.name === name)) await model.collection.dropIndex(name);
  }
  const withoutPerformanceIndexes = await createApp();
  await request(withoutPerformanceIndexes).get('/health/ready').expect(200);
  await request(withoutPerformanceIndexes).get(`${topic}?inlineThumbs=0`).set('Authorization', auth).expect(200);
}, 700000);
