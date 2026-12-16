import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import {requireActiveTrial} from '../common/middlewares/guest-trial.middleware';
import { requireAuth, requirePermanentAccount } from '../common/middlewares/auth.middleware';
import { AppError } from '../common/errors/AppError';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { PersonalWord, TopicEnrollment, WordProgress } from '../models/Learning.model';
import { recordPracticeResults } from '../services/learning-practice.service';
import { startPracticeSession, getPracticeSession, answerPracticeSession, answerCameraPracticeSession, completePracticeSession } from '../services/practice-session.service';
import { FIRST_REMEMBER_STEP, isReviewDue, nextReviewAt } from '../services/learning-schedule.service';
import { exploreTopics, enrolledTopics, objectId, pagination, regexLiteral, topicOrFail, topicWords, topicProgressSummary, PAGE_SIZE, TOPIC_PAGE_SIZE } from '../services/learning.service';
import { learningAdvice } from '../services/learning-coach.service';
import { analyzeLearningProgress } from '../services/learning-analysis.service';
import { learningAssistant } from '../services/learning-assistant.service';
import {startLearningAiJob,getLearningAiJob} from '../services/learning-ai-jobs.service';
import { learningHistory } from '../services/learning-history.service';
import { LearningEvent } from '../models/LearningEvent.model';
import { learningInsights, learningToday, learningDayWords } from '../services/learning-insights.service';
import { UserSettings } from '../models/UserSettings.model';
import { userTransaction } from '../services/user-data.service';
import { startReviewQuiz, getReviewQuiz, saveReviewAnswers, saveReviewCapture, submitReviewQuiz, hintReviewRecall, checkReviewRecall, assessReviewRecall } from '../services/review-quiz.service';
import { assertCameraProgress, cameraPolicy, recordCameraAttempt } from '../services/camera-practice.service';
import {SUMMARY_DEFAULT_PAGE_SIZE} from '../services/learning-progress-summary.service';
import {learningRetention} from '../services/learning-retention.service';
import reviewQueueRouter from './learning-review-queue.routes';
import mistakesRouter from './learning-mistakes.routes';
import {readStudyCursor, updateStudyCursor} from '../services/learning-cursor.service';
import {assignmentContext, recordAssignmentLesson, recordAssignmentCompletion} from '../services/assignment-context.service';

const router = Router();
const rewardMutations = new Set([
  'POST /topics/:id/start', 'PATCH /words/:id/progress', 'POST /topics/:id/practice-results',
  'POST /practice-sessions/:id/complete', 'POST /quizzes/:id/submit', 'PATCH /weekly-goal', 'PATCH /goals',
]);
router.use(requireAuth);
router.use((req, res, next) => {
  if (req.method !== 'GET') res.once('finish', () => {
    // Topic start also captures pending eligible history; use matched routes to preserve URL variants.
    if (res.statusCode < 400 && !req.user!.isGuest && rewardMutations.has(`${req.method} ${req.route?.path}`)) void import('../services/rewards.service')
      .then(service => service.evaluateRewards(req.user!.id)).catch(() => console.warn('Rewards evaluation deferred.'));
  });
  next();
});
router.use((req, res, next) => {
  const publicPreview = req.method === 'GET' && (req.path === '/topics' ||
    /^\/topics\/[a-f0-9]{24}$/i.test(req.path) && (!req.query.stage || req.query.stage === 'ALL'));
  if (publicPreview) return next();
  return requireActiveTrial(req, res, next);
});
router.use('/my-words', requirePermanentAccount);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
const pageSchema = z.coerce.number().int().min(1).max(10000).default(1);
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError('Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.', 400, 'INVALID_LEARNING_INPUT');
  return parsed.data;
}
const querySchema = z.object({ page: pageSchema, search: z.string().trim().max(80).default('') });
const stageSchema = z.enum(['LEARNING', 'REMEMBERED', 'REVIEW']);
const optionalStage = z.enum(['ALL', 'LEARNING', 'REMEMBERED', 'REVIEW']).default('ALL');
const assignmentIdSchema = z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase()).optional();
router.use('/review', reviewQueueRouter);
router.use('/mistakes', mistakesRouter);

router.get('/camera-policy', wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({ success: true, data: cameraPolicy() });
}));

