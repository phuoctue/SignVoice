import {once} from 'node:events';
import type {Response} from 'express';
import type {Model, Types} from 'mongoose';
import {User} from '../models/User.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress} from '../models/Class.model';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {UserSettings} from '../models/UserSettings.model';
import {Favorite} from '../models/Favorite.model';
import {Conversation} from '../models/Conversation.model';
import {SearchHistory} from '../models/SearchHistory.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {WordProgress, PersonalWord, TopicEnrollment} from '../models/Learning.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {PracticeSession} from '../models/PracticeSession.model';
import {SignCollection, SignNote} from '../models/SignCollection.model';
import {RewardGrant} from '../models/Reward.model';
import {SentenceProgress, SentenceExercise} from '../models/SentenceProgress.model';
import {AppError} from '../common/errors/AppError';
import {conversationDto, missing, safeUser} from './user-data.service';

const exportFailure = () => new AppError('Chưa xuất được dữ liệu. Dữ liệu lớn hoặc máy chủ đang bận; vui lòng thử lại.', 503, 'EXPORT_UNAVAILABLE');
const queryBudgetMs = 5000;
const totalBudgetMs = 60000;
type Row = Record<string, unknown>;
type Group = {key: string; model: {modelName: string}; select?: string; sort?: Record<string, 1 | -1>; dto?: (row: Row) => Row; filter?: (id: Types.ObjectId) => Row; classroom?: boolean};

function reviewDto(row: Row) {
  return {...row, questions: (row.questions as Row[] | undefined)?.map(question => {
    const {correctOptionId, ...safe} = question;
    void correctOptionId;
    if (row.kind === 'VIDEO_CHOICE' || row.kind === 'VIDEO_RECALL') {
      delete safe.word; delete safe.aliases; delete safe.definition; delete safe.usageExample;
    }
    return safe;
  })};
}
function practiceDto(row: Row) {
  return {...row, questions: (row.questions as Row[] | undefined)?.map(question => {
    const {targetEntryId, ...safe} = question;
    void targetEntryId;
    if (question.direction === 'VIDEO_TO_MEANING') delete safe.word;
    return safe;
  })};
}
const groups: Group[] = [
  {key: 'classMemberships', model: ClassMembership, classroom: true, select: '-_id classId role state classAlias consentAt consentVersion eligibilityConfirmedAt joinedAt pendingExpiresAt',
    dto: row => row.state === 'REMOVED' ? {classId: row.classId, state: row.state} : row},
  {key: 'assignmentProgress', model: AssignmentProgress, classroom: true,
    select: '-_id assignmentId cameraNotApplicable cameraNotApplicableReason lastNudgeAt startedAt completedAt activeSeconds attempts answered correct'},
  {key: 'assignmentsCreated', model: Assignment, classroom: true, filter: id => ({createdBy: id}), select: '_id classId title kind dueAt items', dto: row => ({
    assignmentId: String(row._id), classId: row.classId, title: row.title, kind: row.kind, dueAt: row.dueAt, itemCount: (row.items as unknown[]).length,
  })},
  {key: 'teacherProfile', model: TeacherApplication, classroom: true, select: '-_id status organisation message reviewedAt reviewReason', dto: row => ({
    status: row.status, organization: row.organisation, contactNote: row.message, reviewedAt: row.reviewedAt, reviewReason: row.reviewReason,
  })},
  {key: 'classesOwned', model: Classroom, classroom: true, filter: id => ({ownerUserId: id}), select: '_id name level joinMode status createdAt', dto: row => {
    const {_id, ...rest} = row; return {classId: String(_id), ...rest};
  }},
  {key: 'classInvitations', model: ClassInvitation, classroom: true, select: '-_id classId expiresAt createdAt'},
  {key: 'collectionTeachingGrants', model: CollectionTeachingGrant, select: '-shareToken -__v', filter: id => ({$or: [{ownerId: id}, {teacherId: id}]})},
  {key: 'teacherApplications', model: TeacherApplication, select: '-userId -reviewedBy -activeClassCount -__v'},
  {key: 'favorites', model: Favorite, select: 'entryId notes createdAt updatedAt'},
  {key: 'conversations', model: Conversation, sort: {createdAt: -1}, dto: row => conversationDto(row as Parameters<typeof conversationDto>[0])},
  {key: 'searchHistory', model: SearchHistory, select: 'entryId viewedAt'},
  {key: 'learningHistory', model: LearningEvent, sort: {createdAt: -1, _id: -1}},
  {key: 'learningProgress', model: WordProgress},
  {key: 'signCollections', model: SignCollection},
  {key: 'signNotes', model: SignNote},
  {key: 'personalWords', model: PersonalWord},
  {key: 'enrollments', model: TopicEnrollment},
  {key: 'reviews', model: ReviewQuiz, select: '-userId -__v -gradingToken', dto: reviewDto},
  {key: 'practiceSessions', model: PracticeSession, dto: practiceDto},
  {key: 'rewards', model: RewardGrant, select: 'name description icon kind status grantedAt claimedAt equipped avatarKey frameStyle message'},
  {key: 'sentenceProgress', model: SentenceProgress, select: 'unitId contentVersion unlockedAt stage seen meaningCorrect orderCorrect attempts firstTryCorrect reviewStep nextReviewAt createdAt updatedAt'},
  {key: 'sentenceExercises', model: SentenceExercise, select: 'unitId contentVersion type mode assignmentId progressAttempts expiresAt purgeAt submission correct answeredAt createdAt updatedAt'},
];

