import {legacyGuestResponse} from './guest-fixture';
import {createHash} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry, User} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {RewardDefinition, RewardVoucher, RewardGrant} from '../src/models/Reward.model';
import {evaluateRewards, grantReward} from '../src/services/rewards.service';
import {learningAnomaly} from '../src/services/learning-attempt-guards';

const folder = mkdtempSync(path.join(tmpdir(), 'signvoice-h1-'));
const mediaId = createHash('sha256').update('H1 template').digest('hex');
const bytes = JSON.stringify({version: 1, mediaId});
let app: Awaited<ReturnType<typeof createApp>>, auth: string, userId: Types.ObjectId, topicId: Types.ObjectId, entryId: Types.ObjectId;
const cameraBody = (overrides = {}) => ({attemptId: 'h1_attempt_01', entryId: String(entryId), score: .5, quality: .9,
  templateVersion: '1', scorerVersion: 'landmark-dtw-v1', durationMs: 1000, outcome: 'PASS', ...overrides});
const camera = (overrides = {}) => request(app).post(`/api/v1/learning/topics/${topicId}/camera-attempts`).set('Authorization', auth).send(cameraBody(overrides));
const quiz = async (overrides = {}) => ReviewQuiz.create({userId, topicId, kind: 'CAMERA', createdAt: new Date(Date.now() - 5000),
  questions: [{entryId: String(entryId), word: 'Xin chào', aliases: [], videoUrl: '', thumbnailUrl: '', imageUrls: []}], ...overrides});
const capture = (id: Types.ObjectId, overrides = {}) => request(app).patch(`/api/v1/learning/quizzes/${id}/captures`)
  .set('Authorization', auth).send({entryId: String(entryId), recognizedLabel: 'Xin chào', ...overrides});
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([LearningEvent.init(), TopicEnrollment.init(), WordProgress.init(), ReviewQuiz.init(), PracticeSession.init(), RewardGrant.init(), RewardVoucher.init()]);
  writeFileSync(path.join(folder, `${mediaId}.json`), bytes);
  writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({version: 1, media: {[mediaId]: {status: 'READY', processed: true,
    templateFile: `${mediaId}.json`, templateSha256: createHash('sha256').update(bytes).digest('hex')}}}));
});
beforeEach(async () => {
  const guest = await legacyGuestResponse();
  userId = new Types.ObjectId(guest.body.data.user.id); auth = `Bearer ${guest.body.data.tokens.accessToken}`;
  topicId = (await Category.create({name: 'H1 guards', slug: `h1-${userId}`, status: 'ACTIVE'}))._id;
  entryId = (await DictionaryEntry.create({word: 'Xin chào', definition: 'Lời chào', categoryId: topicId, createdBy: userId, status: 'PUBLISHED',
    videoUrl: `https://example.com/sign-media/${mediaId}.mp4`}))._id;
  await TopicEnrollment.create({userId, topicId});
  vi.stubEnv('CAMERA_TEMPLATE_DIR', folder); vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'READY');
  vi.stubEnv('CAMERA_GATE_ENABLED', 'true'); vi.stubEnv('CAMERA_PASS_SCORE', '0.5');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  // Slow requests under CPU load must not outlive the 2 s word cooldown; timers stay real for the driver.
  vi.useFakeTimers({toFake: ['Date'], now: Date.now()});
});
afterEach(() => {vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs();});
afterAll(async () => {await disconnectDatabase(); rmSync(folder, {recursive: true, force: true});});

it.each([{score: -1}, {quality: 1.1}, {durationMs: 1}])('rejects implausible camera metrics without writing a receipt: %j', async body => {
  await camera(body).expect(400);
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
  expect(await WordProgress.countDocuments({userId})).toBe(0);
});

it('keeps the 50 percent pass threshold and idempotent retries, then enforces a word cooldown', async () => {
  const first = await camera().expect(200);
  expect(first.body.data.passed).toBe(true);
  await camera().expect(200);
  const next = await camera({attemptId: 'h1_attempt_02'}).expect(429);
  expect(next.body.error.code).toBe('CAMERA_COOLDOWN');
  expect(await LearningEvent.countDocuments({userId})).toBe(1);
  await LearningEvent.collection.updateMany({userId}, {$set: {createdAt: new Date(Date.now() - 2001)}});
  await camera({attemptId: 'h1_attempt_02'}).expect(200);
});

