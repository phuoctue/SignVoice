import mongoose, {PipelineStage, Types} from 'mongoose';
import {AccountStatus, User} from '../models/User.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../models/Learning.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {ErrorCodes} from '../common/errors/errorCodes';
import {literalSearch} from '../validation/user-data.validation';
import {UserSettings} from '../models/UserSettings.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {DEFAULT_LEARNING_TIMEZONE, learningDay, learningTimezone, mongoLearningDay, shiftLearningDay} from './learning-day';

const budget = 5000;
const DAY = 86400000;
const STREAK_WINDOW_DAYS = 90;
const OVERVIEW_TTL = 60000;
const round = (value: number) => Math.round(value * 1000) / 1000;
const ratio = (part: number, whole: number) => whole > 0 ? round(Math.min(1, part / whole)) : 0;

export type TopicStatus = 'PUBLISHED' | 'HIDDEN';
/** The learning "HIDDEN" flag is the existing Category ARCHIVED status: learners already never see archived categories. */
export const topicStatus = (status: string): TopicStatus => status === CategoryStatus.ACTIVE ? 'PUBLISHED' : 'HIDDEN';
export const categoryStatus = (status: TopicStatus) => status === 'PUBLISHED' ? CategoryStatus.ACTIVE : CategoryStatus.ARCHIVED;
const notFound = (what: string) => new AppError(`${what} không tồn tại.`, 404, ErrorCodes.NOT_FOUND);

/** Real learners only: guests and DELETED accounts never count toward admin learning numbers. */
export const learnerFilter = {isGuest: {$ne: true}, status: {$ne: AccountStatus.DELETED}} as const;
/** Keeps rows whose `field` points at a real learner; one indexed _id lookup per row, no per-row queries from Node. */
export function realLearnerStages(field = '$userId'): (PipelineStage.Lookup | PipelineStage.Match | PipelineStage.Project)[] {
  return [
    {$lookup: {from: User.collection.name, let: {uid: field}, pipeline: [
      {$match: {$expr: {$eq: ['$_id', '$$uid']}, ...learnerFilter}}, {$project: {_id: 1}}, {$limit: 1}], as: '_learner'}},
    {$match: {_learner: {$ne: []}}}, {$project: {_learner: 0}},
  ];
}

type TopicStat = {learners: number; remembered: number; wordCount: number; completionRate: number};
/** Aggregates three bounded queries for a whole page of topics (learners, remembered words, published words). */
export async function topicStats(topicIds: Types.ObjectId[]): Promise<Map<string, TopicStat>> {
  const stats = new Map<string, TopicStat>(topicIds.map(id => [String(id), {learners: 0, remembered: 0, wordCount: 0, completionRate: 0}]));
  if (!topicIds.length) return stats;
  const [learners, remembered, words] = await Promise.all([
    TopicEnrollment.aggregate<{_id: Types.ObjectId; count: number}>([
      {$match: {topicId: {$in: topicIds}}}, ...realLearnerStages(), {$group: {_id: '$topicId', count: {$sum: 1}}},
    ]).option({maxTimeMS: budget}),
    WordProgress.aggregate<{_id: Types.ObjectId; count: number}>([
      {$match: {topicId: {$in: topicIds}, stage: 'REMEMBERED'}},
      {$group: {_id: {topic: '$topicId', user: '$userId'}, count: {$sum: 1}}},
      ...realLearnerStages('$_id.user'),
      {$group: {_id: '$_id.topic', count: {$sum: '$count'}}},
    ]).option({maxTimeMS: budget}),
    DictionaryEntry.aggregate<{_id: Types.ObjectId; count: number}>([
      {$match: {categoryId: {$in: topicIds}, status: 'PUBLISHED'}}, {$group: {_id: '$categoryId', count: {$sum: 1}}},
    ]).option({maxTimeMS: budget}),
  ]);
  for (const row of learners) stats.get(String(row._id))!.learners = row.count;
  for (const row of remembered) stats.get(String(row._id))!.remembered = row.count;
  for (const row of words) stats.get(String(row._id))!.wordCount = row.count;
  for (const stat of stats.values()) stat.completionRate = ratio(stat.remembered, stat.learners * stat.wordCount);
  return stats;
}

