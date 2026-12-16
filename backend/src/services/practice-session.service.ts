import { randomBytes, randomUUID } from 'node:crypto';
import { ClientSession, Types } from 'mongoose';
import { AppError } from '../common/errors/AppError';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { TopicEnrollment, WordProgress } from '../models/Learning.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { PracticeSession, PracticeMedia, SessionQuestion, StoredPracticeSession, PracticeCompletion } from '../models/PracticeSession.model';
import { entryAnswerMask } from './answer-mask';
import { generatePracticeQuestions } from './practice-generator';
import { FIRST_REMEMBER_STEP, isReviewDue, nextReviewAt, practicePassedByEntry, practicePromotes } from './learning-schedule.service';
import { TOPIC_PAGE_SIZE, withAvailableMedia, withLearningAssets } from './learning.service';
import { userTransaction } from './user-data.service';
import { isCameraExempt } from './camera-exemption';
import { signTemplateForVideo, withSignTemplates } from './sign-template.service';
import { assertCameraProgress, cameraPolicy, cameraStatus, withCameraProgressBatch } from './camera-practice.service';
import {LEARNING_READ_OPTIONS, MAX_PRACTICE_WORDS} from './learning-query';
import {assignmentContext, advanceAssignmentTiming, newAssignmentTiming, recordAssignmentWork, recordAssignmentCompletion} from './assignment-context.service';

const practiceWindow = (page: number) => ({skip: Math.max(0, page * TOPIC_PAGE_SIZE - MAX_PRACTICE_WORDS), limit: Math.min(page * TOPIC_PAGE_SIZE, MAX_PRACTICE_WORDS)});