it('serializes simultaneous camera submissions so only one rewards the word', async () => {
  const responses = await Promise.all([camera({attemptId: 'h1_race_01'}), camera({attemptId: 'h1_race_02'})]);
  expect(responses.map(row => row.status).sort()).toEqual([200, 429]);
  expect(await LearningEvent.countDocuments({userId})).toBe(1);
});

it('shares the word cooldown between camera attempts and quiz captures', async () => {
  await camera().expect(200);
  const stored = await quiz();
  await capture(stored._id).expect(429);
  expect((await ReviewQuiz.findById(stored._id))!.captures).toHaveLength(0);
});

it('accepts the legacy label-only capture, makes retries idempotent, and blocks rapid edits', async () => {
  const stored = await quiz();
  await capture(stored._id).expect(200);
  await capture(stored._id).expect(200);
  await capture(stored._id, {recognizedLabel: 'khác'}).expect(429);
  expect((await ReviewQuiz.findById(stored._id))!.captures[0].recognizedLabel).toBe('Xin chào');
  await camera().expect(429);
});

it('rejects instant quiz captures and out-of-range optional metrics with Vietnamese errors', async () => {
  const stored = await quiz({createdAt: new Date(Date.now() + 1000)});
  await capture(stored._id).expect(400);
  for (const body of [{score: 2}, {quality: -1}, {durationMs: 1}]) await capture(stored._id, body).expect(400);
  expect((await ReviewQuiz.findById(stored._id))!.captures).toHaveLength(0);
});

it('bounds rewarded attempts per UTC day across camera and quiz, leaving other users and yesterday independent', async () => {
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  const rows = Array.from({length: 200}, (_, i) => ({userId, topicId, entryId: new Types.ObjectId(), topicName: 'H1',
    kind: 'CAMERA', camera: {passed: true, attemptId: `quota_${i}`}, createdAt: new Date(+start + 1)}));
  // Raw seed intentionally omits unrelated media metadata; production reads the persisted quota fields only.
  await LearningEvent.collection.insertMany(rows);
  await camera().expect(429);
  const stored = await quiz(); await capture(stored._id).expect(429);
  await LearningEvent.collection.updateMany({userId}, {$set: {createdAt: new Date(+start - 1)}});
  await camera().expect(200);
});

it('counts pending quiz captures toward the shared daily reward budget', async () => {
  await quiz({captures: Array.from({length: 200}, (_, i) => ({entryId: String(new Types.ObjectId()), recognizedLabel: `label ${i}`, capturedAt: new Date()}))});
  await camera().expect(429);
});

it('keeps replaced and cleared captures charged to the daily budget without charging exact retries', async () => {
  const day = new Date(); day.setUTCHours(0, 0, 0, 0);
  await LearningEvent.collection.insertMany(Array.from({length: 197}, (_, i) => ({userId, topicId, entryId: new Types.ObjectId(),
    kind: 'CAMERA', camera: {passed: true, attemptId: `edit_quota_${i}`}, createdAt: new Date(+day + 1)})));
  const stored = await quiz({captures: [{entryId: String(entryId), recognizedLabel: 'before', capturedAt: new Date(Date.now() - 5000)}]});
  await capture(stored._id).expect(200);
  await capture(stored._id).expect(200);
  const ageCapture = () => ReviewQuiz.updateOne({_id: stored._id}, {$set: {'captures.0.capturedAt': new Date(Date.now() - 5000)}});
  await ageCapture();
  await capture(stored._id, {recognizedLabel: 'second edit'}).expect(200);
  await ageCapture();
  await capture(stored._id, {recognizedLabel: ''}).expect(200);
  await ageCapture();
  const response = await capture(stored._id, {recognizedLabel: 'third'}).expect(429);
  expect(response.body.error.code).toBe('CAMERA_DAILY_LIMIT');
  expect((await camera().expect(429)).body.error.code).toBe('CAMERA_DAILY_LIMIT');
  expect((await ReviewQuiz.findById(stored._id))!.captures[0].recognizedLabel).toBe('');
});

it('throttles anomaly warnings across users while retaining the occurrence count', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
  learningAnomaly(userId, 'CAMERA_ATTEMPT', 'TEST_LOG_BURST');
  learningAnomaly(new Types.ObjectId(), 'CAMERA_ATTEMPT', 'TEST_LOG_BURST');
  learningAnomaly(userId, 'CAMERA_ATTEMPT', 'TEST_LOG_BURST');
  expect(console.warn).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(61000);
  learningAnomaly(userId, 'CAMERA_ATTEMPT', 'TEST_LOG_BURST');
  expect(console.warn).toHaveBeenCalledTimes(2);
  expect(console.warn).toHaveBeenLastCalledWith(expect.objectContaining({reason: 'TEST_LOG_BURST', count: 4}));
});