// ---------------------------------------------------------------- overview
type Overview = {learners: number; activeLast7Days: number; wordsRemembered: number; cameraPassRate: number;
  cameraAttempted: number; cameraPassed: number; cameraNotApplicable: {NO_CAMERA: number; PERMISSION_DENIED: number}; topTopics: {topicId: string; title: string; learners: number; completionRate: number}[]};
let overviewCache: {at: number; value: Promise<Overview>} | undefined;
export const resetAdminLearningCache = () => { overviewCache = undefined; };

async function computeOverview(now: Date): Promise<Overview> {
  const since = new Date(now.getTime() - 7 * DAY);
  const [enrollment, active, progress, notApplicable] = await Promise.all([
    TopicEnrollment.aggregate<{learners: {n: number}[]; topics: {_id: Types.ObjectId; count: number}[]}>([
      ...realLearnerStages(),
      {$facet: {learners: [{$group: {_id: '$userId'}}, {$count: 'n'}],
        topics: [{$group: {_id: '$topicId', count: {$sum: 1}}}, {$sort: {count: -1, _id: 1}}, {$limit: 20}]}},
    ]).option({maxTimeMS: budget}),
    LearningEvent.aggregate<{n: number}>([
      {$match: {createdAt: {$gte: since, $lte: now}}}, {$group: {_id: '$userId'}}, ...realLearnerStages('$_id'), {$count: 'n'},
    ]).option({maxTimeMS: budget}),
    WordProgress.aggregate<{remembered: number; attempted: number; passed: number}>([
      {$match: {$or: [{stage: 'REMEMBERED'}, {'camera.attempts': {$gt: 0}}]}},
      {$group: {_id: '$userId',
        remembered: {$sum: {$cond: [{$eq: ['$stage', 'REMEMBERED']}, 1, 0]}},
        attempted: {$sum: {$cond: [{$gt: ['$camera.attempts', 0]}, 1, 0]}},
        passed: {$sum: {$cond: [{$and: [{$gt: ['$camera.attempts', 0]}, {$ne: [{$type: '$camera.passedAt'}, 'missing']},
          {$ne: [{$type: '$camera.passedAt'}, 'null']}]}, 1, 0]}}}},
      ...realLearnerStages('$_id'),
      {$group: {_id: null, remembered: {$sum: '$remembered'}, attempted: {$sum: '$attempted'}, passed: {$sum: '$passed'}}},
    ]).option({maxTimeMS: budget}),
    LearningEvent.aggregate<{_id: string; count: number}>([
      {$match: {kind: 'CAMERA', 'camera.outcome': 'BYPASS', 'camera.bypassReason': {$in: ['NO_CAMERA', 'PERMISSION_DENIED']}}},
      {$group: {_id: {userId: '$userId', reason: '$camera.bypassReason'}, count: {$sum: 1}}},
      ...realLearnerStages('$_id.userId'),
      {$group: {_id: '$_id.reason', count: {$sum: '$count'}}},
    ]).option({maxTimeMS: budget}),
  ]);
  const topIds = (enrollment[0]?.topics ?? []).map(row => row._id);
  const topics = topIds.length
    ? await Category.find({_id: {$in: topIds}, status: CategoryStatus.ACTIVE}).select('name').maxTimeMS(budget).lean() : [];
  const named = new Map(topics.map(topic => [String(topic._id), topic.name]));
  const top = (enrollment[0]?.topics ?? []).filter(row => named.has(String(row._id))).slice(0, 5);
  const stats = await topicStats(top.map(row => row._id));
  const totals = progress[0] ?? {remembered: 0, attempted: 0, passed: 0};
  return {
    learners: enrollment[0]?.learners[0]?.n ?? 0, activeLast7Days: active[0]?.n ?? 0,
    wordsRemembered: totals.remembered, cameraPassRate: ratio(totals.passed, totals.attempted),
    cameraAttempted: totals.attempted, cameraPassed: totals.passed,
    cameraNotApplicable: {NO_CAMERA: notApplicable.find(row => row._id === 'NO_CAMERA')?.count ?? 0,
      PERMISSION_DENIED: notApplicable.find(row => row._id === 'PERMISSION_DENIED')?.count ?? 0},
    topTopics: top.map(row => ({topicId: String(row._id), title: named.get(String(row._id))!,
      learners: stats.get(String(row._id))!.learners, completionRate: stats.get(String(row._id))!.completionRate})),
  };
}
/** Whole-system aggregate: shared for 60 s (and between concurrent callers); failures are never cached. */
export function adminLearningOverview(now = new Date()): Promise<Overview> {
  if (overviewCache && now.getTime() - overviewCache.at < OVERVIEW_TTL) return overviewCache.value;
  const entry = {at: now.getTime(), value: computeOverview(now)};
  overviewCache = entry;
  entry.value.catch(() => { if (overviewCache === entry) overviewCache = undefined; });
  return entry.value;
}

