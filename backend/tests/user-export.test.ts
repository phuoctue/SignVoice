import {beforeAll, afterAll, afterEach, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {get} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {Writable} from 'node:stream';
import type {Response} from 'express';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {SentenceProgress, SentenceExercise} from '../src/models/SentenceProgress.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {TopicEnrollment} from '../src/models/Learning.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {Conversation} from '../src/models/Conversation.model';
import {Favorite} from '../src/models/Favorite.model';
import {User} from '../src/models/User.model';
import {streamUserExport} from '../src/services/user-export.service';

let app: Awaited<ReturnType<typeof createApp>>, token: string, owner: Types.ObjectId;
const unitId = new Types.ObjectId(), topicId = new Types.ObjectId(), entryId = new Types.ObjectId();
beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
  const account = await request(app).post('/api/v1/auth/register').send({email: 'export-n9@example.com', password: 'ExportTest2026!', displayName: 'Export QA'}).expect(201);
  token = `Bearer ${account.body.data.tokens.accessToken}`;
  owner = new Types.ObjectId(account.body.data.user.id);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { await disconnectDatabase(); });
const download = () => request(app).get('/api/v1/users/data/export').set('Authorization', token);

it('exports owned sentence progress and retained receipts without answer keys or foreign data, keeping the old JSON envelope', async () => {
  const now = new Date(), future = new Date(Date.now() + 86400000);
  await SentenceProgress.create([{userId: owner, unitId, contentVersion: 1, unlockedAt: now, attempts: 2},
    {userId: new Types.ObjectId(), unitId, contentVersion: 1, unlockedAt: now}]);
  await SentenceExercise.create([
    {userId: owner, unitId, contentVersion: 1, type: 'WATCH_AND_PICK_MEANING', options: [{id: 'secret-option', text: 'hidden meaning'}], correctOptionId: 'secret-option', allowedOrderings: [['hidden-order']], expiresAt: future, purgeAt: future, submission: 'my-answer', correct: false, answeredAt: now},
    {userId: owner, unitId, contentVersion: 1, type: 'ARRANGE_SIGNS', expiresAt: future, purgeAt: future},
    {userId: new Types.ObjectId(), unitId, contentVersion: 1, type: 'ARRANGE_SIGNS', expiresAt: future, purgeAt: future, submission: 'foreign-private-answer'},
  ]);
  await TopicEnrollment.create({userId: owner, topicId, studyCursor: {entryId, version: 4, contentVersion: 'v1', updatedAt: now}});
  const versionBefore = (await User.findById(owner).select('dataVersion'))!.dataVersion;
  await request(app).get('/api/v1/users/data/export').expect(401);
  const response = await download().expect(200).expect('Content-Type', /application\/json/);
  expect(response.headers['cache-control']).toBe('no-store');
  const parsed = JSON.parse(response.text);
  expect(parsed.success).toBe(true);
  expect(parsed.data.exportVersion).toBe(2);
  expect(parsed.data.profile.id).toBe(String(owner));
  for (const key of ['favorites', 'conversations', 'searchHistory', 'learningHistory', 'learningProgress', 'signCollections', 'signNotes', 'personalWords', 'enrollments', 'reviews', 'practiceSessions', 'rewards']) expect(Array.isArray(parsed.data[key])).toBe(true);
  expect(parsed.data.sentenceProgress).toHaveLength(1);
  expect(parsed.data.sentenceProgress[0]).toMatchObject({unitId: String(unitId), attempts: 2, contentVersion: 1});
  expect(parsed.data.sentenceExercises).toHaveLength(2);
  expect(parsed.data.sentenceExercises.find((row: any) => row.answeredAt)).toMatchObject({submission: 'my-answer', correct: false});
  expect(parsed.data.enrollments[0].studyCursor).toMatchObject({entryId: String(entryId), version: 4});
  expect((await User.findById(owner).select('dataVersion'))!.dataVersion).toBe(versionBefore);
  for (const forbidden of ['correctOptionId', 'allowedOrderings', 'hidden meaning', 'hidden-order', 'foreign-private-answer', 'passwordHash', 'tokenHash']) expect(response.text).not.toContain(forbidden);
});