const MAX_ATTEMPTS = 5;
const expired = () => new AppError('Phiên luyện tập đã hết hạn.', 410, 'PRACTICE_SESSION_EXPIRED');
const conflict = () => new AppError('Lần thử đã thay đổi. Hãy tải lại phiên.', 409, 'PRACTICE_ATTEMPT_CONFLICT');
const solved = (q: SessionQuestion) => q.attempts.some(a => a.correct);
const remaining = (s: StoredPracticeSession) => s.questions.filter(q => !solved(q) && (q.direction !== 'CAMERA' || q.required)).length;
const correctOptionId = (q: SessionQuestion) => q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId;
const canReveal = (q: SessionQuestion) => q.direction !== 'CAMERA' && (solved(q) || q.attempts.length >= MAX_ATTEMPTS);
function cameraUnlocked(s: StoredPracticeSession, q: SessionQuestion) {
  const quizzes = s.questions.filter(item => item.direction !== 'CAMERA' && String(item.targetEntryId) === String(q.targetEntryId));
  return quizzes.length > 0 && quizzes.every(item => item.attempts.length > 0);
}
function mediaDto(media: PracticeMedia) {
  return { videoUrl: media.videoUrl, posterUrl: media.posterUrl, answerMaskKind: media.answerMaskKind, answerMasked: media.answerMasked };
}
async function sessionDto(s: StoredPracticeSession & { _id: Types.ObjectId }) {
  const cameraIds = s.questions.filter(q => q.direction === 'CAMERA').map(q => q.targetEntryId);
  const current = cameraIds.length ? await DictionaryEntry.find({ _id: { $in: cameraIds }, categoryId: s.topicId, status: EntryStatus.PUBLISHED }).select('videoUrl').lean() : [];
  return withLearningAssets(current, () => {
    const entryFor = (q: SessionQuestion) => current.find(entry => String(entry._id) === String(q.targetEntryId));
    const cleared = (q: SessionQuestion) => solved(q) || (q.direction === 'CAMERA' && isCameraExempt(entryFor(q)));
    return { sessionId: String(s._id), assignmentId: s.assignmentId ? String(s.assignmentId) : null, status: s.status, page: s.page, expiresAt: s.expiresAt, cameraRequired: s.questions.some(q => q.direction === 'CAMERA' && q.required), remaining: s.questions.filter(q => !cleared(q) && (q.direction !== 'CAMERA' || q.required)).length,
      questions: s.questions.map(q => {
        // No target metadata may cross the boundary until every quiz first attempt for this word is immutable.
        if (q.direction === 'CAMERA' && !cameraUnlocked(s, q)) return { questionId: q.questionId, type: 'camera' as const, direction: 'CAMERA' as const, locked: true as const };
        return { questionId: q.questionId, direction: q.direction,
        type: q.direction === 'CAMERA' ? 'camera' as const : 'quiz' as const,
        ...(q.direction === 'CAMERA' ? { locked: false as const, entryId: String(q.targetEntryId), required: q.required === true, cameraExempt: isCameraExempt(entryFor(q)), sample: { ...mediaDto(q), videoUrl: withAvailableMedia({ videoUrl: entryFor(q)?.videoUrl }).videoUrl }, signTemplate: signTemplateForVideo(entryFor(q)?.videoUrl) } : {}),
        prompt: q.direction !== 'VIDEO_TO_MEANING' ? { label: q.word } : mediaDto(q),
        options: q.options.map(o => ({ optionId: o.optionId,
          ...(q.direction === 'WORD_TO_VIDEO' ? mediaDto(o) : { label: o.label }) })),
        attempts: q.attempts.length, lastCorrect: q.attempts.at(-1)?.correct ?? null,
        solved: cleared(q), exhausted: q.direction !== 'CAMERA' && !solved(q) && q.attempts.length >= MAX_ATTEMPTS,
        ...(canReveal(q) ? { correctOptionId: correctOptionId(q) } : {}),
      }; }),
    };
  });
}
function assertOpen(s: StoredPracticeSession) {
  if (s.status === 'COMPLETED') throw new AppError('Phiên luyện tập đã hoàn tất.', 409, 'PRACTICE_SESSION_COMPLETED');
  if (s.status === 'EXPIRED' || s.expiresAt <= new Date()) throw expired();
}
async function ownedSession(userId: Types.ObjectId, id: Types.ObjectId, session: ClientSession | null = null, suppliedAssignment?: string) {
  const s = await PracticeSession.findOne({ _id: id, userId }).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session);
  if (!s) throw new AppError('Không tìm thấy phiên luyện tập.', 404, 'PRACTICE_SESSION_NOT_FOUND');
  if (suppliedAssignment && String(s.assignmentId) !== suppliedAssignment) throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
  if (s.assignmentId) {
    const context = await assignmentContext(userId, s.assignmentId, session, s.topicId, s.questions.map(q => q.targetEntryId));
    if (s.status === 'OPEN' && s.expiresAt > new Date()) {
      const ids = s.questions.map(q => q.targetEntryId);
      const entries = await DictionaryEntry.find({_id: {$in: ids}, status: EntryStatus.PUBLISHED}).select('videoUrl').session(session).lean();
      const progress = new Map((await WordProgress.find({userId, entryId: {$in: ids}}).select('entryId camera').session(session).lean()).map(p => [String(p.entryId), p]));
      const before = JSON.stringify(s.questions);
      await withSignTemplates(entries.map(e => e.videoUrl), () => {
        for (const entry of entries) {
          const required = context.cameraRequirement === 'REQUIRED' && !isCameraExempt(entry) && Boolean(signTemplateForVideo(entry.videoUrl)) &&
            !['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(progress.get(String(entry._id)), entry));
          const camera = s.questions.find(q => q.direction === 'CAMERA' && q.targetEntryId.equals(entry._id));
          if (camera) camera.required = required;
          else if (required) {
            const quiz = s.questions.find(q => q.direction !== 'CAMERA' && q.targetEntryId.equals(entry._id))!;
            s.questions.push({questionId: randomUUID(), direction: 'CAMERA', targetEntryId: entry._id, word: quiz.word,
              required, videoUrl: entry.videoUrl, posterUrl: quiz.posterUrl, answerMaskKind: quiz.answerMaskKind, answerMasked: quiz.answerMasked, options: [], attempts: []});
          }
        }
      });
      if (JSON.stringify(s.questions) !== before) {
        const saved = await PracticeSession.findOneAndUpdate({_id: id, userId, status: 'OPEN', __v: s.__v},
          {$set: {questions: s.questions}, $inc: {__v: 1}}, {session, returnDocument: 'after', runValidators: true});
        if (!saved) throw conflict();
        s.questions = saved.questions; s.__v = saved.__v;
      }
    }
  }
  if (s.status !== 'COMPLETED' && (s.status === 'EXPIRED' || s.expiresAt <= new Date())) {
    await PracticeSession.updateOne({ _id: id, userId, status: 'OPEN', expiresAt: { $lte: new Date() } }, { $set: { status: 'EXPIRED' } }, { session: session ?? undefined });
    throw expired();
  }
  return s;
}

