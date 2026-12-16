import { createHash } from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import { ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../common/errors/AppError';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { CAMERA_BYPASS_REASONS, CAMERA_REASONS, TopicEnrollment, WordProgress } from '../models/Learning.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { userTransaction } from './user-data.service';
import { isCameraExempt } from './camera-exemption';
import { allowedTemplateStatuses, signTemplateForVideo, withSignTemplates } from './sign-template.service';
import {assertCameraAttemptAllowed, assertCameraMetrics, learningAnomaly} from './learning-attempt-guards';

const version = z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/);
export const cameraAttemptSchema = z.object({
  assignmentId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  collectionId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  attemptId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  entryId: z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase()),
  score: z.number().finite().min(0).max(1), quality: z.number().finite().min(0).max(1),
  reasons: z.array(z.enum(CAMERA_REASONS)).max(20).default([]),
  templateVersion: version, scorerVersion: version,
  durationMs: z.number().int().min(0).max(120000), outcome: z.enum(['PASS', 'FAIL', 'BYPASS']),
  bypassReason: z.enum(CAMERA_BYPASS_REASONS).optional(),
}).strict().refine(value => (value.outcome === 'BYPASS') === !!value.bypassReason);

function threshold(value: string | undefined, fallback: number) {
  if (!value?.trim()) return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : fallback;
}
export const CAMERA_PASS_SCORE = 0.5;
export function cameraPolicy() {
  const enabled = process.env.CAMERA_GATE_ENABLED !== 'false';
  return { enabled, thresholds: { score: threshold(process.env.CAMERA_PASS_SCORE, CAMERA_PASS_SCORE),
    quality: threshold(process.env.CAMERA_QUALITY_THRESHOLD, 0.8) },
  scorerVersion: version.safeParse(process.env.CAMERA_SCORER_VERSION).success ? process.env.CAMERA_SCORER_VERSION! : 'landmark-dtw-v2',
  requiredForProgress: enabled, bypassReasons: [...CAMERA_BYPASS_REASONS], allowedTemplateStatuses: allowedTemplateStatuses() };
}
interface CameraProgress {
  assignmentMasteryWithoutCameraAt?: Date | null;
  stage?: string | null;
  camera?: { passedAt?: Date | null; bypass?: { at?: Date | null; reason?: string | null } | null } | null;
}
export function cameraStatus(progress: CameraProgress | null | undefined, entry?: { videoUrl?: unknown }): 'PASSED' | 'BYPASSED' | 'NOT_APPLICABLE' | 'NONE' {
  if (progress?.camera?.passedAt) return 'PASSED';
  const bypass = progress?.camera?.bypass;
  if (!bypass?.at) return 'NONE';
  if (bypass.reason === 'NO_CAMERA' || bypass.reason === 'PERMISSION_DENIED') return 'NOT_APPLICABLE';
  return bypass.reason === 'NO_TEMPLATE' && !signTemplateForVideo(entry?.videoUrl) ? 'BYPASSED' : 'NONE';
}
interface LessonEntry { stage?: string | null; cameraStatus?: string; videoUrl?: unknown }
const WORDS_PER_PAGE = 20;
/** Shared gate for list DTOs, camera receipts and progress/practice writes. */
function lessonGates(entries: readonly LessonEntry[], enabled = true) {
  let previousComplete = true, pageComplete = true, prefixComplete = true;
  return entries.map((entry, index) => {
    if (index > 0 && index % WORDS_PER_PAGE === 0) {
      previousComplete = previousComplete && pageComplete;
      pageComplete = true;
    }
    const gate = {pageUnlocked: previousComplete, unlocked: previousComplete && (!enabled || prefixComplete)};
    const exempt = isCameraExempt(entry);
    const hasCamera = enabled && !exempt && !!signTemplateForVideo(entry.videoUrl);
    const cleared = exempt || entry.cameraStatus === 'PASSED' || entry.cameraStatus === 'NOT_APPLICABLE';
    pageComplete = pageComplete && (cleared || (!hasCamera &&
      (entry.cameraStatus === 'BYPASSED' || entry.stage === 'REMEMBERED' || entry.stage === 'REVIEW')));
    prefixComplete = prefixComplete && (cleared || !hasCamera);
    return gate;
  });
}
export function lessonPageUnlocks(entries: readonly LessonEntry[], enabled = true): boolean[] {
  return lessonGates(entries, enabled).map(gate => gate.pageUnlocked);
}
/** The full published topic order is required, before page/stage filtering. */
export function isLessonUnlocked(entries: readonly LessonEntry[], index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < entries.length && lessonGates(entries)[index].unlocked;
}
/** One prefix pass for list DTOs; never re-scan every previous word for every row. */
export function lessonUnlocks(entries: readonly LessonEntry[], enabled = true): boolean[] {
  return lessonGates(entries, enabled).map(gate => gate.unlocked);
}
type UnlockMap = Map<string, {unlocked: boolean; pageUnlocked: boolean}>;
const progressBatches = new AsyncLocalStorage<Map<string, Promise<UnlockMap>>>();
/** Transaction-local batch reads; never reused by another request or owner. */
export function withCameraProgressBatch<T>(operation: () => Promise<T>): Promise<T> {
  return progressBatches.run(new Map(), operation);
}
async function topicUnlocks(userId: Types.ObjectId, topicId: Types.ObjectId, session: ClientSession) {
  const key = `${userId}:${topicId}`, batch = progressBatches.getStore();
  const existing = batch?.get(key);
  if (existing) return existing;
  const pending = (async () => {
    const entries = await DictionaryEntry.find({categoryId: topicId, status: EntryStatus.PUBLISHED}).select('videoUrl word').sort({word: 1, _id: 1}).session(session).lean();
    const progress = await WordProgress.find({userId, entryId: {$in: entries.map(e => e._id)}}).select('entryId stage camera').session(session).lean();
    const byId = new Map(progress.map(row => [String(row.entryId), row]));
    return withSignTemplates(entries.map(e => e.videoUrl), () => {
      const order = entries.map(e => ({videoUrl: e.videoUrl, stage: byId.get(String(e._id))?.stage, cameraStatus: cameraStatus(byId.get(String(e._id)), e)}));
      const enabled = cameraPolicy().enabled;
      const gates = lessonGates(order, enabled);
      return new Map(entries.map((e, i) => [String(e._id), gates[i]]));
    });
  })();
  batch?.set(key, pending);
  return pending;
}
/** Camera only unlocks the step; independent practice still decides whether a word is remembered. */
export async function assertCameraProgress(userId: Types.ObjectId, topicId: Types.ObjectId, entryId: Types.ObjectId,
  previous: CameraProgress | null | undefined, entry: { videoUrl?: unknown } | undefined, session: ClientSession, assignmentId?: Types.ObjectId) {
  if (assignmentId) {
    const context = await (await import('./assignment-context.service')).assignmentContext(userId, assignmentId, session, topicId, [entryId]);
    if (context.cameraRequirement === 'REQUIRED' && !isCameraExempt(entry) && await withSignTemplates([entry?.videoUrl], () =>
      !!signTemplateForVideo(entry?.videoUrl) && !['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(previous, entry)))) {
      throw new AppError('Hãy thực hành camera đạt điểm yêu cầu trước.', 409, 'CAMERA_REQUIRED');
    }
    return context.cameraRequirement;
  }
  if (previous?.assignmentMasteryWithoutCameraAt && ['REMEMBERED', 'REVIEW'].includes(previous.stage ?? '')) return;
  // Existing mastery remains reviewable; only new mastery must satisfy the full topic prefix.
  if (previous?.stage !== 'REMEMBERED' && previous?.stage !== 'REVIEW') {
    const gate = (await topicUnlocks(userId, topicId, session)).get(String(entryId));
    if (!gate?.pageUnlocked) throw new AppError('Hãy hoàn thành trang học trước để mở trang này.', 409, 'LESSON_PAGE_LOCKED');
    if (!gate.unlocked) {
      throw new AppError('Hãy hoàn tất thực hành các từ trước để mở bài này.', 409, 'CAMERA_LESSON_LOCKED');
    }
  }
  if (!isCameraExempt(entry) && cameraPolicy().enabled && await withSignTemplates([entry?.videoUrl], () =>
    !!signTemplateForVideo(entry?.videoUrl) && !['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(previous, entry)))) {
    throw new AppError('Hãy thực hành camera đạt điểm yêu cầu trước.', 409, 'CAMERA_REQUIRED');
  }
  return undefined;
}
const attemptConflict = () => new AppError('Mã lần thử đã được dùng với dữ liệu khác.', 409, 'CAMERA_ATTEMPT_CONFLICT');

/** Consume inside the caller's result transaction so failed submissions release their receipts. */
export async function consumeCameraReceipt(userId: Types.ObjectId, attemptId: string, session: ClientSession,
  context: {entryId: string; topicId: string | Types.ObjectId; assignmentId: string | Types.ObjectId | null; createdAt: {$gte: Date}}) {
  const receipt = await LearningEvent.findOneAndUpdate({userId, kind: 'CAMERA', 'camera.attemptId': attemptId,
    'camera.consumedAt': {$exists: false}, ...context}, {$set: {'camera.consumedAt': new Date()}}, {session, returnDocument: 'after'}).lean();
  if (!receipt?.camera) throw new AppError('Kết quả camera không thuộc từ hoặc đã được sử dụng.', 400, 'INVALID_CAMERA_RECEIPT');
  return receipt;
}

export async function recordCameraAttempt(userId: Types.ObjectId, topicId: Types.ObjectId, input: unknown) {
  const parsed = cameraAttemptSchema.safeParse(input);
  if (!parsed.success) {
    learningAnomaly(userId, 'CAMERA_ATTEMPT', 'INVALID_INPUT');
    throw new AppError('Dữ liệu camera chưa hợp lệ.', 400, 'INVALID_LEARNING_INPUT');
  }
  const body = parsed.data;
  body.reasons = [...new Set(body.reasons)].sort();
  const fingerprint = createHash('sha256').update(JSON.stringify({ topicId: String(topicId), ...body })).digest('hex');
  const policy = cameraPolicy();
  return userTransaction(userId, async session => {
    const context = body.assignmentId ? await (await import('./assignment-context.service')).assignmentContext(userId, body.assignmentId, session) : null;
    if (context && !context.entryIds.some(id => String(id) === body.entryId) &&
        !context.units.some(unit => unit.constituentEntryIds.some(id => String(id) === body.entryId))) {
      throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
    }
    if (body.collectionId) {
      const collection = await (await import('./sign-collection.service')).ownedCollection(userId, new Types.ObjectId(body.collectionId), session);
      if (!collection.entryIds.some(id => String(id) === body.entryId)) throw new AppError('Từ không thuộc bộ sưu tập.', 404, 'COLLECTION_NOT_FOUND');
    }
    const topic = await Category.findOne({ _id: topicId, status: CategoryStatus.ACTIVE }).session(session).lean();
    if (!topic) throw new AppError('Chủ đề không còn khả dụng.', 404, 'TOPIC_NOT_FOUND');
    const entries = await DictionaryEntry.find({ categoryId: topicId, status: EntryStatus.PUBLISHED }).select('word videoUrl').sort({ word: 1, _id: 1 }).session(session).lean();
    return withSignTemplates(entries.map(entry => entry.videoUrl), async () => {
      const index = entries.findIndex(entry => String(entry._id) === body.entryId);
      if (index < 0) throw new AppError('Từ không thuộc chủ đề hoặc không còn khả dụng.', 400, 'INVALID_CAMERA_ENTRY');
      const receipt = await LearningEvent.findOne({ userId, kind: 'CAMERA', 'camera.attemptId': body.attemptId }).session(session).lean();
      if (receipt?.camera) {
        if (receipt.camera.fingerprint !== fingerprint) throw attemptConflict();
        const { passed, bypass, bestScore, unlocked, bypassReason } = receipt.camera;
        return { passed, bypass, bestScore: bestScore ?? null, unlocked, ...(bypassReason ? {bypassReason} : {}) };
      }
      if (body.outcome !== 'BYPASS') assertCameraMetrics(userId, 'CAMERA_ATTEMPT', {score: body.score, quality: body.quality, durationMs: body.durationMs});
      if (body.scorerVersion !== policy.scorerVersion) throw new AppError('Phiên bản chấm camera đã thay đổi. Hãy tải lại bài.', 409, 'CAMERA_SCORER_MISMATCH');
      const progress = await WordProgress.find({ userId, entryId: { $in: entries.map(entry => entry._id) } }).select('entryId stage camera updatedAt').session(session).lean();
      const byId = new Map(progress.map(row => [String(row.entryId), row]));
      const previous = byId.get(body.entryId);
      const reviewable = !!body.assignmentId || !!body.collectionId || ['REMEMBERED', 'REVIEW'].includes(previous?.stage ?? '') ||
        !!previous?.camera?.passedAt || await (await import('./sentence-learning.service')).hasUnlockedCameraSentence(userId, entries[index]._id, session);
      if (!reviewable && !await TopicEnrollment.exists({userId, topicId}).session(session)) throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
      const order = entries.map(entry => ({ videoUrl: entry.videoUrl, stage: byId.get(String(entry._id))?.stage, cameraStatus: cameraStatus(byId.get(String(entry._id)), entry) }));
      const gate = reviewable ? {pageUnlocked: true, unlocked: true} : lessonGates(order, policy.enabled)[index];
      if (!gate.pageUnlocked) throw new AppError('Hãy hoàn thành trang học trước để mở trang này.', 409, 'LESSON_PAGE_LOCKED');
      if (!gate.unlocked) throw new AppError('Hãy hoàn tất thực hành các từ trước để mở bài này.', 409, 'CAMERA_LESSON_LOCKED');
      const template = signTemplateForVideo(entries[index].videoUrl);
      if (body.outcome === 'BYPASS' && body.bypassReason === 'NO_TEMPLATE' && template && !isCameraExempt(entries[index])) {
        throw new AppError('Từ này có mẫu đối chiếu. Hãy thực hành camera đạt điểm yêu cầu.', 409, 'CAMERA_REQUIRED');
      }
      if (body.outcome !== 'BYPASS') {
        if (!template) throw new AppError('Chưa có mẫu đối chiếu khả dụng.', 409, 'CAMERA_TEMPLATE_UNAVAILABLE');
        if (body.templateVersion !== template.version) throw new AppError('Mẫu đối chiếu đã thay đổi. Hãy tải lại bài.', 409, 'CAMERA_TEMPLATE_MISMATCH');
      }
      const bypass = body.outcome === 'BYPASS';
      const notApplicable = bypass && (body.bypassReason === 'NO_CAMERA' || body.bypassReason === 'PERMISSION_DENIED');
      const passed = !bypass && body.score >= policy.thresholds.score && body.quality >= policy.thresholds.quality;
      const now = new Date();
      await assertCameraAttemptAllowed(userId, entries[index]._id, 'CAMERA_ATTEMPT', passed, session, now);
      const saved = await WordProgress.findOneAndUpdate(previous ? { _id: previous._id, userId, updatedAt: previous.updatedAt } : { userId, entryId: entries[index]._id }, {
        $set: { topicId,
          ...(!notApplicable ? {'camera.lastQuality': body.quality} : {}),
          ...(!notApplicable && !previous?.camera?.passedAt ? { 'camera.templateVersion': body.templateVersion } : {}),
          ...(passed && !previous?.camera?.passedAt ? { 'camera.passedAt': now } : {}),
          ...(bypass ? { 'camera.bypass': { at: now, reason: body.bypassReason } } : {}) },
        ...(!notApplicable ? {$inc: { 'camera.attempts': 1 }} : {}),
        $setOnInsert: { stage: 'LEARNING', reviewStep: 0, nextReviewAt: null, reviewedAt: null },
        ...(!bypass ? { $max: { 'camera.bestScore': body.score } } : {}),
      }, { upsert: !previous, returnDocument: 'after', session, runValidators: true, setDefaultsOnInsert: false });
      if (!saved) throw attemptConflict();
      const result = { passed, bypass, bestScore: saved.camera?.bestScore ?? null,
        ...(bypass ? {bypassReason: body.bypassReason!} : {}),
        unlocked: !(context ? context.cameraRequirement === 'REQUIRED' : policy.enabled) || isCameraExempt(entries[index]) || !template || ['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(saved, entries[index])) };
      await LearningEvent.create([{ userId, topicId, entryId: entries[index]._id, word: entries[index].word, topicName: topic.name,
        ...(context ? {assignmentId: context.assignment._id, cameraRequirement: context.cameraRequirement} : {}),
        kind: 'CAMERA', applied: false, firstLearning: false, camera: { attemptId: body.attemptId, fingerprint,
          matchScore: notApplicable ? 0 : body.score, quality: notApplicable ? 0 : body.quality, reasons: body.reasons, templateVersion: body.templateVersion,
          scorerVersion: body.scorerVersion, durationMs: body.durationMs, outcome: bypass ? 'BYPASS' : passed ? 'PASS' : 'FAIL',
          ...(bypass ? { bypassReason: body.bypassReason } : {}), ...result } }], { session });
      if (notApplicable) console.info({kind: 'CAMERA_ATTEMPT', reason: body.bypassReason, source: 'CLIENT_CLAIM'});
      return result;
    });
  });
}