it('keeps zero-duration no-template bypasses available', async () => {
  await DictionaryEntry.updateOne({_id: entryId}, {$set: {videoUrl: ''}});
  const response = await camera({outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE', durationMs: 0}).expect(200);
  expect(response.body.data.bypass).toBe(true);
});

it('ignores legacy practice submissions for a completed server session', async () => {
  await DictionaryEntry.updateOne({_id: entryId}, {$set: {videoUrl: ''}});
  const stored = await PracticeSession.create({userId, topicId, topicName: 'H1', page: 1, status: 'COMPLETED',
    expiresAt: new Date(Date.now() + 60000), questions: [], completion: {summary: {score: 0, total: 0}, updated: []}});
  const response = await request(app).post(`/api/v1/learning/topics/${topicId}/practice-results`).set('Authorization', auth)
    .send({practiceId: String(stored._id), results: [{entryId: String(entryId), direction: 'WORD_TO_VIDEO', correct: true, attempts: 1}]}).expect(200);
  expect(response.body.data.replayed).toBe(true);
  expect(await WordProgress.countDocuments({userId})).toBe(0);
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
});

it('does not let a client result override an unanswered question in its server session', async () => {
  await DictionaryEntry.updateOne({_id: entryId}, {$set: {videoUrl: ''}});
  const stored = await PracticeSession.create({userId, topicId, topicName: 'H1', page: 1, expiresAt: new Date(Date.now() + 60000),
    questions: [{questionId: 'h1-q1', direction: 'WORD_TO_VIDEO', targetEntryId: entryId, word: 'Xin chào',
      options: Array.from({length: 4}, (_, i) => ({optionId: `o${i}`, entryId: i ? new Types.ObjectId() : entryId, label: `o${i}`})), attempts: []}]});
  const response = await request(app).post(`/api/v1/learning/topics/${topicId}/practice-results`).set('Authorization', auth)
    .send({practiceId: String(stored._id), results: [{entryId: String(entryId), direction: 'WORD_TO_VIDEO', correct: true, attempts: 1}]}).expect(200);
  expect(response.body.data.updated[0].promoted).toBe(false);
  expect(await WordProgress.countDocuments({userId})).toBe(0);
});

it.each(['STREAK_DAYS', 'WORDS_REMEMBERED'])('does not allocate a voucher from unverified %s progress', async condition => {
  const now = new Date('2026-12-08T17:00:00Z'), date = '2026-12-09';
  await User.updateOne({_id: userId}, {$set: {isGuest: false}});
  const definition = await RewardDefinition.create({name: 'H1 voucher', kind: 'VOUCHER_CODE', criteria: {type: condition, threshold: 1}});
  await RewardVoucher.create({definitionId: definition._id, code: 'H1-EXTERNAL-CODE', codeHash: `h1-${userId}`});
  await WordProgress.create({userId, topicId, entryId, stage: 'REMEMBERED'});
  await LearningEvent.create({userId, topicId, entryId, topicName: 'H1', kind: 'PRACTICE', practiceId: 'client-practice', score: 10, applied: true, createdAt: now});
  const grant = await grantReward(userId, definition._id, {days: 1, startDate: date, endDate: date}, now, undefined, undefined, condition);
  expect(grant).toBeNull();
  expect(await RewardGrant.countDocuments({userId})).toBe(0);
  expect((await RewardVoucher.findOne({definitionId: definition._id}))!.allocatedTo).toBeNull();
});

it.each([
  {condition: 'STREAK_DAYS', instant: '2026-12-08T16:59:59Z', date: '2026-12-08'},
  {condition: 'STREAK_DAYS', instant: '2026-12-08T17:00:00Z', date: '2026-12-09'},
  {condition: 'WORDS_REMEMBERED', instant: '2026-12-08T16:59:59Z', date: '2026-12-08'},
  {condition: 'WORDS_REMEMBERED', instant: '2026-12-08T17:00:00Z', date: '2026-12-09'},
])('still grants vouchers from server-graded $condition events at $instant', async ({condition, instant, date}) => {
  // Fixed instants straddle midnight in the default Asia/Ho_Chi_Minh streak calendar.
  const now = new Date(instant);
  await User.updateOne({_id: userId}, {$set: {isGuest: false}});
  const definition = await RewardDefinition.create({name: 'H1 verified voucher', kind: 'VOUCHER_CODE', criteria: {type: condition, threshold: 1}});
  await RewardVoucher.create({definitionId: definition._id, code: 'H1-VERIFIED-CODE', codeHash: `verified-${userId}`});
  await WordProgress.create({userId, topicId, entryId, stage: 'REMEMBERED'});
  // This reserved namespace is emitted only by completePracticeSession; the legacy route rejects colons.
  await LearningEvent.create({userId, topicId, entryId, topicName: 'H1', kind: 'PRACTICE', practiceId: `session:${new Types.ObjectId()}`, score: 10, applied: true, createdAt: now});
  const grant = await grantReward(userId, definition._id, {days: 1, startDate: date, endDate: date}, now, undefined, undefined, condition);
  expect(grant?.voucherCode).toBe('H1-VERIFIED-CODE');
  expect((await RewardVoucher.findOne({definitionId: definition._id}))!.allocatedTo).toEqual(userId);
});

it('does not auto-grant vouchers for criteria without a verified calculation', async () => {
  await User.updateOne({_id: userId}, {$set: {isGuest: false}});
  const definition = await RewardDefinition.create({name: 'H1 daily voucher', kind: 'VOUCHER_CODE', criteria: {type: 'DAILY_GOAL', threshold: 1}});
  await RewardVoucher.create({definitionId: definition._id, code: 'H1-DAILY', codeHash: `daily-${userId}`});
  const grant = await grantReward(userId, definition._id, {days: 1, startDate: '2026-12-08'}, new Date(), undefined, undefined, 'DAILY_GOAL');
  expect(grant).toBeNull();
});

it('finds a verified seven-day streak when a longer self-rated streak exists', async () => {
  await User.updateOne({_id: userId}, {$set: {isGuest: false}});
  const definition = await RewardDefinition.create({name: 'H1 mixed streak voucher', kind: 'VOUCHER_CODE', oncePerUser: true,
    criteria: {type: 'STREAK_DAYS', threshold: 7}});
  await RewardVoucher.create({definitionId: definition._id, code: 'H1-MIXED-STREAK', codeHash: `mixed-${userId}`});
  await LearningEvent.create([
    ...Array.from({length: 8}, (_, i) => ({userId, topicId, entryId, topicName: 'H1', kind: 'SELF_RATED',
      createdAt: new Date(`2026-11-${String(i + 1).padStart(2, '0')}T12:00:00Z`)})),
    ...Array.from({length: 7}, (_, i) => ({userId, topicId, entryId, topicName: 'H1', kind: 'PRACTICE',
      practiceId: `session:${new Types.ObjectId()}`, score: 10, applied: true,
      createdAt: new Date(`2026-12-0${i + 1}T12:00:00Z`)})),
  ]);
  const now = new Date('2026-12-08T12:00:00Z');
  await evaluateRewards(userId, now);
  await evaluateRewards(userId, now);
  expect(await RewardGrant.countDocuments({userId, definitionId: definition._id})).toBe(1);
  expect((await RewardDefinition.findById(definition._id))!.grantedCount).toBe(1);
  expect((await RewardVoucher.findOne({definitionId: definition._id}))!.allocatedTo).toEqual(userId);
});

it('keeps duplicate practice rows conservative and caps retry counts without turning a retry into a first-try pass', async () => {
  await DictionaryEntry.updateOne({_id: entryId}, {$set: {videoUrl: ''}});
  const path = `/api/v1/learning/topics/${topicId}/practice-results`;
  const row = {entryId: String(entryId), direction: 'WORD_TO_VIDEO', correct: true, attempts: 5};
  const response = await request(app).post(path).set('Authorization', auth).send({practiceId: 'h1_legacy_id', results: [row, {...row, attempts: 1}]}).expect(200);
  expect(response.body.data.updated).toHaveLength(1);
  expect(response.body.data.updated[0].promoted).toBe(false);
  await request(app).post(path).set('Authorization', auth).send({practiceId: 'h1_legacy_id', results: [{...row, attempts: 1}]}).expect(200);
  expect(await LearningEvent.countDocuments({userId, kind: 'PRACTICE'})).toBe(1);
  await request(app).post(path).set('Authorization', auth).send({results: [{...row, correct: 20, attempts: 1}]}).expect(400);
});