/** Cancel waiting as well as DB work; a slow/disconnected client cannot retain an export. */
async function abortable<T>(operation: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let aborted: () => void;
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
      aborted = () => reject(signal.reason);
      signal.addEventListener('abort', aborted, {once: true});
    })]);
  } finally { signal.removeEventListener('abort', aborted!); }
}

/** One JSON document; memory is bounded by one cursor batch and one serialized document. */
export async function streamUserExport(userId: Types.ObjectId, res: Response, classroomOnly = false): Promise<void> {
  const startedAt = Date.now(), controller = new AbortController(), {signal} = controller;
  let failureCode = 'EXPORT_UNAVAILABLE';
  const timer = setTimeout(() => { failureCode = 'EXPORT_TIMEOUT'; controller.abort(exportFailure()); }, totalBudgetMs);
  const disconnected = () => { if (!res.writableFinished) { failureCode = 'EXPORT_DISCONNECTED'; controller.abort(exportFailure()); } };
  res.on('close', disconnected);
  let phase = 'preflight';
  async function write(text: string) {
    signal.throwIfAborted();
    if (!res.write(text)) await once(res, 'drain', {signal});
  }
  try {
    const user = await abortable(User.findById(userId).maxTimeMS(queryBudgetMs).exec(), signal);
    if (!user) throw missing();
    const account = classroomOnly ? {} : {
      profile: await abortable(safeUser(user), signal),
      settings: await abortable(UserSettings.findOne({userId}).maxTimeMS(queryBudgetMs).exec(), signal),
    };
    res.type('application/json');
    phase = 'stream';
    await write(`{"success":true,"data":${JSON.stringify({...account, exportVersion: 2}).slice(0, -1)}`);
    for (const group of groups) {
      if (classroomOnly && !group.classroom) continue;
      signal.throwIfAborted();
      // Hydrate only this batch to preserve v1 defaults and DTOs for legacy documents.
      const query = (group.model as Model<Row>).find(group.filter ? group.filter(userId) : {userId}).select(group.select ?? '-userId -__v').maxTimeMS(queryBudgetMs).setOptions({signal});
      if (group.sort) query.sort(group.sort);
      const cursor = query.cursor({batchSize: 10});
      try {
        await write(`,${JSON.stringify(group.key)}:[`);
        let first = true;
        let document = await abortable(cursor.next(), signal);
        while (document) {
          const batch: Row[] = [];
          do {
            batch.push(document.toJSON() as Row);
            document = await abortable(cursor.next(), signal);
          } while (document && group.key === 'classMemberships' && batch.length < 10);
          const classes = group.key === 'classMemberships' ? new Map((await abortable(Classroom.find({_id: {$in: batch.map(row => row.classId)}})
            .select('name ownerUserId').maxTimeMS(queryBudgetMs).lean().exec(), signal)).map(row => [String(row._id), row])) : undefined;
          for (const row of batch) {
            const classroom = classes?.get(String(row.classId));
            if (classes && row.role === 'TEACHER' && (row.state !== 'ACTIVE' || !classroom?.ownerUserId.equals(userId))) continue;
            if (classes && row.state !== 'REMOVED') row.className = classroom?.name ?? '';
            await write(`${first ? '' : ','}${JSON.stringify(group.dto ? group.dto(row) : row)}`);
            first = false;
          }
        }
        await write(']');
      } finally { await cursor.close(); }
    }
    await write(`,"exportedAt":${JSON.stringify(new Date().toISOString())}}}`);
    res.end();
  } catch (error) {
    console.error(JSON.stringify({event: 'user_export_failed', phase, code: failureCode, elapsedMs: Date.now() - startedAt}));
    // Once bytes have been sent, abort transport so JSON parsers cannot save a partial file.
    if (res.headersSent) { res.destroy(); return; }
    if (error instanceof AppError && error.statusCode === 404) throw error;
    throw exportFailure();
  } finally {
    clearTimeout(timer);
    res.off('close', disconnected);
  }
}