/** One active snapshot per owner/topic/page/context. The account transaction also fences reset and deletion. */
export async function startPracticeSession(userId: Types.ObjectId, topicId: Types.ObjectId, input: { page: number; review?: boolean; seedSalt?: string; assignmentId?: string }) {
  return userTransaction(userId, async session => {
    const context = input.assignmentId ? await assignmentContext(userId, input.assignmentId, session, topicId) : null;
    const scope = {userId, topicId, page: input.page, assignmentId: context?.assignment._id ?? null};
    const topic = await Category.findOne({ _id: topicId, status: CategoryStatus.ACTIVE }).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session).lean();
    if (!topic) throw new AppError('Chủ đề không còn khả dụng.', 404, 'TOPIC_NOT_FOUND');
    if (context) await TopicEnrollment.updateOne({userId, topicId}, {$setOnInsert: {userId, topicId}}, {upsert: true, session});
    else if (!await TopicEnrollment.exists({ userId, topicId }).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session)) throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
    await PracticeSession.updateMany({ ...scope, status: 'OPEN', expiresAt: { $lte: new Date() } }, { $set: { status: 'EXPIRED' } }, { session });
    const open = await PracticeSession.findOne({ ...scope, status: 'OPEN' }).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session);
    const window = practiceWindow(input.page);
    const entries = await DictionaryEntry.find({ categoryId: topicId, status: EntryStatus.PUBLISHED, ...(context ? {_id: {$in: context.entryIds}} : {}) })
      .select('word aliases videoUrl thumbnailUrl notes').sort({ word: 1, _id: 1 }).skip(window.skip).limit(window.limit).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session).lean();
    if (open) {
      const targets = new Set(open.questions.map(q => String(q.targetEntryId)));
      if (String(open.assignmentId ?? '') === String(context?.assignment._id ?? '') && (!context || targets.size === entries.length) && targets.size <= MAX_PRACTICE_WORDS && open.questions.length <= MAX_PRACTICE_WORDS * 2 && entries.every(entry => targets.has(String(entry._id)))) return sessionDto(await ownedSession(userId, open._id, session));
      await PracticeSession.updateOne({_id: open._id, userId}, {$set: {status: 'EXPIRED'}}, {session});
    }
    return withLearningAssets(entries as unknown as Record<string, unknown>[], async () => {
      const pageEntries = entries.slice((input.page - 1) * TOPIC_PAGE_SIZE - window.skip);
      if (!pageEntries.length) throw new AppError('Trang học không tồn tại.', 404, 'PRACTICE_PAGE_NOT_FOUND');
      const progress = new Map((await WordProgress.find({ userId, entryId: {$in: entries.map(entry => entry._id)} }).select('entryId stage camera nextReviewAt assignmentMasteryWithoutCameraAt').maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).session(session).lean()).map(p => [String(p.entryId), p]));
      // One indexed latest receipt per relevant word, never materialize the owner's full practice history.
      const prior = input.review === false ? [] : await DictionaryEntry.aggregate<{_id: Types.ObjectId; score?: number | null}>([
        {$match: {_id: {$in: entries.map(entry => entry._id)}}},
        {$lookup: {from: LearningEvent.collection.name, let: {entry: '$_id'}, pipeline: [
          {$match: {userId, topicId, kind: 'PRACTICE', $expr: {$eq: ['$entryId', '$$entry']}}},
          {$sort: {createdAt: -1, _id: -1}}, {$limit: 1}, {$project: {score: 1}},
        ], as: 'latest'}},
        {$project: {score: {$first: '$latest.score'}}},
      ]).option(LEARNING_READ_OPTIONS).session(session);
      const missed = prior.filter(row => row.score === 0).map(row => String(row._id));
      const now = new Date();
      const words = entries.map(entry => ({ id: String(entry._id), word: entry.word, aliases: entry.aliases,
        videoPath: withAvailableMedia({ videoUrl: entry.videoUrl }).videoUrl,
        stage: isReviewDue(progress.get(String(entry._id)), now) ? 'REVIEW' : progress.get(String(entry._id))?.stage ?? 'LEARNING',
      }));
      // Keep cumulative coverage in a bounded window ending at the requested page.
      const pageWords = words;
      const previous: typeof words = [];
      // Random server entropy prevents known page content + client salt from predicting the correct option order.
      const seed = `${userId}|${topicId}|${input.page}|${input.seedSalt ?? ''}|${randomBytes(32).toString('hex')}`;
      const generated = generatePracticeQuestions(pageWords, seed, previous, missed);
      if (pageWords.some(w => !generated.some(q => q.target.id === w.id))) throw new AppError('Chưa đủ video và nghĩa khác nhau để luyện đủ trang.', 409, 'PRACTICE_UNAVAILABLE');
      const byId = new Map(entries.map(e => [String(e._id), e]));
      const mediaFor = (id: string): PracticeMedia => {
        const entry = byId.get(id)!;
        const available = withAvailableMedia({ videoUrl: entry.videoUrl, thumbnailUrl: entry.thumbnailUrl });
        return { videoUrl: available.videoUrl, posterUrl: available.thumbnailUrl, ...entryAnswerMask(entry.notes ?? '') };
      };
      const questions: SessionQuestion[] = generated.map(q => ({ questionId: randomUUID(), direction: q.direction,
        targetEntryId: new Types.ObjectId(q.target.id), word: q.target.word, ...mediaFor(q.target.id), attempts: [],
        options: q.choices.map(o => ({ optionId: randomUUID(), entryId: new Types.ObjectId(o.id), label: o.word, ...mediaFor(o.id) })),
      }));
      // Interleave one camera item per selected word; absent/exempt templates retain the quiz-only lane.
      const selected = new Set<string>();
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i], entryId = String(q.targetEntryId), entry = byId.get(entryId)!;
        if (q.direction === 'CAMERA' || selected.has(entryId)) continue;
        selected.add(entryId);
        const previous = progress.get(entryId);
        if (context && context.cameraRequirement !== 'REQUIRED' || !context && previous?.assignmentMasteryWithoutCameraAt && ['REMEMBERED', 'REVIEW'].includes(previous.stage) ||
          context && ['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(previous, entry)) || isCameraExempt(entry) || !signTemplateForVideo(entry.videoUrl)) continue;
        questions.splice(++i, 0, { ...q, questionId: randomUUID(), direction: 'CAMERA',
          required: context ? context.cameraRequirement === 'REQUIRED' : cameraPolicy().requiredForProgress, options: [], attempts: [] });
      }
      const [created] = await PracticeSession.create([{ userId, topicId, page: input.page, topicName: topic.name,
        ...(context ? {assignmentId: context.assignment._id, assignmentTiming: newAssignmentTiming()} : {}), questions, expiresAt: new Date(now.getTime() + 2 * 3600000) }], { session });
      if (context) await recordAssignmentWork(userId, context.assignment._id, session);
      return sessionDto(created);
    });
  });
}