router.get('/insights', wrap(async (req, res) => {
  const query = parse(z.object({ days: z.enum(['7', '30']).default('7'), page: pageSchema }).strict(), req.query);
  return res.json({ success: true, data: await learningInsights(req.user!.id, query.days === '30' ? 30 : 7, query.page) });
}));
router.get('/today', wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({ success: true, data: await learningToday(req.user!.id) });
}));
router.get('/retention', wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({success: true, data: await learningRetention(req.user!.id)});
}));
router.patch('/weekly-goal', wrap(async (req, res) => {
  const goal = parse(z.object({unit: z.enum(['words', 'minutes']), target: z.number().int().min(1).max(2000)}).strict(), req.body);
  await userTransaction(req.user!.id, session => UserSettings.updateOne({userId: req.user!.id}, {$set: {weeklyGoal: goal}}, {upsert: true, runValidators: true, session}));
  return res.json({success: true, data: goal});
}));
router.get('/activity', wrap(async (req, res) => {
  const query = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), kind: z.enum(['learned', 'reviewed']).default('learned'), page: pageSchema }).strict(), req.query);
  return res.json({ success: true, data: await learningDayWords(req.user!.id, query.date, query.kind, query.page) });
}));
router.patch('/goals', wrap(async (req, res) => {
  const goals = parse(z.object({ newWords: z.number().int().min(1).max(100), reviewWords: z.number().int().min(1).max(200) }).strict(), req.body);
  await userTransaction(req.user!.id, session => UserSettings.updateOne({ userId: req.user!.id }, { $set: { learningGoals: goals } }, { upsert: true, runValidators: true, session }));
  return res.json({ success: true, data: goals });
}));

router.get('/history', wrap(async (req, res) => {
  const query = parse(querySchema.extend({ entryId: z.string().regex(/^[a-f0-9]{24}$/i).optional(), pageSize: z.coerce.number().int().refine(value => [10, 20, 50].includes(value)).default(10), cursor: z.string().min(1).max(200).optional() }).strict(), req.query);
  return res.json({ success: true, data: await learningHistory(req.user!.id, query.page, query.search,
    query.entryId ? objectId(query.entryId) : undefined, query.pageSize, query.cursor) });
}));

router.get('/topics', wrap(async (req, res) => {
  const query = parse(querySchema, req.query);
  return res.json({ success: true, data: await exploreTopics(req.user!.id, query.page, query.search) });
}));
router.get('/progress', wrap(async (req, res) => {
  const page = parse(pageSchema, req.query.page);
  const stage = parse(optionalStage, req.query.stage);
  return res.json({ success: true, data: await enrolledTopics(req.user!.id, page, stage === 'ALL' ? undefined : stage.toLowerCase()) });
}));
const summaryRateLimit = rateLimit({windowMs: 60000, limit: 60, keyGenerator: req => String(req.user!.id),
  standardHeaders: true, legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError('Bạn tải tiến độ quá nhanh. Vui lòng thử lại sau.', 429, 'PROGRESS_SUMMARY_RATE_LIMITED'))});