it('removes review/practice grading keys and hidden answers while retaining submitted answers and results', async () => {
  await ReviewQuiz.collection.insertOne({userId: owner, topicId, kind: 'VIDEO_RECALL', status: 'DRAFT', gradingToken: 'secret-grading-token',
    questions: [{entryId: String(entryId), word: 'hidden-word', aliases: ['hidden-alias'], definition: 'hidden-definition', usageExample: 'hidden-example', correctOptionId: 'secret-choice', videoUrl: 'https://example.org/a.mp4'}],
    answers: ['my-choice'], recallResponses: [{entryId: String(entryId), answer: 'my-recall', match: 'DIFFERENT'}], result: null});
  await PracticeSession.collection.insertOne({userId: owner, topicId, page: 1, status: 'OPEN', questions: [{questionId: 'q1', direction: 'VIDEO_TO_MEANING', targetEntryId: entryId, word: 'hidden-practice-word', options: [], attempts: [{optionId: 'my-practice-choice', correct: false, remaining: 4}]}], firstAttemptCorrectByEntry: {}, completion: null});
  await ReviewQuiz.collection.insertOne({userId: owner, topicId, kind: 'CAMERA', status: 'COMPLETED', questions: [], answers: [], result: {summary: {score: 7, total: 10}, items: [{entryId: String(entryId), score: 7, applied: true}]}});
  const response = await download().expect(200);
  const draft = response.body.data.reviews.find((row: any) => row.status === 'DRAFT');
  expect(draft.answers).toEqual(['my-choice']);
  expect(draft.recallResponses[0].answer).toBe('my-recall');
  expect(response.body.data.practiceSessions[0].questions[0].attempts[0].optionId).toBe('my-practice-choice');
  expect(response.body.data.reviews.find((row: any) => row.status === 'COMPLETED').result).toEqual({summary: {score: 7, total: 10}, items: [{entryId: String(entryId), score: 7, applied: true}]});
  for (const forbidden of ['gradingToken', 'secret-grading-token', 'correctOptionId', 'secret-choice', 'hidden-word', 'hidden-alias', 'hidden-definition', 'hidden-example', 'hidden-practice-word', 'targetEntryId']) expect(response.text).not.toContain(forbidden);
});

it('returns a retryable JSON503 before streaming and logs no database payload', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(UserSettings, 'findOne').mockReturnValueOnce({maxTimeMS: () => ({exec: () => Promise.reject(Object.assign(new Error('private database URI and user text'), {code: 50}))})} as any);
  const response = await download().expect(503);
  expect(response.body).toMatchObject({success: false, error: {code: 'EXPORT_UNAVAILABLE'}});
  expect(JSON.stringify(log.mock.calls)).not.toContain('private database URI');
  expect(log.mock.calls.some(call => String(call[0]).includes('user_export_failed'))).toBe(true);
});

it('aborts an incomplete stream on cursor failure instead of returning a successful partial JSON document', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(Favorite.collection, 'find').mockImplementationOnce(() => { throw new Error('private query details'); });
  await expect(download()).rejects.toThrow();
});

it('enforces the total deadline while preflight is stalled', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(UserSettings, 'findOne').mockReturnValueOnce({maxTimeMS: () => ({exec: () => new Promise(() => {})})} as any);
  const setTimer = global.setTimeout;
  vi.spyOn(global, 'setTimeout').mockImplementation(((callback: any, ms: number, ...args: any[]) => setTimer(callback, ms === 60000 ? 50 : ms, ...args)) as typeof setTimeout);
  expect((await download().expect(503)).body.error.code).toBe('EXPORT_UNAVAILABLE');
});

