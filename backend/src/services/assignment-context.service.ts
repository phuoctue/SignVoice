import {ClientSession, Types} from 'mongoose';
import {Assignment, AssignmentProgress, Classroom, ClassMembership} from '../models/Class.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {User} from '../models/User.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {activeAccount, classMissing, classOwnerBound, lockClassAccount} from './class-access.service';
import {classConsentVersion} from './class-policy';
import {authClock} from './auth-clock';
import {WordProgress} from '../models/Learning.model';
import {AppError} from '../common/errors/AppError';

/** A published word is available only while its current topic is active. */
export async function availableAssignmentEntries(ids: Types.ObjectId[], session: ClientSession | null = null) {
  const entries = await DictionaryEntry.find({_id: {$in: ids}, status: EntryStatus.PUBLISHED}).select('_id word categoryId').session(session).lean();
  const topics = new Set((await Category.find({_id: {$in: entries.map(entry => entry.categoryId)}, status: CategoryStatus.ACTIVE})
    .select('_id').session(session).lean()).map(row => String(row._id)));
  return entries.filter(entry => topics.has(String(entry.categoryId)));
}

/** Resolve again inside every write transaction; a saved binding never grants access by itself. */
export async function assignmentContext(userId: Types.ObjectId, assignmentId: string | Types.ObjectId,
  session: ClientSession | null = null, topicId?: Types.ObjectId, entryIds?: (string | Types.ObjectId)[]) {
  const assignment = await Assignment.findOne({_id: assignmentId, status: 'ACTIVE', openAt: {$lte: authClock.now()}}).session(session);
  if (!assignment) throw classMissing();
  const row = await Classroom.findOne({_id: assignment.classId, status: 'ACTIVE'}).session(session);
  if (!row) throw classMissing();
  if (session) await lockClassAccount(row.ownerUserId, session);
  const member = await ClassMembership.findOne({classId: row._id, userId, role: 'STUDENT', state: 'ACTIVE',
    consentVersion: classConsentVersion, consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}}).session(session);
  if (!member || !await User.exists({_id: userId, ...activeAccount}).session(session) ||
      !await User.exists({_id: row.ownerUserId, ...activeAccount}).session(session) ||
      !await TeacherApplication.exists({userId: row.ownerUserId, status: 'APPROVED', classroomAccessSuspended: {$ne: true}}).session(session) ||
      !await classOwnerBound(row._id, row.ownerUserId, session)) throw classMissing();
  const available = await availableAssignmentEntries(assignment.items.map(item => item.refId), session);
  const selected = topicId ? available.filter(entry => entry.categoryId.equals(topicId)) : available;
  if (topicId && !selected.length || entryIds?.some(id => !selected.some(entry => String(entry._id) === String(id)))) throw classMissing();
  return {assignment, row, member, entryIds: selected.map(entry => entry._id)};
}

export type AssignmentTiming = {lastAt: Date; seconds: number; ended: boolean};
export const newAssignmentTiming = (): AssignmentTiming => ({lastAt: authClock.now(), seconds: 0, ended: false});
export function advanceAssignmentTiming(timing: AssignmentTiming, now = authClock.now()) {
  const gap = Math.max(0, (+now - +timing.lastAt) / 1000);
  const seconds = timing.ended || gap > 300 ? 0 : Math.min(gap, Math.max(0, 1200 - timing.seconds));
  return {added: seconds, timing: {lastAt: now, seconds: timing.seconds + seconds, ended: timing.ended || gap > 300 || timing.seconds + seconds >= 1200}};
}

export async function recordAssignmentWork(userId: Types.ObjectId, assignmentId: Types.ObjectId, session: ClientSession,
  seconds = 0, answered = 0, correct = 0) {
  const {assignment} = await assignmentContext(userId, assignmentId, session);
  const now = authClock.now();
  const row = await AssignmentProgress.findOneAndUpdate({assignmentId, userId}, {$setOnInsert: {classId: assignment.classId, startedAt: now},
    $inc: {activeSeconds: seconds, attempts: answered, answered, correct}}, {upsert: true, new: true, session});
  if (!row!.startedAt) {row!.startedAt = now; await row!.save({session});}
}

/** Self-study can complete an assigned word, but contributes no time or answers. */
export async function recordAssignmentCompletion(userId: Types.ObjectId, entryIds: Types.ObjectId[], session: ClientSession, now = authClock.now()) {
  const memberships = await ClassMembership.find({userId, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion,
    consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}}).select('classId').session(session);
  const assignments = await Assignment.find({classId: {$in: memberships.map(row => row.classId)}, status: 'ACTIVE', openAt: {$lte: now},
    'items.refId': {$in: entryIds}}).session(session);
  for (const assignment of assignments) {
    let available: Types.ObjectId[];
    try {available = (await assignmentContext(userId, assignment._id, session)).entryIds;}
    catch (error) {if (error instanceof AppError && error.statusCode === 404) continue; throw error;}
    if (!entryIds.some(id => available.some(entry => entry.equals(id)))) continue;
    const done = await WordProgress.countDocuments({userId, entryId: {$in: available}, stage: 'REMEMBERED'}).session(session);
    if (done === available.length) {
      await AssignmentProgress.updateOne({assignmentId: assignment._id, userId}, {$setOnInsert: {classId: assignment.classId, completedAt: now}}, {upsert: true, session});
      await AssignmentProgress.updateOne({assignmentId: assignment._id, userId, completedAt: null}, {$set: {completedAt: now}}, {session});
    }
  }
}

export async function recordAssignmentLesson(userId: Types.ObjectId, assignmentId: Types.ObjectId, session: ClientSession) {
  const row = await AssignmentProgress.findOne({assignmentId, userId}).session(session);
  const prior = row?.lessonTiming;
  const next = prior && +authClock.now() - +prior.lastAt <= 300000 ? advanceAssignmentTiming(prior as AssignmentTiming) : {added: 0, timing: newAssignmentTiming()};
  await recordAssignmentWork(userId, assignmentId, session, next.added);
  await AssignmentProgress.updateOne({assignmentId, userId}, {$set: {lessonTiming: next.timing}}, {session});
}