// ------------------------------------------------------------------ topics
export async function listAdminTopics(query: {search?: string; status?: TopicStatus; page: number; limit: number}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = categoryStatus(query.status);
  if (query.search) filter.name = {$regex: literalSearch(query.search), $options: 'i'};
  const [rows, total] = await Promise.all([
    Category.find(filter).select('name description status sortOrder updatedAt').sort({sortOrder: 1, _id: 1})
      .skip((query.page - 1) * query.limit).limit(query.limit).maxTimeMS(budget).lean(),
    Category.countDocuments(filter).maxTimeMS(budget),
  ]);
  const stats = await topicStats(rows.map(row => row._id));
  const items = rows.map(row => {
    const stat = stats.get(String(row._id))!;
    return {id: String(row._id), title: row.name, description: row.description ?? '', wordCount: stat.wordCount,
      learners: stat.learners, completionRate: stat.completionRate, status: topicStatus(row.status), order: row.sortOrder,
      updatedAt: row.updatedAt};
  });
  return {items, total, page: query.page, limit: query.limit};
}

export type TopicPatch = {title?: string; description?: string; status?: TopicStatus; order?: number};
export async function updateAdminTopic(id: string, patch: TopicPatch, actor: {id: Types.ObjectId; role?: string; ip?: string; userAgent?: string}) {
  const set: Record<string, unknown> = {};
  if (patch.title !== undefined) set.name = patch.title;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.status !== undefined) set.status = categoryStatus(patch.status);
  if (patch.order !== undefined) set.sortOrder = patch.order;
  const updated = await mongoose.connection.transaction(async session => {
    const before = await Category.findById(id).select('name description status sortOrder').session(session).lean();
    if (!before) throw notFound('Chủ đề');
    const after = await Category.findOneAndUpdate({_id: id}, {$set: set, $inc: {mutationVersion: 1}},
      {returnDocument: 'after', runValidators: true, session}).select('name description status sortOrder updatedAt').lean();
    if (!after) throw notFound('Chủ đề');
    const was: Record<string, unknown> = {name: before.name, description: before.description ?? '', status: before.status, sortOrder: before.sortOrder};
    const now: Record<string, unknown> = {name: after.name, description: after.description ?? '', status: after.status, sortOrder: after.sortOrder};
    const changes = Object.fromEntries(Object.keys(set).filter(key => was[key] !== now[key]).map(key => [key, {from: was[key], to: now[key]}]));
    await AuditLog.create([{userId: actor.id, actorRole: actor.role, action: AuditAction.LEARNING_TOPIC_UPDATE, resourceType: 'Category',
      resourceId: after._id, details: {changes, via: 'admin-learning'}, ipAddress: actor.ip, userAgent: actor.userAgent, success: true}], {session});
    return after;
  });
  const stat = (await topicStats([updated._id])).get(String(updated._id))!;
  return {id: String(updated._id), title: updated.name, description: updated.description ?? '', wordCount: stat.wordCount,
    learners: stat.learners, completionRate: stat.completionRate, status: topicStatus(updated.status), order: updated.sortOrder,
    updatedAt: updated.updatedAt};
}