it('stops reading and releases the export when the consumer disconnects under backpressure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await Conversation.create({userId: owner, content: 'x'.repeat(10000)});
  const query = Conversation.find({userId: owner}), createCursor = query.cursor.bind(query);
  let activeCursor: ReturnType<typeof query.cursor>;
  vi.spyOn(Conversation, 'find').mockReturnValueOnce(query as any);
  vi.spyOn(query, 'cursor').mockImplementation(options => { activeCursor = createCursor(options); return activeCursor; });
  let notifyWrite: () => void;
  const writeStarted = new Promise<void>(resolve => { notifyWrite = resolve; });
  class BlockedResponse extends Writable {
    headersSent = false;
    type() { return this; }
    _write(chunk: Buffer, _encoding: string, done: (error?: Error | null) => void) {
      this.headersSent = true;
      if (chunk.includes('xxxxxxxx')) notifyWrite();
      else done();
    }
  }
  const sink = new BlockedResponse({highWaterMark: 1});
  const exporting = streamUserExport(owner, sink as unknown as Response);
  await writeStarted;
  sink.destroy();
  await exporting;
  expect(sink.destroyed).toBe(true);
  expect(sink.listenerCount('drain')).toBe(0);
  expect(sink.listenerCount('close')).toBe(0);
  expect(activeCursor!.cursor.closed).toBe(true);
});

it('streams a large owned dataset to a slow HTTP consumer with bounded peak memory', async () => {
  const largeOwner = new Types.ObjectId();
  await User.create({_id: largeOwner, email: 'export-large@example.com', displayName: 'Large export', accountType: 'LOCAL', status: 'ACTIVE', passwordHash: 'isolated-fixture-not-used-for-login'});
  const content = 'x'.repeat(9000), count = 28000;
  for (let offset = 0; offset < count; offset += 100) await Conversation.collection.insertMany(Array.from({length: 100}, () => ({userId: largeOwner, content, direction: 'TEXT', favorite: false, createdAt: new Date()})));
  const server = (await import('express')).default();
  server.get('/', (_req, res, next) => { void streamUserExport(largeOwner, res).catch(next); });
  const listener = server.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  expect(global.gc).toBeTypeOf('function');
  // This probe measures bounded memory; the separate stalled-preflight test covers the production deadline.
  const setTimer = global.setTimeout;
  vi.spyOn(global, 'setTimeout').mockImplementation(((callback: any, ms: number, ...args: any[]) =>
    setTimer(callback, ms === 60000 ? 600000 : ms, ...args)) as typeof setTimeout);
  global.gc!();
  const baseline = process.memoryUsage(), startMemory = baseline.heapUsed + baseline.arrayBuffers;
  let peakMemory = startMemory, peakRss = baseline.rss, bytes = 0, tail = '';
  const sampleMemory = () => {
    const memory = process.memoryUsage();
    peakMemory = Math.max(peakMemory, memory.heapUsed + memory.arrayBuffers);
    peakRss = Math.max(peakRss, memory.rss);
  };
  const sample = setInterval(sampleMemory, 5);
  try {
    const port = (listener.address() as import('node:net').AddressInfo).port;
    const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => { get(`http://127.0.0.1:${port}/`, resolve).once('error', reject); });
    expect(response.statusCode).toBe(200);
    for await (const chunk of response) {
      bytes += chunk.length;
      tail = (tail + chunk.toString()).slice(-200);
      sampleMemory();
      await delay(1);
    }
    sampleMemory();
    console.log('N9_EXPORT_MEMORY', JSON.stringify({documents: count, bytes, baselineRss: baseline.rss, peakRss, baselineMemory: startMemory, peakMemory, deltaMemory: peakMemory - startMemory, gcExposed: typeof global.gc === 'function'}));
    expect(bytes).toBeGreaterThan(240 * 1024 * 1024);
    expect(tail).toMatch(/"exportedAt":"[^"]+"}}$/);
    // Allow allocation churn, but heap + Buffer backing stores must grow by <96 MiB (<40% of this >240 MiB export).
    // RSS includes allocator reservations and other workers, so it is diagnostic only; do not GC during streaming.
    expect(peakMemory - startMemory).toBeLessThan(96 * 1024 * 1024);
  } finally {
    clearInterval(sample);
    await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    await Conversation.deleteMany({userId: largeOwner});
  }
}, 900000);