export async function getPracticeSession(userId: Types.ObjectId, id: Types.ObjectId) {
  const stored = await ownedSession(userId, id);
  if (stored.status === 'OPEN' && stored.source !== 'MISTAKES' && !stored.assignmentId) {
    const window = practiceWindow(stored.page);
    const entries = await DictionaryEntry.find({categoryId: stored.topicId, status: EntryStatus.PUBLISHED})
      .select('_id').sort({word: 1, _id: 1}).skip(window.skip).limit(window.limit).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).lean();
    const targets = new Set(stored.questions.map(q => String(q.targetEntryId)));
    if (targets.size > MAX_PRACTICE_WORDS || stored.questions.length > MAX_PRACTICE_WORDS * 2 || entries.some(entry => !targets.has(String(entry._id)))) {
      await PracticeSession.updateOne({_id: stored._id, userId, status: 'OPEN'}, {$set: {status: 'EXPIRED'}});
      throw expired();
    }
  }
  return sessionDto(stored);
}
function answerDto(q: SessionQuestion, attempt: number) {
  const a = q.attempts[attempt - 1];
  return { correct: a.correct, attempts: attempt, remaining: a.remaining, requeue: !a.correct && attempt < MAX_ATTEMPTS,
    ...(a.correct || attempt === MAX_ATTEMPTS ? { correctOptionId: correctOptionId(q) } : {}),
  };
}
export async function answerPracticeSession(userId: Types.ObjectId, id: Types.ObjectId, input: { questionId: string; optionId: string; attempt: number; assignmentId?: string }) {
  await ownedSession(userId, id);
  return userTransaction(userId, async session => {
    const s = await ownedSession(userId, id, session, input.assignmentId); assertOpen(s);
    const q = s.questions.find(q => q.questionId === input.questionId);
    if (!q) throw new AppError('Câu hỏi không thuộc phiên.', 400, 'INVALID_PRACTICE_QUESTION');
    if (q.direction === 'CAMERA') throw new AppError('Hãy gửi kết quả camera cho câu này.', 400, 'INVALID_PRACTICE_QUESTION');
    if (!q.options.some(o => o.optionId === input.optionId)) throw new AppError('Lựa chọn không thuộc câu hỏi.', 400, 'INVALID_PRACTICE_OPTION');
    if (!Number.isInteger(input.attempt) || input.attempt < 1 || input.attempt > MAX_ATTEMPTS) throw conflict();
    const old = q.attempts[input.attempt - 1];
    if (old) { if (old.optionId !== input.optionId) throw conflict(); return answerDto(q, input.attempt); }
    if (solved(q) || q.attempts.length >= MAX_ATTEMPTS || input.attempt !== q.attempts.length + 1) throw conflict();
    const correct = input.optionId === correctOptionId(q);
    if (s.assignmentId) {
      const advanced = advanceAssignmentTiming(s.assignmentTiming!);
      s.assignmentTiming = advanced.timing;
      await recordAssignmentWork(userId, s.assignmentId, session, advanced.added, 1, Number(correct));
    }
    const count = remaining(s) - Number(correct);
    q.attempts.push({ optionId: input.optionId, correct, remaining: count });
    if (input.attempt === 1) {
      const entryId = String(q.targetEntryId);
      s.firstAttemptCorrectByEntry.set(entryId, (s.firstAttemptCorrectByEntry.get(entryId) ?? true) && correct);
    }
    const saved = await PracticeSession.findOneAndUpdate({ _id: id, userId, status: 'OPEN', __v: s.__v, expiresAt: { $gt: new Date() } },
      { $set: { questions: s.questions, firstAttemptCorrectByEntry: s.firstAttemptCorrectByEntry, ...(s.assignmentId ? {assignmentTiming: s.assignmentTiming} : {}) }, $inc: { __v: 1 } }, { session, returnDocument: 'after', runValidators: true });
    if (!saved) { if (s.expiresAt <= new Date()) throw expired(); throw conflict(); }
    return answerDto(q, input.attempt);
  });
}