// ---------------------------------------------------------------- learners
/** Consecutive active calendar days ending today (or yesterday: today may not be studied yet). Capped by the 90-day window. */
export function streakFromDays(days: Iterable<string>, now: Date, timeZone = DEFAULT_LEARNING_TIMEZONE) {
  const set = new Set(days), today = learningDay(now, timeZone);
  let cursor = set.has(today) ? today : shiftLearningDay(today, -1), streak = 0;
  while (set.has(cursor) && streak <= STREAK_WINDOW_DAYS) { streak++; cursor = shiftLearningDay(cursor, -1); }
  return Math.min(streak, STREAK_WINDOW_DAYS);
}

/** Two queries for the whole page; normalize legacy timezone values before passing them to Mongo. */
async function learnerStreaks(ids: Types.ObjectId[], now: Date) {
  const result = new Map<string, number>();
  if (!ids.length) return result;
  const settings = await UserSettings.find({userId: {$in: ids}}).select('userId studyReminder.timezone').maxTimeMS(budget).lean();
  const zones = new Map(settings.map(row => [String(row.userId), learningTimezone(row.studyReminder?.timezone)]));
  const timezone = {$switch: {branches: ids.map(id => ({case: {$eq: ['$userId', id]}, then: zones.get(String(id)) || DEFAULT_LEARNING_TIMEZONE})), default: DEFAULT_LEARNING_TIMEZONE}};
  const since = new Date(+now - (STREAK_WINDOW_DAYS + 1) * DAY);
  const rows = await LearningEvent.aggregate<{_id: {user: Types.ObjectId; day: string}}>([
    {$match: {userId: {$in: ids}, entryId: {$ne: null}, createdAt: {$gte: since, $lte: now},
      $or: [{kind: 'SELF_RATED'}, {kind: 'PRACTICE', applied: true}]}},
    {$project: {userId: 1, date: mongoLearningDay('$createdAt', timezone)}},
    {$unionWith: {coll: LearningEvent.collection.name, pipeline: [
      {$match: {userId: {$in: ids}, kind: 'SENTENCE_REVIEWED', unitId: {$type: 'objectId'}, createdAt: {$gte: since, $lte: now}}},
      {$project: {userId: 1, date: mongoLearningDay('$createdAt', timezone)}},
    ]}},
    {$unionWith: {coll: ReviewQuiz.collection.name, pipeline: [
      {$match: {userId: {$in: ids}, status: 'COMPLETED', completedAt: {$gte: since, $lte: now},
        'result.source': {$in: ['sign-ai-camera', 'video-choice', 'video-recall']},
        'result.items': {$elemMatch: {entryId: {$type: 'string'}, score: {$in: [0, 10]}}}}},
      {$project: {userId: 1, date: mongoLearningDay('$completedAt', timezone)}},
    ]}},
    {$group: {_id: {user: '$userId', day: '$date'}}},
  ]).option({maxTimeMS: budget});
  for (const id of ids) result.set(String(id), streakFromDays(rows.filter(row => row._id.user.equals(id)).map(row => row._id.day), now, zones.get(String(id))));
  return result;
}

