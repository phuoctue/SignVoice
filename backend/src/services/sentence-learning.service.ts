import { createHash, randomInt, randomUUID } from 'node:crypto';
import {z} from 'zod';
import { ClientSession, PipelineStage, Types } from 'mongoose';
import { AppError } from '../common/errors/AppError';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { WordProgress } from '../models/Learning.model';
import { SentenceUnit } from '../models/SentenceUnit.model';
import { SentenceExercise, SentenceProgress } from '../models/SentenceProgress.model';
import {LearningEvent} from '../models/LearningEvent.model';
import { userTransaction } from './user-data.service';
import { FIRST_REMEMBER_STEP, nextReviewAt, stepAfterCorrect, stepAfterWrong } from './learning-schedule.service';
import {sentencePublicationFilter as visible, availableSentenceConstituents} from './sentence-publication.service';
import {withLearningAssets, withAvailableMedia} from './learning.service';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {assignmentContext, assignmentSentenceContext, advanceAssignmentTiming, newAssignmentTiming, recordAssignmentWork, recordAssignmentCompletion} from './assignment-context.service';
import {consumeCameraReceipt} from './camera-practice.service';

const cameraId = z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase());
export const sentenceCameraReviewSchema = z.object({
  attemptId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), contentVersion: z.number().int().min(1),
  progressAttempts: z.number().int().min(0), mode: z.enum(['LEARN', 'REVIEW']).default('LEARN'),
  quizId: cameraId.optional(), assignmentId: cameraId.optional(),
  words: z.array(z.discriminatedUnion('source', [
    z.object({entryId: cameraId, source: z.literal('CAMERA'), outcome: z.enum(['PASS', 'FAIL']), cameraAttemptId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)}).strict(),
    z.object({entryId: cameraId, source: z.literal('SELF_CHECK'), outcome: z.enum(['PASS', 'FAIL']),
      bypassReason: z.enum(['NO_CAMERA', 'PERMISSION_DENIED', 'NO_TEMPLATE', 'CAMERA_DISABLED'])}).strict(),
  ])).min(1).max(50),
}).strict();
export type SentenceCameraReview = z.infer<typeof sentenceCameraReviewSchema>;