/** Attach a server receipt, never a client boolean/score, to this session's camera item. */
export async function answerCameraPracticeSession(userId: Types.ObjectId, id: Types.ObjectId, input: { questionId: string; attemptId: string; assignmentId?: string }) {
  await ownedSession(userId, id);
  return userTransaction(userId, async session => {
    const s = await ownedSession(userId, id, session, input.assignmentId); assertOpen(s);
    const q = s.questions.find(q => q.questionId === input.questionId && q.direction === 'CAMERA');
    if (!q) throw new AppError('Câu camera không thuộc phiên.', 400, 'INVALID_PRACTICE_QUESTION');
    if (!cameraUnlocked(s, q)) throw new AppError('Hãy trả lời mọi quiz của từ này trước khi mở camera.', 409, 'PRACTICE_CAMERA_LOCKED');
    const old = q.attempts.findIndex(a => a.optionId === input.attemptId);
    const dto = (index: number) => ({ correct: q.attempts[index].correct, attempts: index + 1,
      remaining: q.attempts[index].remaining, requeue: !q.attempts[index].correct });
    if (old >= 0) return dto(old);
    if (solved(q)) throw conflict();
    const receipt = await LearningEvent.findOne({ userId, topicId: s.topicId, entryId: q.targetEntryId,
      kind: 'CAMERA', 'camera.attemptId': input.attemptId, createdAt: { $gte: s.createdAt } }).session(session).lean();
    if (!receipt?.camera) throw new AppError('Kết quả camera không thuộc từ hoặc phiên hiện tại.', 400, 'INVALID_CAMERA_RECEIPT');
    const currentEntry = await DictionaryEntry.findById(q.targetEntryId).select('videoUrl').session(session).lean();
    const correct = receipt.camera.passed || (receipt.camera.bypass &&
      (['NO_CAMERA', 'PERMISSION_DENIED'].includes(receipt.camera.bypassReason ?? '') ||
      (receipt.camera.bypassReason === 'NO_TEMPLATE' && !await withSignTemplates([currentEntry?.videoUrl], () => signTemplateForVideo(currentEntry?.videoUrl)))));
    q.attempts.push({ optionId: input.attemptId, correct, remaining: 0 });
    q.attempts[q.attempts.length - 1].remaining = remaining(s);
    const saved = await PracticeSession.findOneAndUpdate({ _id: id, userId, status: 'OPEN', __v: s.__v, expiresAt: { $gt: new Date() } },
      { $set: { questions: s.questions }, $inc: { __v: 1 } }, { session, returnDocument: 'after', runValidators: true });
    if (!saved) throw conflict();
    return dto(q.attempts.length - 1);
  });
}