router.get('/progress/summary', summaryRateLimit, wrap(async (req, res) => {
  const query = parse(z.object({
    page: pageSchema,
    pageSize: z.coerce.number().int().min(1).max(200).default(SUMMARY_DEFAULT_PAGE_SIZE),
    parentId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  }).strict(), req.query);
  return res.json({ success: true, data: await topicProgressSummary(req.user!.id, query.page, query.pageSize,
    query.parentId ? objectId(query.parentId) : undefined) });
}));
router.get('/topics/:id', wrap(async (req, res) => {
  const assignmentId = parse(assignmentIdSchema, req.query.assignmentId);
  const stage = parse(z.enum(['ALL', 'UNSEEN', 'LEARNING', 'REMEMBERED', 'REVIEW']).default('ALL'), req.query.stage);
  const inlineThumbs = parse(z.enum(['0', '1']).default('1'), req.query.inlineThumbs) === '1';
  return res.json({ success: true, data: await topicWords(req.user!.id, objectId(req.params.id), parse(pageSchema, req.query.page), stage === 'ALL' ? undefined : stage, { inlineThumbs, assignmentId }) });
}));
router.post('/topics/:id/start', wrap(async (req, res) => {
  const {assignmentId} = parse(z.object({assignmentId: assignmentIdSchema}).strict(), req.body ?? {});
  const topicId = objectId(req.params.id);
  const topic = await topicOrFail(topicId);
  if (!await DictionaryEntry.exists({ categoryId: topicId, status: EntryStatus.PUBLISHED })) throw new AppError('Chủ đề chưa có từ để học.', 409, 'EMPTY_TOPIC');
  try {
    await userTransaction(req.user!.id, async session => {
      if (assignmentId) await assignmentContext(req.user!.id, assignmentId, session, topicId);
      const enrolled = await TopicEnrollment.updateOne({ userId: req.user!.id, topicId }, { $setOnInsert: { userId: req.user!.id, topicId } }, { upsert: true, session });
      if (enrolled.upsertedCount) await LearningEvent.create([{ userId: req.user!.id, topicId,
        kind: 'TOPIC_STARTED', topicName: topic.name }], { session });
      if (assignmentId) await recordAssignmentLesson(req.user!.id, objectId(assignmentId), session);
    });
  } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  return res.json({ success: true, data: { enrolled: true } });
}));
const ownerKey = (req: Request) => String(req.user!.id);
const sessionRateLimit = (limit: number) => rateLimit({ windowMs: 60000, limit, keyGenerator: ownerKey,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.' } } });
const practiceSessionLimit = sessionRateLimit(20);
const cursorWriteLimit = sessionRateLimit(60);
router.get('/topics/:id/cursor', sessionRateLimit(120), wrap(async (req, res) => {
  const query = parse(z.object({entryId: z.string().regex(/^[a-f0-9]{24}$/i).optional(), assignmentId: assignmentIdSchema}).strict(), req.query);
  return res.json({success: true, data: await readStudyCursor(req.user!.id, objectId(req.params.id), query.entryId?.toLowerCase(), query.assignmentId)});
}));
router.patch('/topics/:id/cursor', cursorWriteLimit, wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  const body = parse(z.object({entryId: z.string().regex(/^[a-f0-9]{24}$/i), expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1), assignmentId: assignmentIdSchema}).strict(), req.body);
  const result = await updateStudyCursor(req.user!.id, objectId(req.params.id), objectId(body.entryId), body.expectedVersion, body.assignmentId);
  return res.status(result.conflict ? 409 : 200).json({success: !result.conflict, data: result.cursor,
    ...(result.conflict ? {error: {code: 'CURSOR_CONFLICT', message: 'Vị trí đã thay đổi trên thiết bị khác.'}} : {})});
}));
router.post('/topics/:id/camera-attempts', sessionRateLimit(60), wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({ success: true, data: await recordCameraAttempt(req.user!.id, objectId(req.params.id), req.body) });
}));
router.post('/topics/:id/practice-sessions', practiceSessionLimit, wrap(async (req, res) => {
  const body = parse(z.object({ page: z.number().int().min(1).max(10000), review: z.boolean().optional(), seedSalt: z.string().max(32).optional(), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await startPracticeSession(req.user!.id, objectId(req.params.id), body) });
}));
router.get('/practice-sessions/:id', wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({ success: true, data: await getPracticeSession(req.user!.id, objectId(req.params.id)) });
}));
router.post('/practice-sessions/:id/answers', sessionRateLimit(120), wrap(async (req, res) => {
  const body = parse(z.object({ questionId: z.string().uuid(), optionId: z.string().uuid(), attempt: z.number().int().min(1).max(5), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await answerPracticeSession(req.user!.id, objectId(req.params.id), body) });
}));
router.post('/practice-sessions/:id/camera-results', sessionRateLimit(120), wrap(async (req, res) => {
  const body = parse(z.object({ questionId: z.string().uuid(), attemptId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await answerCameraPracticeSession(req.user!.id, objectId(req.params.id), body) });
}));
router.post('/practice-sessions/:id/complete', sessionRateLimit(20), wrap(async (req, res) => {
  const body = parse(z.object({ skipRemaining: z.boolean().optional(), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await completePracticeSession(req.user!.id, objectId(req.params.id), body.skipRemaining, body.assignmentId) });
}));
router.patch('/words/:id/progress', sessionRateLimit(120), wrap(async (req, res) => {
  const { stage, assignmentId } = parse(z.object({ stage: stageSchema, assignmentId: assignmentIdSchema }).strict(), req.body);
  const entry = await DictionaryEntry.findOne({ _id: objectId(req.params.id), status: EntryStatus.PUBLISHED }).select('categoryId word videoUrl').lean();
  if (!entry) throw new AppError('Từ không còn khả dụng.', 404, 'WORD_NOT_FOUND');
  const topic = await topicOrFail(entry.categoryId);
  const progress = await userTransaction(req.user!.id, async session => {
    if (assignmentId) {
      await assignmentContext(req.user!.id, assignmentId, session, entry.categoryId, [entry._id]);
      await TopicEnrollment.updateOne({userId: req.user!.id, topicId: entry.categoryId}, {$setOnInsert: {userId: req.user!.id, topicId: entry.categoryId}}, {upsert: true, session});
    } else if (!await TopicEnrollment.exists({ userId: req.user!.id, topicId: entry.categoryId }).session(session)) throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
    const previous = await WordProgress.findOne({ userId: req.user!.id, entryId: entry._id }).session(session);
    const cameraRequirement = stage !== 'LEARNING' ? await assertCameraProgress(req.user!.id, entry.categoryId, entry._id, previous, entry, session, assignmentId ? objectId(assignmentId) : undefined) :
      assignmentId ? (await assignmentContext(req.user!.id, assignmentId, session)).cameraRequirement : undefined;
    if (assignmentId) await recordAssignmentLesson(req.user!.id, objectId(assignmentId), session);
    const reviewing = isReviewDue(previous);
    if (reviewing && stage !== 'REVIEW') throw new AppError('Hãy hoàn tất quiz camera để cập nhật từ ôn tập.', 409, 'QUIZ_REQUIRED');
    // Idempotent: repeating "remembered" on a not-yet-due word must not push the review date or add history.
    if (previous?.stage === 'REMEMBERED' && stage === 'REMEMBERED') return previous;
    if (!previous || previous.stage !== stage) await LearningEvent.create([{ userId: req.user!.id,
      topicId: entry.categoryId, entryId: entry._id, word: entry.word, topicName: topic.name,
      kind: 'SELF_RATED', stage, firstLearning: !previous, ...(assignmentId ? {assignmentId, cameraRequirement} : {}) }], { session });
    const now = new Date();
    const updated = await WordProgress.findOneAndUpdate({ userId: req.user!.id, entryId: entry._id }, {
      $set: { topicId: entry.categoryId, stage, reviewedAt: now, nextReviewAt: stage === 'REMEMBERED' ? nextReviewAt(FIRST_REMEMBER_STEP, now) : null,
        ...(stage === 'REMEMBERED' ? { reviewStep: FIRST_REMEMBER_STEP, ...(assignmentId && cameraRequirement !== 'REQUIRED' && !previous?.assignmentMasteryWithoutCameraAt ? {assignmentMasteryWithoutCameraAt: now} : {}) } : stage === 'LEARNING' ? { reviewStep: 0 } : {}) },
    }, { upsert: true, returnDocument: 'after', runValidators: true, session });
    if (stage === 'REMEMBERED' && previous?.stage !== 'REMEMBERED') await recordAssignmentCompletion(req.user!.id, [entry._id], session);
    return updated;
  });
  return res.json({ success: true, data: progress });
}));
const practiceSchema = z.object({
  assignmentId: assignmentIdSchema,
  practiceId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  results: z.array(z.object({
    entryId: z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase()),
    direction: z.enum(['WORD_TO_VIDEO', 'VIDEO_TO_MEANING']),
    correct: z.boolean(),
    attempts: z.number().int().min(1).max(5),
  }).strict()).min(1).max(20),
}).strict();
router.post('/topics/:id/practice-results', sessionRateLimit(30), wrap(async (req, res) => {
  const body = parse(practiceSchema, req.body);
  const { updated, replayed } = await recordPracticeResults(req.user!.id, objectId(req.params.id), body.practiceId, body.results, body.assignmentId);
  return res.json({ success: true, data: { updated, replayed } });
}));

const quizLimit = sessionRateLimit(15);
const quizInteractionLimit = sessionRateLimit(120);
router.post('/topics/:id/quiz', quizLimit, wrap(async (req, res) => {
  const { format, assignmentId } = parse(z.object({ format: z.enum(['CAMERA', 'VIDEO_CHOICE', 'VIDEO_RECALL']).default('CAMERA'), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await startReviewQuiz(req.user!.id, objectId(req.params.id), format, assignmentId) });
}));
router.get('/quizzes/:id', wrap(async (req, res) => {
  return res.json({ success: true, data: await getReviewQuiz(req.user!.id, objectId(req.params.id)) });
}));
router.patch('/quizzes/:id/answers', quizInteractionLimit, wrap(async (req, res) => {
  const { answers, assignmentId } = parse(z.object({ answers: z.array(z.string().trim().max(1000)).min(1).max(TOPIC_PAGE_SIZE), assignmentId: assignmentIdSchema }).strict(), req.body);
  return res.json({ success: true, data: await saveReviewAnswers(req.user!.id, objectId(req.params.id), answers, assignmentId) });
}));
const recallWordId=z.string().regex(/^[a-f0-9]{24}$/i);
router.post('/quizzes/:id/hint', quizInteractionLimit, wrap(async(req,res)=>{
  const {entryId,assignmentId}=parse(z.object({entryId:recallWordId,assignmentId:assignmentIdSchema}).strict(),req.body);
  return res.json({success:true,data:await hintReviewRecall(req.user!.id,objectId(req.params.id),entryId,assignmentId)});
}));
router.post('/quizzes/:id/check', quizInteractionLimit, wrap(async(req,res)=>{
  const body=parse(z.object({entryId:recallWordId,answer:z.string().trim().max(200),skip:z.boolean().default(false),assignmentId:assignmentIdSchema}).strict(),req.body);
  return res.json({success:true,data:await checkReviewRecall(req.user!.id,objectId(req.params.id),body.entryId,body.answer,body.skip,body.assignmentId)});
}));
router.post('/quizzes/:id/assessment', quizInteractionLimit, wrap(async(req,res)=>{
  const body=parse(z.object({entryId:recallWordId,assessment:z.enum(['SAME_MEANING','REVIEW']),assignmentId:assignmentIdSchema}).strict(),req.body);
  return res.json({success:true,data:await assessReviewRecall(req.user!.id,objectId(req.params.id),body.entryId,body.assessment,body.assignmentId)});
}));
router.patch('/quizzes/:id/captures', quizInteractionLimit, wrap(async (req, res) => {
  const body = parse(z.object({ entryId: z.string().regex(/^[a-f0-9]{24}$/i).transform(value => value.toLowerCase()), recognizedLabel: z.string().trim().max(200),
    cameraAttemptId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(), selfCheck: z.boolean().optional(), correct: z.boolean().optional(),
    bypassReason: z.enum(['NO_CAMERA', 'PERMISSION_DENIED', 'NO_TEMPLATE', 'CAMERA_DISABLED']).optional(),
    score: z.unknown().optional(), quality: z.unknown().optional(), durationMs: z.unknown().optional(), assignmentId: assignmentIdSchema }).strict(), req.body);
  const {entryId, recognizedLabel, assignmentId, ...metrics} = body;
  return res.json({ success: true, data: await saveReviewCapture(req.user!.id, objectId(req.params.id), entryId, recognizedLabel, metrics, assignmentId) });
}));
router.post('/quizzes/:id/submit', quizLimit, wrap(async (req, res) => {
  const {assignmentId} = parse(z.object({assignmentId: assignmentIdSchema}).strict(), req.body);
  return res.json({ success: true, data: await submitReviewQuiz(req.user!.id, objectId(req.params.id), assignmentId) });
}));

const aiRequestSchema=z.object({async:z.literal(true).optional(),requestKey:z.string().regex(/^[a-f0-9]{32}$/).optional()}).strict()
  .refine(value=>value.async ? !!value.requestKey : !value.requestKey);
router.post('/quizzes/:id/advice', sessionRateLimit(3), wrap(async (req, res) => {
  const body = parse(aiRequestSchema, req.body);
  if (!body.async) throw new AppError('Nhận xét quiz cần tác vụ nền.', 400, 'INVALID_AI_REQUEST');
  const id = objectId(req.params.id);
  const quiz = await getReviewQuiz(req.user!.id, id);
  if (!['VIDEO_CHOICE','VIDEO_RECALL'].includes(quiz.kind || '') || quiz.status !== 'COMPLETED') throw new AppError('Hãy hoàn tất quiz trước khi xem nhận xét AI.', 409, 'QUIZ_INCOMPLETE');
  return res.status(202).json({ success: true, data: startLearningAiJob(req.user!.id, 'quiz', body.requestKey!, id) });
}));
router.get('/ai-jobs/:id', wrap(async (req,res)=>{
  const id=parse(z.string().uuid(),req.params.id);
  return res.json({success:true,data:getLearningAiJob(req.user!.id,id)});
}));

router.get('/assistant', sessionRateLimit(12), wrap(async (req, res) => {
  parse(z.object({}).strict(), req.query);
  return res.json({success:true,data:await learningAssistant(req.user!.id)});
}));

router.post('/coach', sessionRateLimit(6), wrap(async (req, res) => {
  const body=parse(aiRequestSchema,req.body);
  if(body.async)return res.status(202).json({success:true,data:startLearningAiJob(req.user!.id,'coach',body.requestKey!)});
  return res.json({ success: true, data: await learningAdvice(req.user!.id) });
}));

router.post('/analysis', sessionRateLimit(3), wrap(async (req, res) => {
  const body=parse(aiRequestSchema,req.body);
  if(body.async)return res.status(202).json({success:true,data:startLearningAiJob(req.user!.id,'analysis',body.requestKey!)});
  return res.json({ success: true, data: await analyzeLearningProgress(req.user!.id) });
}));

const safeMedia = (value: string) => {
  if (!value) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
};
const personalSchema = z.object({
  word: z.string().trim().min(1).max(100),
  definition: z.string().trim().min(1).max(2000),
  usageExample: z.string().trim().max(1000).default(''),
  notes: z.string().trim().max(2000).default(''),
  imageUrl: z.string().max(1500000).refine(value => safeMedia(value) || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)).default(''),
  videoUrl: z.string().max(2000).refine(safeMedia).default(''),
}).strict();
const personalPatchSchema = personalSchema.partial().extend({
  usageExample: personalSchema.shape.usageExample.removeDefault().optional(),
  notes: personalSchema.shape.notes.removeDefault().optional(),
  imageUrl: personalSchema.shape.imageUrl.removeDefault().optional(),
  videoUrl: personalSchema.shape.videoUrl.removeDefault().optional(),
});

router.get('/my-words', wrap(async (req, res) => {
  const { page, search } = parse(querySchema, req.query);
  const filter = { userId: req.user!.id, ...(search ? { word: { $regex: regexLiteral(search), $options: 'i' } } : {}) };
  const [items, total] = await Promise.all([
    PersonalWord.find(filter).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    PersonalWord.countDocuments(filter),
  ]);
  return res.json({ success: true, data: { items, pagination: pagination(page, total) } });
}));
router.post('/my-words', wrap(async (req, res) => {
  const body = parse(personalSchema, req.body);
  const word = await userTransaction(req.user!.id, async session => {
    const [created] = await PersonalWord.create([{ ...body, userId: req.user!.id }], {session});
    return created;
  });
  return res.status(201).json({ success: true, data: word });
}));
router.patch('/my-words/:id', wrap(async (req, res) => {
  const body = parse(personalPatchSchema, req.body);
  const id = objectId(req.params.id);
  const word = await userTransaction(req.user!.id, async session => PersonalWord.findOneAndUpdate({ _id: id, userId: req.user!.id }, { $set: body }, { returnDocument: 'after', runValidators: true, session }));
  if (!word) throw new AppError('Không tìm thấy từ của bạn.', 404, 'PERSONAL_WORD_NOT_FOUND');
  return res.json({ success: true, data: word });
}));
router.delete('/my-words/:id', wrap(async (req, res) => {
  const id = objectId(req.params.id);
  const result = await userTransaction(req.user!.id, async session => PersonalWord.deleteOne({ _id: id, userId: req.user!.id }, {session}));
  if (!result.deletedCount) throw new AppError('Không tìm thấy từ của bạn.', 404, 'PERSONAL_WORD_NOT_FOUND');
  return res.json({ success: true });
}));
export default router;