/** Per-user lookups that only ever run for the already-paged ids: no N+1 from Node. */
function learnerEnrichment(): PipelineStage.FacetPipelineStage[] {
  return [
    {$lookup: {from: WordProgress.collection.name, let: {uid: '$_id'}, pipeline: [
      {$match: {$expr: {$eq: ['$userId', '$$uid']}, stage: 'REMEMBERED'}},
      {$group: {_id: '$topicId', count: {$sum: 1}}}], as: '_remembered'}},
    {$lookup: {from: LearningEvent.collection.name, let: {uid: '$_id'}, pipeline: [
      {$match: {$expr: {$eq: ['$userId', '$$uid']}}}, {$sort: {createdAt: -1}}, {$limit: 1}, {$project: {createdAt: 1}}], as: '_last'}},
    {$project: {displayName: 1, email: 1, _remembered: 1, _last: 1}},
  ];
}

type LearnerRow = {_id: Types.ObjectId; displayName: string; email?: string; _remembered: {_id: Types.ObjectId; count: number}[];
  _last: {createdAt: Date}[]};
/** Safe default for internal callers too; only ADMIN receives an unmasked DTO. */
function learnerEmail(email: string | null | undefined, viewerRole?: string) {
  if (!email) return {email: null, emailMasked: false};
  if (viewerRole === 'ADMIN') return {email, emailMasked: false};
  const at = email.lastIndexOf('@');
  return {email: at > 0 ? `${email[0]}***${email.slice(at)}` : '***', emailMasked: true};
}

export async function listAdminLearners(query: {search?: string; page: number; limit: number}, now = new Date(), viewerRole?: string) {
  const match: Record<string, unknown> = {...learnerFilter};
  if (query.search) {
    const regex = {$regex: literalSearch(query.search), $options: 'i'};
    match.$or = viewerRole === 'ADMIN' ? [{displayName: regex}, {email: regex}] : [{displayName: regex}];
  }
  const [result] = await User.aggregate<{items: LearnerRow[]; count: {total: number}[]}>([
    {$match: match},
    {$lookup: {from: TopicEnrollment.collection.name, let: {uid: '$_id'}, pipeline: [
      {$match: {$expr: {$eq: ['$userId', '$$uid']}}}, {$limit: 1}, {$project: {_id: 1}}], as: '_enrolled'}},
    {$match: {_enrolled: {$ne: []}}},
    {$sort: {lastLoginAt: -1, _id: -1}},
    {$facet: {
      items: [{$skip: (query.page - 1) * query.limit}, {$limit: query.limit}, ...learnerEnrichment()],
      count: [{$count: 'total'}],
    }},
  ]).option({maxTimeMS: budget});
  const rows = result?.items ?? [];
  const [completed, streaks] = await Promise.all([completedTopics(rows.flatMap(row => row._remembered)), learnerStreaks(rows.map(row => row._id), now)]);
  const items = rows.map(row => ({userId: String(row._id), displayName: row.displayName, ...learnerEmail(row.email, viewerRole),
    wordsRemembered: row._remembered.reduce((sum, topic) => sum + topic.count, 0),
    streak: streaks.get(String(row._id)) || 0, lastActiveAt: row._last[0]?.createdAt ?? null,
    topicsCompleted: row._remembered.filter(topic => completed.has(String(topic._id)) && topic.count >= completed.get(String(topic._id))!).length}));
  return {items, total: result?.count[0]?.total ?? 0, page: query.page, limit: query.limit};
}
/** topicId -> published word count, only for ACTIVE topics with words (one query for the whole page). */
async function completedTopics(remembered: {_id: Types.ObjectId}[]) {
  const ids = [...new Map(remembered.map(row => [String(row._id), row._id])).values()];
  const result = new Map<string, number>();
  if (!ids.length) return result;
  const rows = await Category.aggregate<{_id: Types.ObjectId; words: number}>([
    {$match: {_id: {$in: ids}, status: CategoryStatus.ACTIVE}},
    {$lookup: {from: DictionaryEntry.collection.name, let: {topic: '$_id'}, pipeline: [
      {$match: {$expr: {$eq: ['$categoryId', '$$topic']}, status: 'PUBLISHED'}}, {$count: 'count'}], as: '_words'}},
    {$project: {words: {$ifNull: [{$first: '$_words.count'}, 0]}}},
  ]).option({maxTimeMS: budget});
  for (const row of rows) if (row.words > 0) result.set(String(row._id), row.words);
  return result;
}