const sentenceErrors: Record<string, string> = {
  TOPIC_NOT_FOUND: 'Chủ đề không còn khả dụng. Vui lòng chọn chủ đề khác.',
  SENTENCE_NOT_FOUND: 'Không tìm thấy bài học câu. Vui lòng tải lại danh sách.',
  CONTENT_UNAVAILABLE: 'Một số từ trong câu không còn được công bố. Vui lòng chọn bài học khác.',
  WORDS_REQUIRED: 'Hãy ghi nhớ đủ từ thành phần để mở bài học câu này.',
  SENTENCE_NOT_DUE: 'Bài học câu này chưa đến hạn ôn tập.',
  ORDER_NOT_APPROVED: 'Bài học câu chưa được duyệt thứ tự ký hiệu. Hãy chọn dạng bài khác.',
  INSUFFICIENT_DISTRACTORS: 'Chưa đủ câu đã mở với nghĩa khác nhau để tạo bài tập chọn nghĩa.',
  EXERCISE_NOT_FOUND: 'Không tìm thấy phiên bài tập. Vui lòng bắt đầu lại bài học.',
  ANSWER_ALREADY_SUBMITTED: 'Câu trả lời đã được nộp với nội dung khác. Vui lòng tải lại kết quả.',
  EXERCISE_EXPIRED: 'Phiên bài tập đã hết hạn. Vui lòng bắt đầu lại bài học.',
  CONTENT_CHANGED: 'Nội dung bài học đã thay đổi. Vui lòng tải lại và bắt đầu phiên mới.',
  INVALID_SENTENCE_ANSWER: 'Câu trả lời không thuộc bài tập này. Vui lòng chọn lại đáp án.',
};
const fail = (code: string, status = 409) => new AppError(sentenceErrors[code] || 'Bài học câu chưa khả dụng hoặc dữ liệu không hợp lệ.', status, code);
export function sentenceThreshold(total: number, remembered: number) {
  return total > 0 && remembered >= Math.ceil(total * .8);
}
function shuffle<T>(rows: T[]): T[] {
  for (let i = rows.length - 1; i > 0; i--) { const j = randomInt(i + 1); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return rows;
}
function orderingApproved(unit: InstanceType<typeof SentenceUnit>) {
  const ids = unit.constituentEntryIds.map(String);
  return new Set(ids).size === ids.length && unit.orderable && unit.orderReviewStatus === 'OWNER_APPROVED' && unit.allowedOrderings.length > 0 &&
    unit.allowedOrderings.every(row => row.length === ids.length && [...row].sort().join() === [...ids].sort().join());
}
async function topicAvailable(topicId: Types.ObjectId, session: ClientSession) {
  if (!await Category.exists({ _id: topicId, status: CategoryStatus.ACTIVE }).session(session)) throw fail('TOPIC_NOT_FOUND', 404);
}
async function access(userId: Types.ObjectId, unit: InstanceType<typeof SentenceUnit>, session: ClientSession, assigned = false) {
  await topicAvailable(unit.topicId, session);
  const ids = [...new Set(unit.constituentEntryIds.map(String))];
  const count = await DictionaryEntry.countDocuments({ _id: { $in: ids }, status: EntryStatus.PUBLISHED }).session(session);
  const remembered = await WordProgress.countDocuments({ userId, entryId: { $in: ids }, stage: { $in: ['REMEMBERED', 'REVIEW'] } }).session(session);
  const filter = { userId, unitId: unit._id, contentVersion: unit.contentVersion };
  let progress = await SentenceProgress.findOne(filter).session(session);
  const available = count === ids.length && ids.length > 0;
  if (available && !progress && (assigned || sentenceThreshold(ids.length, remembered))) {
    progress = await SentenceProgress.findOneAndUpdate(filter, { $setOnInsert: { ...filter, unlockedAt: new Date() } }, { upsert: true, returnDocument: 'after', session });
  }
  return { locked: !available || !progress, reason: !available ? 'CONTENT_UNAVAILABLE' : !progress ? 'WORDS_REQUIRED' : null,
    required: ids.length, remembered, threshold: Math.ceil(ids.length * .8), progress };
}
async function topicAccess(userId: Types.ObjectId, topicId: Types.ObjectId | Types.ObjectId[], session: ClientSession, assignmentId?: string) {
  const context = assignmentId ? await assignmentContext(userId, assignmentId, session) : null;
  if (context && !context.units.some(u => Array.isArray(topicId) ? topicId.some(id => id.equals(u.topicId)) : u.topicId.equals(topicId))) throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
  const units = await SentenceUnit.find({ ...visible, ...(context ? {$or: context.units.map(u => ({_id: u._id, contentVersion: u.contentVersion}))} : {}), topicId: Array.isArray(topicId) ? {$in: topicId} : topicId })
    .select('topicId order vietnameseMeaning videoUrl type contentVersion reviewStatus source attribution license constituentEntryIds orderable orderReviewStatus +allowedOrderings')
    .sort({ order: 1, _id: 1 }).session(session);
  if (!units.length) return [];
  const ids = [...new Set(units.flatMap(unit => unit.constituentEntryIds.map(String)))];
  const published = new Set((await DictionaryEntry.find({_id: {$in: ids}, status: EntryStatus.PUBLISHED})
    .select('_id').session(session).lean()).map(row => String(row._id)));
  const remembered = new Set((await WordProgress.find({userId, entryId: {$in: ids}, stage: {$in: ['REMEMBERED', 'REVIEW']}})
    .select('entryId -_id').session(session).lean()).map(row => String(row.entryId)));
  const versions = new Map<number, Types.ObjectId[]>();
  for (const unit of units) {
    if (!versions.has(unit.contentVersion)) versions.set(unit.contentVersion, []);
    versions.get(unit.contentVersion)!.push(unit._id);
  }
  const filter = {userId, $or: [...versions].map(([contentVersion, unitIds]) => ({contentVersion, unitId: {$in: unitIds}}))};
  let progress = await SentenceProgress.find(filter).session(session);
  const key = (id: unknown, version: number) => `${id}:${version}`;
  const existing = new Set(progress.map(row => key(row.unitId, row.contentVersion)));
  const states = units.map(unit => {
    const constituentIds = [...new Set(unit.constituentEntryIds.map(String))];
    const available = constituentIds.length > 0 && constituentIds.every(id => published.has(id));
    return {unit, available, required: constituentIds.length, remembered: constituentIds.filter(id => remembered.has(id)).length};
  });
  const unlocks = states.filter(row => !context && row.available && !existing.has(key(row.unit._id, row.unit.contentVersion)) && sentenceThreshold(row.required, row.remembered));
  if (unlocks.length) {
    // Keep owner/reset fencing and unique versioned unlocks inside the same transaction.
    await SentenceProgress.bulkWrite(unlocks.map(({unit}) => ({updateOne: {
      filter: {userId, unitId: unit._id, contentVersion: unit.contentVersion},
      update: {$setOnInsert: {userId, unitId: unit._id, contentVersion: unit.contentVersion, unlockedAt: new Date()}}, upsert: true,
    }})), {session});
    progress = await SentenceProgress.find(filter).session(session);
  }
  const byUnit = new Map(progress.map(row => [key(row.unitId, row.contentVersion), row]));
  return states.map(({unit, available, required, remembered}) => {
    const p = byUnit.get(key(unit._id, unit.contentVersion)) ?? null;
    return {unit, state: {locked: !available || !p && !context, reason: !available ? 'CONTENT_UNAVAILABLE' : !p && !context ? 'WORDS_REQUIRED' : null,
      required, remembered, threshold: Math.ceil(required * .8), progress: p}};
  });
}
// Historical successful receipts count as mastery without a data backfill.
export function isSentenceDue(p: {firstTryCorrect: number; stage?: string; nextReviewAt?: Date | null}, now = new Date()) {
  return p.firstTryCorrect > 0 && (p.stage === 'REVIEW' || !!p.nextReviewAt && p.nextReviewAt <= now);
}
function dueStages(userId: Types.ObjectId, topicId?: Types.ObjectId): PipelineStage[] {
  return [
    {$match: {userId, firstTryCorrect: {$gt: 0}, $or: [{stage: 'REVIEW'}, {nextReviewAt: {$ne: null, $lte: new Date()}}]}},
    {$lookup: {from: SentenceUnit.collection.name, localField: 'unitId', foreignField: '_id', as: 'unit'}},
    {$unwind: '$unit'},
    {$match: {...Object.fromEntries(Object.entries(visible).map(([key, value]) => [`unit.${key}`, value])),
      ...(topicId ? {'unit.topicId': topicId} : {}), $expr: {$eq: ['$contentVersion', '$unit.contentVersion']}}},
    {$lookup: {from: Category.collection.name, localField: 'unit.topicId', foreignField: '_id', as: 'topic'}},
    {$match: {'topic.status': 'ACTIVE'}},
    {$lookup: {from: DictionaryEntry.collection.name, localField: 'unit.constituentEntryIds', foreignField: '_id', pipeline: [
      {$match: {status: 'PUBLISHED'}}, {$project: {_id: 1}},
    ], as: 'words'}},
    {$match: {$expr: {$and: [{$gt: [{$size: '$words'}, 0]}, {$setEquals: ['$words._id', '$unit.constituentEntryIds']}]}}},
  ];
}
const reviewUsers = new Set<string>();
let reviewInFlight = 0;
async function reviewAggregate(userId: Types.ObjectId, pipeline: PipelineStage[]) {
  const owner = String(userId);
  if (reviewUsers.has(owner) || reviewInFlight >= 4) {
    throw new AppError('Đang tải ôn tập câu. Vui lòng thử lại sau.', 429, 'SENTENCE_REVIEW_BUSY');
  }
  reviewUsers.add(owner); reviewInFlight++;
  const signal = AbortSignal.timeout(1500);
  try {
    return await SentenceProgress.aggregate(pipeline).option({maxTimeMS: 1500, signal});
  } catch (error) {
    const failure = error as {code?: unknown; name?: string};
    if (signal.aborted || failure.code === 50 || failure.name === 'MongoOperationTimeoutError' || failure.name === 'MongoNetworkTimeoutError') {
      throw new AppError('Tải ôn tập câu quá thời gian cho phép. Vui lòng thử lại.', 503, 'SENTENCE_REVIEW_TIMEOUT');
    }
    throw error;
  } finally {reviewUsers.delete(owner); reviewInFlight--;}
}
export async function sentenceReviewCount(userId: Types.ObjectId, topicId?: Types.ObjectId) {
  const result = await reviewSnapshot(userId, topicId);
  return result.count[0]?.total ?? 0;
}
type ReviewSnapshot = {count: {total: number}[]; items: {unitId: Types.ObjectId; topicId: Types.ObjectId}[]};
const reviewSnapshots = new Map<string, Promise<ReviewSnapshot>>();
function reviewSnapshot(userId: Types.ObjectId, topicId?: Types.ObjectId) {
  const key = `${userId}:${topicId ?? 'all'}`;
  const pending = reviewSnapshots.get(key);
  if (pending) return pending;
  // Share only concurrent reads; never retain a snapshot after learning mutations.
  const snapshot = reviewAggregate(userId, [...dueStages(userId, topicId), {$facet: {
    count: [{$count: 'total'}], items: [{$sort: {nextReviewAt: 1, _id: 1}}, {$limit: 200},
      {$project: {unitId: 1, topicId: '$unit.topicId'}}],
  }}]).then(rows => (rows[0] ?? {count: [], items: []}) as ReviewSnapshot)
    .finally(() => {reviewSnapshots.delete(key);});
  reviewSnapshots.set(key, snapshot);
  return snapshot;
}
export async function sentenceReviewDue(userId: Types.ObjectId, limit = 30, topicId?: Types.ObjectId, options: {camera?: boolean} = {}) {
  const snapshot = await reviewSnapshot(userId, topicId);
  const result = {...snapshot, items: snapshot.items.slice(0, limit)};
  const ids = new Set<string>(result.items.map((r: {unitId: Types.ObjectId}) => String(r.unitId)));
  const topicIds = [...new Set<string>(result.items.map((r: {topicId: Types.ObjectId}) => String(r.topicId)))];
  const units = topicIds.length ? await userTransaction(userId, async session => {
    const active = await Category.find({_id: {$in: topicIds}, status: CategoryStatus.ACTIVE}).select('_id').session(session).lean();
    const rows = await topicAccess(userId, active.map(topic => topic._id), session);
    return (options.camera ? await cameraSentenceDtos(rows, session, ids) : sentenceUnitDtos(rows, ids)).filter(unit => !unit.locked);
  }) : [];
  const order = new Map(result.items.map((r: {unitId: Types.ObjectId}, i: number) => [String(r.unitId), i]));
  units.sort((a, b) => Number(order.get(a.id)) - Number(order.get(b.id)));
  return {units, summary: {due: result.count[0]?.total ?? 0}, limit};
}
async function assignmentMeanings(session: ClientSession) {
  const topics = await Category.find({status: CategoryStatus.ACTIVE}).select('_id').session(session).lean();
  const units = await availableSentenceConstituents(await SentenceUnit.find({...visible, topicId: {$in: topics.map(t => t._id)}})
    .select('vietnameseMeaning constituentEntryIds').session(session).lean(), session);
  return new Set(units.map(u => u.vietnameseMeaning));
}
function sentenceUnitDtos(rows: Awaited<ReturnType<typeof topicAccess>>, unitIds?: Set<string>, assignedMeanings?: Set<string>) {
  const meanings = new Map<string, Set<string>>();
  for (const {unit, state} of rows) {
    if (state.locked) continue;
    const key = String(unit.topicId);
    if (!meanings.has(key)) meanings.set(key, new Set());
    meanings.get(key)!.add(unit.vietnameseMeaning);
  }
  const result = [];
  for (const { unit, state } of rows.filter(row => !unitIds || unitIds.has(String(row.unit._id)))) {
    const p = state.progress;
    result.push({ id: String(unit._id), topicId: String(unit.topicId), order: unit.order,
      title: `Bài học câu ${unit.order}`, type: unit.type, contentVersion: unit.contentVersion,
      reviewStatus: unit.reviewStatus, source: unit.source, attribution: unit.attribution, license: unit.license,
      locked: state.locked, lockReason: state.reason,
      unlock: { required: state.required, remembered: state.remembered, threshold: state.threshold },
      availableExerciseTypes: state.locked ? [] : [
        ...((assignedMeanings?.size ?? meanings.get(String(unit.topicId))?.size ?? 0) >= 4 ? ['WATCH_AND_PICK_MEANING'] : []),
        ...(orderingApproved(unit) ? ['ARRANGE_SIGNS'] : []),
      ],
      progress: p ? { seen: p.seen, meaningCorrect: p.meaningCorrect, orderCorrect: p.orderCorrect,
        attempts: p.attempts, firstTryCorrect: p.firstTryCorrect, stage: isSentenceDue(p) ? 'REVIEW' : p.firstTryCorrect > 0 ? 'REMEMBERED' : 'LEARNING', reviewStep: p.reviewStep, nextReviewAt: p.nextReviewAt } : null,
      ...(!state.locked ? { videoUrl: unit.videoUrl } : {}) });
  }
  return result;
}
export async function sentenceTopics(userId: Types.ObjectId, topicId: Types.ObjectId, unitIds?: Set<string>, options: {camera?: boolean; assignmentId?: string} = {}) {
  const {assignmentId} = options;
  return userTransaction(userId, async session => {
    await topicAvailable(topicId, session);
    const context = options.camera && assignmentId ? await assignmentContext(userId, assignmentId, session) : null;
    const wordContext = context && context.assignment.kind !== 'SENTENCES' ? context : null;
    const rows = (await topicAccess(userId, topicId, session, wordContext ? undefined : assignmentId)).filter(({unit}) => !wordContext ||
      unit.constituentEntryIds.every(id => wordContext.entryIds.some(entry => entry.equals(id))));
    const result = options.camera ? await cameraSentenceDtos(rows, session, unitIds) :
      sentenceUnitDtos(rows, unitIds, assignmentId ? await assignmentMeanings(session) : undefined);
    return { units: result, summary: { total: result.length, unlocked: result.filter(u => !u.locked).length,
      seen: result.filter(u => u.progress?.seen).length, meaningCorrect: result.filter(u => u.progress?.meaningCorrect).length,
      due: result.filter(u => !u.locked && u.progress?.stage === 'REVIEW').length } };
  });
}
async function cameraSentenceDtos(rows: Awaited<ReturnType<typeof topicAccess>>, session: ClientSession, unitIds?: Set<string>) {
  const base = sentenceUnitDtos(rows, unitIds);
  const selected = rows.filter(row => base.some(dto => dto.id === String(row.unit._id)));
  const ids = selected.filter(row => !row.state.locked).flatMap(row => row.unit.constituentEntryIds);
  const entries = await DictionaryEntry.find({_id: {$in: ids}, status: EntryStatus.PUBLISHED})
    .select('word categoryId videoUrl thumbnailUrl imageUrls').session(session).lean();
  const active = new Set((await Category.find({_id: {$in: entries.map(entry => entry.categoryId)}, status: CategoryStatus.ACTIVE})
    .select('_id').session(session).lean()).map(topic => String(topic._id)));
  return withLearningAssets(entries, () => {
    const words = new Map(entries.filter(entry => active.has(String(entry.categoryId))).map(entry => {
      const media = withAvailableMedia(entry as unknown as Record<string, unknown>);
      return [String(entry._id), {entryId: String(entry._id), topicId: String(entry.categoryId), word: entry.word, videoUrl: media.videoUrl,
        thumbnailUrl: media.thumbnailUrl, signTemplate: media.signTemplate, cameraExempt: media.cameraExempt}];
    }));
    return base.map(dto => {
      const {unit, state} = selected.find(row => String(row.unit._id) === dto.id)!;
      if (!state.locked && unit.constituentEntryIds.some(id => !words.has(String(id)))) {
        return {...dto, videoUrl: undefined, locked: true, lockReason: 'CONTENT_UNAVAILABLE', availableExerciseTypes: [],
          orderReviewStatus: unit.orderReviewStatus, orderApproved: orderingApproved(unit)};
      }
      return {...dto, orderReviewStatus: unit.orderReviewStatus, orderApproved: orderingApproved(unit),
        ...(!state.locked ? {vietnameseMeaning: unit.vietnameseMeaning, progressAttempts: state.progress?.attempts ?? 0,
          words: (orderingApproved(unit) ? unit.allowedOrderings[0] : unit.constituentEntryIds.map(String)).map(id => words.get(id)!)} : {})};
    });
  });
}

/** Sentence unlocks permit camera practice even before the constituent's lesson prefix. */
export async function hasUnlockedCameraSentence(userId: Types.ObjectId, entryId: Types.ObjectId, session: ClientSession) {
  const units = await SentenceUnit.find({...visible, constituentEntryIds: entryId}).session(session);
  for (const unit of units) {
    if (!await Category.exists({_id: unit.topicId, status: CategoryStatus.ACTIVE}).session(session)) continue;
    const entries = await DictionaryEntry.find({_id: {$in: unit.constituentEntryIds}, status: EntryStatus.PUBLISHED}).select('categoryId').session(session).lean();
    if (entries.length !== unit.constituentEntryIds.length) continue;
    const topics = [...new Set(entries.map(entry => String(entry.categoryId)))];
    if (await Category.countDocuments({_id: {$in: topics}, status: CategoryStatus.ACTIVE}).session(session) !== topics.length) continue;
    if (!(await access(userId, unit, session)).locked) return true;
  }
  return false;
}

export async function reviewSentenceCamera(userId: Types.ObjectId, id: Types.ObjectId, input: SentenceCameraReview) {
  const body = sentenceCameraReviewSchema.parse(input);
  const receiptId = new Types.ObjectId(createHash('sha256').update(`${userId}:${id}:${body.attemptId}`).digest('hex').slice(0, 24));
  const submission = JSON.stringify(body);
  return userTransaction(userId, async session => {
    const unit = await SentenceUnit.findOne({_id: id, ...visible}).select('+allowedOrderings').session(session);
    if (!unit) throw fail('SENTENCE_NOT_FOUND', 404);
    if (unit.contentVersion !== body.contentVersion) throw fail('CONTENT_CHANGED');
    const context = body.assignmentId ? await assignmentContext(userId, body.assignmentId, session) : null;
    const assignedSentence = !!context?.units.some(assigned => assigned._id.equals(id) && assigned.contentVersion === unit.contentVersion);
    if (context && !assignedSentence && unit.constituentEntryIds.some(entry => !context.entryIds.some(assigned => assigned.equals(entry)))) {
      throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
    }
    const state = await access(userId, unit, session, assignedSentence);
    if (state.locked) throw fail(state.reason!);
    const entries = await DictionaryEntry.find({_id: {$in: unit.constituentEntryIds}, status: EntryStatus.PUBLISHED}).select('categoryId').session(session).lean();
    const topicIds = [...new Set(entries.map(entry => String(entry.categoryId)))];
    if (await Category.countDocuments({_id: {$in: topicIds}, status: CategoryStatus.ACTIVE}).session(session) !== topicIds.length) throw fail('CONTENT_UNAVAILABLE');
    const wordTopics = new Map(entries.map(entry => [String(entry._id), entry.categoryId]));
    const quiz = body.quizId ? await ReviewQuiz.findOne({_id: body.quizId, userId, kind: 'CAMERA'}).session(session) : null;
    if (body.quizId && (!quiz || !quiz.questions.some(q => q.sentence?.id === String(id) && q.sentence.contentVersion === body.contentVersion))) throw fail('EXERCISE_NOT_FOUND', 404);
    if (quiz?.assignmentId && String(quiz.assignmentId) !== body.assignmentId) throw fail('EXERCISE_NOT_FOUND', 404);
    const previous = await SentenceExercise.findOne({_id: receiptId, userId, unitId: id, type: 'CAMERA'}).session(session);
    if (previous) {
      if (previous.submission !== submission) throw fail('ANSWER_ALREADY_SUBMITTED');
      return {...previous.cameraResult!, replayed: true};
    }
    if (quiz && (quiz.status !== 'DRAFT' || quiz.gradingUntil && quiz.gradingUntil > new Date())) throw fail('EXERCISE_EXPIRED');
    if (quiz && (body.mode !== 'REVIEW' || quiz.questions.find(q => q.sentence?.id === String(id))?.sentence.progressAttempts !== body.progressAttempts)) throw fail('SENTENCE_NOT_DUE');
    const p = state.progress!;
    if (body.progressAttempts !== p.attempts || body.mode === 'REVIEW' && !isSentenceDue(p)) throw fail('SENTENCE_NOT_DUE');
    const expected = orderingApproved(unit) ? unit.allowedOrderings[0] : unit.constituentEntryIds.map(String);
    if (body.words.map(word => word.entryId).join() !== expected.join()) throw fail('INVALID_SENTENCE_ANSWER', 400);
    // Provisional constituent order is disclosed, never graded as an approved signing sequence.
    if (!orderingApproved(unit) && body.words.some(word => word.source === 'CAMERA')) throw fail('ORDER_NOT_APPROVED');
    const items = [];
    for (const word of body.words) {
      if (word.source === 'CAMERA') {
        const receipt = await consumeCameraReceipt(userId, word.cameraAttemptId, session, {entryId: word.entryId,
          topicId: wordTopics.get(word.entryId)!, assignmentId: body.assignmentId ?? null,
          createdAt: {$gte: quiz?.createdAt ?? new Date(Date.now() - 30 * 60000)}});
        if (!receipt?.camera || receipt.camera.outcome !== word.outcome || word.outcome === 'PASS' && !receipt.camera.passed) {
          throw new AppError('Kết quả camera không thuộc từ hoặc phiên hiện tại.', 400, 'INVALID_CAMERA_RECEIPT');
        }
      }
      items.push({...word, cameraPass: word.source === 'CAMERA' && word.outcome === 'PASS'});
    }
    const correct = items.every(word => word.outcome === 'PASS');
    const cameraPass = items.every(word => word.cameraPass);
    const schedules = body.mode === 'REVIEW' || p.firstTryCorrect === 0 && correct;
    const reviewStep = correct ? (p.firstTryCorrect > 0 ? stepAfterCorrect(p.reviewStep) : FIRST_REMEMBER_STEP) : stepAfterWrong(p.reviewStep);
    const stage = correct ? 'REMEMBERED' : 'REVIEW';
    const due = correct ? nextReviewAt(reviewStep) : null;
    await SentenceProgress.updateOne({_id: p._id}, {$inc: {attempts: 1, firstTryCorrect: correct ? 1 : 0},
      $set: {seen: true, ...(schedules ? {stage, reviewStep, nextReviewAt: due} : {})}}, {session});
    const result = {unitId: String(id), contentVersion: unit.contentVersion, correct, cameraPass, score: cameraPass ? 10 : 0,
      selfCheck: items.some(word => word.source === 'SELF_CHECK'), items, applied: true,
      stage: schedules ? stage : p.stage, reviewStep: schedules ? reviewStep : p.reviewStep,
      nextReviewAt: schedules ? due : p.nextReviewAt, progressAttempts: p.attempts + 1, replayed: false};
    const now = new Date();
    await SentenceExercise.create([{_id: receiptId, userId, unitId: id, contentVersion: unit.contentVersion, type: 'CAMERA',
      ...(body.assignmentId ? {assignmentId: body.assignmentId} : {}),
      mode: body.mode, progressAttempts: p.attempts, options: [], submission, correct, answeredAt: now,
      expiresAt: new Date(+now + 30 * 60000), purgeAt: new Date(+now + 7 * 86400000), cameraResult: result}], {session});
    if (body.mode === 'REVIEW' || assignedSentence) {
      const topic = await Category.findById(unit.topicId).select('name').session(session);
      await LearningEvent.create([{userId, topicId: unit.topicId, topicName: topic!.name, kind: 'SENTENCE_REVIEWED',
        ...(assignedSentence ? {assignmentId: body.assignmentId, cameraRequirement: 'NOT_APPLICABLE'} : {}),
        unitId: id, contentVersion: unit.contentVersion, quizId: quiz?._id ?? null, score: cameraPass ? 10 : 0, stage}], {session});
    }
    if (assignedSentence) await recordAssignmentWork(userId, context!.assignment._id, session, 0, 1, Number(correct));
    if (correct) await recordAssignmentCompletion(userId, [id], session, now, 'SENTENCE');
    if (quiz) {
      quiz.captures = [...quiz.captures.filter(c => c.entryId !== String(id)), {entryId: String(id), capturedAt: now, sentenceResult: result}];
      await quiz.save({session});
    }
    return result;
  });
}
export async function startSentenceExercise(userId: Types.ObjectId, id: Types.ObjectId, type: 'WATCH_AND_PICK_MEANING' | 'ARRANGE_SIGNS', mode: 'LEARN' | 'REVIEW' = 'LEARN', assignmentId?: string) {
  return userTransaction(userId, async session => {
    const unit = await SentenceUnit.findOne({ _id: id, ...visible }).select('+allowedOrderings').session(session);
    if (!unit) throw fail('SENTENCE_NOT_FOUND', 404);
    const context = assignmentId ? await assignmentSentenceContext(userId, assignmentId, id, unit.contentVersion, session) : null;
    const state = await access(userId, unit, session, Boolean(context));
    if (state.locked) throw fail(state.reason!);
    if (mode === 'REVIEW' && !isSentenceDue(state.progress!)) throw fail('SENTENCE_NOT_DUE');
    if (type === 'ARRANGE_SIGNS' && !orderingApproved(unit)) throw fail('ORDER_NOT_APPROVED');
    const allowedMeanings = type === 'WATCH_AND_PICK_MEANING'
      ? context ? await assignmentMeanings(session) : new Set((await topicAccess(userId, unit.topicId, session)).filter(row => !row.state.locked).map(row => row.unit.vietnameseMeaning)) : new Set<string>();
    const meanings = [...allowedMeanings].filter(text => text !== unit.vietnameseMeaning);
    if (type === 'WATCH_AND_PICK_MEANING' && meanings.length < 3) throw fail('INSUFFICIENT_DISTRACTORS');
    let pending = await SentenceExercise.findOne({userId, unitId: id, contentVersion: unit.contentVersion, type, assignmentId: context?.assignment._id ?? null,
      answeredAt: {$exists: false}, expiresAt: {$gt: new Date()}}).sort({createdAt: 1, _id: 1}).session(session);
    // Recheck cached options when publication or prerequisite availability changes.
    if (pending && type === 'WATCH_AND_PICK_MEANING' && pending.options.some(o => !allowedMeanings.has(o.text))) {
      await SentenceExercise.deleteOne({ _id: pending._id }).session(session);
      pending = null;
    }
    if (pending && mode === 'REVIEW' && (pending.mode !== 'REVIEW' || pending.progressAttempts !== state.progress!.attempts)) {
      pending.mode = 'REVIEW'; pending.progressAttempts = state.progress!.attempts;
      await pending.save({session});
    }
    if (context) await recordAssignmentWork(userId, context.assignment._id, session);
    if (pending) return {exerciseId: String(pending._id), assignmentId: pending.assignmentId ? String(pending.assignmentId) : null, unitId: String(id), contentVersion: pending.contentVersion,
      type, videoUrl: unit.videoUrl, options: pending.options.map(o => ({id: o.id, text: o.text})), expiresAt: pending.expiresAt};
    const options: { id: string; text: string }[] = [];
    let correctOptionId = '';
    let orderings: string[][] = [];
    if (type === 'WATCH_AND_PICK_MEANING') {
      shuffle(meanings);
      for (const text of [unit.vietnameseMeaning, ...meanings.slice(0, 3)]) options.push({ id: randomUUID(), text });
      correctOptionId = options[0].id;
      shuffle(options);
    } else {
      const ids = unit.constituentEntryIds.map(String);
      orderings = unit.allowedOrderings ?? [];
      if (!orderingApproved(unit)) throw fail('ORDER_NOT_APPROVED');
      const words = await DictionaryEntry.find({ _id: { $in: ids }, status: EntryStatus.PUBLISHED }).session(session);
      options.push(...shuffle(words.map(word => ({ id: String(word._id), text: word.word }))));
    }
    const now = new Date();
    const [exercise] = await SentenceExercise.create([{ userId, unitId: id, contentVersion: unit.contentVersion, type, mode, progressAttempts: state.progress!.attempts, options,
      ...(context ? {assignmentId: context.assignment._id, assignmentTiming: newAssignmentTiming()} : {}),
      correctOptionId, allowedOrderings: orderings, expiresAt: new Date(+now + 30 * 60000), purgeAt: new Date(+now + 7 * 86400000) }], { session });
    await SentenceProgress.updateOne({ _id: state.progress!._id }, { $set: { seen: true } }, { session });
    return { exerciseId: String(exercise._id), assignmentId: exercise.assignmentId ? String(exercise.assignmentId) : null, unitId: String(id), contentVersion: unit.contentVersion,
      type, videoUrl: unit.videoUrl, options, expiresAt: exercise.expiresAt };
  });
}
export interface SentenceAnswer { exerciseId: string; choiceId?: string; entryIds?: string[]; assignmentId?: string }
export async function answerSentence(userId: Types.ObjectId, id: Types.ObjectId, body: SentenceAnswer) {
  return userTransaction(userId, async session => {
    const exercise = await SentenceExercise.findOne({ _id: body.exerciseId, userId, unitId: id })
      .select('+correctOptionId +allowedOrderings').session(session);
    if (!exercise) throw fail('EXERCISE_NOT_FOUND', 404);
    if (body.assignmentId && String(exercise.assignmentId) !== body.assignmentId) throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
    if (exercise.assignmentId) await assignmentSentenceContext(userId, exercise.assignmentId, id, exercise.contentVersion, session);
    const submission = JSON.stringify({ choiceId: body.choiceId, entryIds: body.entryIds });
    if (exercise.answeredAt) {
      if (exercise.submission !== submission) throw fail('ANSWER_ALREADY_SUBMITTED');
      return { correct: exercise.correct, firstTry: true, replayed: true };
    }
    if (exercise.expiresAt <= new Date()) throw fail('EXERCISE_EXPIRED');
    const unit = await SentenceUnit.findOne({ _id: id, ...visible, contentVersion: exercise.contentVersion }).session(session);
    if (!unit) throw fail('CONTENT_CHANGED');
    const state = await access(userId, unit, session, Boolean(exercise.assignmentId));
    if (state.locked) throw fail(state.reason!);
    let correct: boolean;
    if (exercise.type === 'WATCH_AND_PICK_MEANING') {
      if (!body.choiceId || body.entryIds || !exercise.options.some(o => o.id === body.choiceId)) throw fail('INVALID_SENTENCE_ANSWER', 400);
      correct = body.choiceId === exercise.correctOptionId;
    } else {
      const expected = exercise.options.map(o => o.id).sort().join();
      if (body.choiceId || !body.entryIds || [...body.entryIds].sort().join() !== expected) throw fail('INVALID_SENTENCE_ANSWER', 400);
      correct = exercise.allowedOrderings.some(row => row.join() === body.entryIds!.join());
    }
    const p = state.progress!;
    if (exercise.mode === 'REVIEW' && (!isSentenceDue(p) || exercise.progressAttempts !== p.attempts)) throw fail('SENTENCE_NOT_DUE');
    const schedules = exercise.mode === 'REVIEW' || p.firstTryCorrect === 0 && correct;
    const reviewStep = correct ? (p.firstTryCorrect > 0 ? stepAfterCorrect(p.reviewStep) : FIRST_REMEMBER_STEP) : stepAfterWrong(p.reviewStep);
    await SentenceProgress.updateOne({ _id: p._id }, { $inc: { attempts: 1, firstTryCorrect: correct ? 1 : 0 },
      $set: { seen: true, [exercise.type === 'WATCH_AND_PICK_MEANING' ? 'meaningCorrect' : 'orderCorrect']: correct,
        ...(schedules ? {stage: correct ? 'REMEMBERED' : 'REVIEW', reviewStep, nextReviewAt: correct ? nextReviewAt(reviewStep) : null} : {}) } }, { session });
    const answeredAt = new Date();
    await SentenceExercise.updateOne({ _id: exercise._id }, { $set: { submission, correct, answeredAt } }, { session });
    // The account transaction and answeredAt replay fence persist this activity exactly once.
    if (exercise.mode === 'REVIEW' || exercise.assignmentId) {
      const topic = await Category.findById(unit.topicId).select('name').session(session);
      await LearningEvent.create([{userId, topicId: unit.topicId, topicName: topic!.name,
        kind: 'SENTENCE_REVIEWED', entryId: null, unitId: id, contentVersion: exercise.contentVersion,
        ...(exercise.assignmentId ? {assignmentId: exercise.assignmentId, cameraRequirement: 'NOT_APPLICABLE'} : {}),
        stage: schedules ? correct ? 'REMEMBERED' : 'REVIEW' : p.stage,
        score: correct ? 10 : 0, createdAt: answeredAt}], {session});
    }
    if (exercise.assignmentId) {
      const advanced = advanceAssignmentTiming(exercise.assignmentTiming!);
      await recordAssignmentWork(userId, exercise.assignmentId, session, advanced.added, 1, Number(correct));
      await SentenceExercise.updateOne({_id: exercise._id}, {$set: {assignmentTiming: {...advanced.timing, ended: true}}}, {session});
    }
    if (correct) await recordAssignmentCompletion(userId, [id], session, answeredAt, 'SENTENCE');
    // Constituent SRS hook: intentionally never promote/demote every word from a sentence result.
    return { correct, firstTry: true, replayed: false, vietnameseMeaning: unit.vietnameseMeaning,
      signGloss: unit.signGloss?.trim() || 'Chưa có mô tả ký hiệu.' };
  });
}