export async function completePracticeSession(userId: Types.ObjectId, id: Types.ObjectId, skipRemaining = false, assignmentId?: string): Promise<PracticeCompletion> {
  await ownedSession(userId, id);
  return userTransaction(userId, session => withCameraProgressBatch(async () => {
    const s = await ownedSession(userId, id, session, assignmentId);
    if (s.status === 'COMPLETED') return { summary: { score: s.completion!.summary.score, total: s.completion!.summary.total },
      updated: s.completion!.updated.map(row => ({ entryId: row.entryId, stage: row.stage, nextReviewAt: row.nextReviewAt, promoted: row.promoted })) };
    assertOpen(s);
    const topicFor = (entryId: string) => s.questions.find(q => String(q.targetEntryId) === entryId)?.topicId ?? s.topicId!;
    const topicIds = [...new Map(s.questions.map(q => {const topic = q.topicId ?? s.topicId!; return [String(topic), topic] as const;})).values()];
    if (await TopicEnrollment.countDocuments({userId, topicId: {$in: topicIds}}).session(session) !== topicIds.length)
      throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
    if (await Category.countDocuments({_id: {$in: topicIds}, status: CategoryStatus.ACTIVE}).session(session) !== topicIds.length)
      throw new AppError('Chủ đề không còn khả dụng.', 404, 'TOPIC_NOT_FOUND');
    const passed = practicePassedByEntry(s.questions.filter(q => q.direction !== 'CAMERA').map(q => ({ entryId: String(q.targetEntryId), direction: q.direction as 'WORD_TO_VIDEO' | 'VIDEO_TO_MEANING',
      correct: q.attempts[0]?.correct ?? false, attempts: q.attempts.length === 1 ? 1 : Math.max(2, q.attempts.length) })));
    const ids = [...passed.keys()].map(id => new Types.ObjectId(id));
    const entries = await DictionaryEntry.find({ _id: { $in: ids }, categoryId: {$in: topicIds}, status: EntryStatus.PUBLISHED }).select('videoUrl categoryId').session(session).lean();
    if (entries.length !== ids.length || entries.some(e => !e.categoryId.equals(topicFor(String(e._id))))) {
      throw new AppError('Từ không thuộc chủ đề hoặc không còn khả dụng.', 400, 'INVALID_PRACTICE_ENTRY');
    }
    const incomplete = s.questions.some(q => !solved(q) && (q.direction !== 'CAMERA' ||
      (q.required && !isCameraExempt(entries.find(e => String(e._id) === String(q.targetEntryId))))));
    if (incomplete && !skipRemaining) throw new AppError('Hãy hoàn thành quiz và camera hoặc chủ động bỏ qua.', 409, 'PRACTICE_INCOMPLETE');
    for (const q of s.questions.filter(q => q.direction === 'CAMERA' && q.required)) {
      const entryId = String(q.targetEntryId);
      if (!solved(q) && !isCameraExempt(entries.find(e => String(e._id) === entryId))) passed.set(entryId, false);
    }
    const progress = new Map((await WordProgress.find({ userId, entryId: { $in: ids } }).session(session).lean()).map(p => [String(p.entryId), p]));
    const now = new Date();
    const result: PracticeCompletion = { summary: { score: [...passed.values()].filter(Boolean).length, total: passed.size }, updated: [] };
    const writes: Parameters<typeof WordProgress.bulkWrite>[0] = [];
    const events: Record<string, unknown>[] = [];
    for (const [entryId, correct] of passed) {
      const previous = progress.get(entryId), promoted = practicePromotes(previous, correct);
      const entryTopic = topicFor(entryId);
      const cameraRequirement = promoted ? await assertCameraProgress(userId, entryTopic, new Types.ObjectId(entryId), previous, entries.find(entry => String(entry._id) === entryId), session, s.assignmentId) :
        s.assignmentId ? (await assignmentContext(userId, s.assignmentId, session)).cameraRequirement : undefined;
      const stage = promoted ? 'REMEMBERED' : isReviewDue(previous, now) ? 'REVIEW' : previous?.stage ?? 'LEARNING';
      const next = promoted ? nextReviewAt(FIRST_REMEMBER_STEP, now) : previous?.nextReviewAt ?? null;
      result.updated.push({ entryId, stage, nextReviewAt: next, promoted });
      if (promoted) writes.push({ updateOne: { filter: { userId, entryId: new Types.ObjectId(entryId) },
        update: { $set: { topicId: entryTopic, stage: 'REMEMBERED', reviewedAt: now, nextReviewAt: next, reviewStep: FIRST_REMEMBER_STEP,
          ...(s.assignmentId && cameraRequirement !== 'REQUIRED' && !previous?.assignmentMasteryWithoutCameraAt ? {assignmentMasteryWithoutCameraAt: now} : {}) } }, upsert: true } });
      events.push({ userId, topicId: entryTopic, entryId, ...(s.assignmentId ? {assignmentId: s.assignmentId, cameraRequirement} : {}), word: s.questions.find(q => String(q.targetEntryId) === entryId)!.word,
        // Colon keeps this namespace outside the legacy client-supplied practiceId pattern.
        topicName: s.questions.find(q => String(q.targetEntryId) === entryId)?.topicName ?? s.topicName, kind: 'PRACTICE', practiceId: `session:${id}`, stage, score: correct ? 10 : 0,
        applied: promoted, firstLearning: promoted && !previous });
    }
    if (writes.length) await WordProgress.bulkWrite(writes, { session });
    await LearningEvent.insertMany(events, { session });
    if (s.assignmentId) {
      const advanced = advanceAssignmentTiming(s.assignmentTiming!);
      s.assignmentTiming = {...advanced.timing, ended: true};
      await recordAssignmentWork(userId, s.assignmentId, session, advanced.added);
    }
    const newlyRemembered = result.updated.filter(row => row.promoted && progress.get(row.entryId)?.stage !== 'REMEMBERED').map(row => new Types.ObjectId(row.entryId));
    if (newlyRemembered.length) await recordAssignmentCompletion(userId, newlyRemembered, session);
    const saved = await PracticeSession.findOneAndUpdate({ _id: id, userId, status: 'OPEN', __v: s.__v, expiresAt: { $gt: new Date() } },
      { $set: { status: 'COMPLETED', completion: result, ...(s.assignmentId ? {assignmentTiming: s.assignmentTiming} : {}) }, $inc: { __v: 1 } }, { session });
    if (!saved) { if (s.expiresAt <= new Date()) throw expired(); throw conflict(); }
    return result;
  }));
}