export async function revealAdminLearnerEmail(userId: string, actor: {id: Types.ObjectId; role: string; ip?: string; userAgent?: string}) {
  const id = new Types.ObjectId(userId);
  const user = await User.findOne({_id: id, ...learnerFilter}).select('email').maxTimeMS(budget).lean();
  if (!user) throw notFound('Học viên');
  // Fail closed: no email leaves the service unless its audit entry was persisted.
  await AuditLog.create({userId: actor.id, actorRole: actor.role, action: AuditAction.LEARNING_EMAIL_REVEAL,
    resourceType: 'User', resourceId: id, ipAddress: actor.ip, userAgent: actor.userAgent, success: true});
  return {email: user.email ?? null};
}

export async function adminLearnerDetail(userId: string, now = new Date(), viewerRole?: string) {
  const id = new Types.ObjectId(userId);
  const user = await User.findOne({_id: id, ...learnerFilter}).select('displayName email lastLoginAt').maxTimeMS(budget).lean();
  if (!user) throw notFound('Học viên');
  const [enrollments, progress, last] = await Promise.all([
    TopicEnrollment.find({userId: id}).select('topicId createdAt').limit(500).maxTimeMS(budget).lean(),
    WordProgress.aggregate<{_id: Types.ObjectId; learning: number; remembered: number; review: number; cameraPassed: number}>([
      {$match: {userId: id}},
      {$group: {_id: '$topicId',
        learning: {$sum: {$cond: [{$eq: ['$stage', 'LEARNING']}, 1, 0]}},
        remembered: {$sum: {$cond: [{$eq: ['$stage', 'REMEMBERED']}, 1, 0]}},
        review: {$sum: {$cond: [{$eq: ['$stage', 'REVIEW']}, 1, 0]}},
        cameraPassed: {$sum: {$cond: [{$in: [{$type: '$camera.passedAt'}, ['missing', 'null']]}, 0, 1]}}}},
    ]).option({maxTimeMS: budget}),
    LearningEvent.find({userId: id}).sort({createdAt: -1}).limit(1).select('createdAt').maxTimeMS(budget).lean(),
  ]);
  const streaks = await learnerStreaks([id], now);
  const byTopic = new Map(progress.map(row => [String(row._id), row]));
  const ids = [...new Map([...enrollments.map(row => row.topicId), ...progress.map(row => row._id)].map(topic => [String(topic), topic])).values()];
  const [categories, stats] = await Promise.all([
    Category.find({_id: {$in: ids}}).select('name status sortOrder').maxTimeMS(budget).lean(), topicStats(ids)]);
  const enrolledAt = new Map(enrollments.map(row => [String(row.topicId), row.createdAt]));
  const topics = categories.sort((a, b) => a.sortOrder - b.sortOrder || String(a._id).localeCompare(String(b._id))).map(category => {
    const key = String(category._id), row = byTopic.get(key), wordCount = stats.get(key)!.wordCount, remembered = row?.remembered ?? 0;
    return {topicId: key, title: category.name, status: topicStatus(category.status), wordCount, learning: row?.learning ?? 0, remembered,
      review: row?.review ?? 0, cameraPassed: row?.cameraPassed ?? 0, progress: ratio(remembered, wordCount),
      completed: wordCount > 0 && remembered >= wordCount, enrolledAt: enrolledAt.get(key) ?? null};
  });
  return {learner: {userId: String(user._id), displayName: user.displayName, ...learnerEmail(user.email, viewerRole),
    wordsRemembered: progress.reduce((sum, row) => sum + row.remembered, 0), streak: streaks.get(String(id)) || 0,
    lastActiveAt: last[0]?.createdAt ?? null,
    topicsCompleted: topics.filter(topic => topic.completed && topic.status === 'PUBLISHED').length}, topics};
}
