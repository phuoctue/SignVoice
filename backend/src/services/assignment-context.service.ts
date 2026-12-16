import {ClientSession, Types} from 'mongoose';
import {Assignment, AssignmentProgress, Classroom, ClassMembership} from '../models/Class.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {User} from '../models/User.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {activeAccount, classMissing, classOwnerBound, lockClassAccount} from './class-access.service';
import {classConsentVersion} from './class-policy';
import {authClock} from './auth-clock';
import {AppError} from '../common/errors/AppError';
import {SentenceUnit} from '../models/SentenceUnit.model';
import {loadAssignmentProgress} from './assignment-progress.service';
import {sentencePublicationFilter, availableSentenceConstituents} from './sentence-publication.service';

/** A published word is available only while its current topic is active. */
export async function availableAssignmentEntries(ids: Types.ObjectId[], session: ClientSession | null = null) {
  const entries = await DictionaryEntry.find({_id: {$in: ids}, status: EntryStatus.PUBLISHED}).select('_id word categoryId').session(session).lean();
  const topics = new Set((await Category.find({_id: {$in: entries.map(entry => entry.categoryId)}, status: CategoryStatus.ACTIVE})
    .select('_id').session(session).lean()).map(row => String(row._id)));
  return entries.filter(entry => topics.has(String(entry.categoryId)));
}

export async function availableAssignmentUnits(items: {refId: Types.ObjectId; contentVersion?: number | null}[], session: ClientSession | null = null) {
  const units = await availableSentenceConstituents(await SentenceUnit.find({_id: {$in: items.map(i => i.refId)}, ...sentencePublicationFilter}).session(session).lean(), session);
  const topics = new Set((await Category.find({_id: {$in: units.map(u => u.topicId)}, status: CategoryStatus.ACTIVE}).select('_id').session(session).lean()).map(t => String(t._id)));
  return units.filter(u => topics.has(String(u.topicId)) && items.some(i => i.refId.equals(u._id) && i.contentVersion === u.contentVersion));
}

export async function studentClassContext(userId: Types.ObjectId, classId: Types.ObjectId, session: ClientSession | null = null) {
  const row = await Classroom.findOne({_id: classId, status: 'ACTIVE'}).session(session);
  if (!row) throw classMissing();
  if (session) await lockClassAccount(row.ownerUserId, session);
  const member = await ClassMembership.findOne({classId, userId, role: 'STUDENT', state: 'ACTIVE',
    consentVersion: classConsentVersion, consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}}).session(session);
  if (!member || !await User.exists({_id: userId, ...activeAccount}).session(session) ||
      !await User.exists({_id: row.ownerUserId, ...activeAccount}).session(session) ||
      !await TeacherApplication.exists({userId: row.ownerUserId, status: 'APPROVED', classroomAccessSuspended: {$ne: true}}).session(session) ||
      !await classOwnerBound(row._id, row.ownerUserId, session)) throw classMissing();
  return {row, member};
}

/** Resolve again inside every write transaction; a saved binding never grants access by itself. */
export async function assignmentContext(userId: Types.ObjectId, assignmentId: string | Types.ObjectId,
  session: ClientSession | null = null, topicId?: Types.ObjectId, entryIds?: (string | Types.ObjectId)[]) {
  const assignment = await Assignment.findOne({_id: assignmentId, status: 'ACTIVE', openAt: {$lte: authClock.now()}}).session(session);
  if (!assignment) throw classMissing();
  const {row, member} = await studentClassContext(userId, assignment.classId, session);
  const available = await availableAssignmentEntries(assignment.items.filter(item => item.kind === 'WORD').map(item => item.refId), session);
  const selected = topicId ? available.filter(entry => entry.categoryId.equals(topicId)) : available;
  if (topicId && !selected.length || entryIds?.some(id => !selected.some(entry => String(entry._id) === String(id)))) throw classMissing();
  const units = await availableAssignmentUnits(assignment.items.filter(item => item.kind === 'SENTENCE'), session);
  const progress = assignment.requirements?.cameraRequired ? await AssignmentProgress.findOne({assignmentId: assignment._id, userId}).session(session) : null;
  const cameraRequirement = !assignment.requirements?.cameraRequired ? 'NOT_REQUIRED' as const : progress?.cameraNotApplicable ? 'NOT_APPLICABLE' as const : 'REQUIRED' as const;
  return {assignment, row, member, entryIds: selected.map(entry => entry._id), units, cameraRequirement};
}

export async function assignmentSentenceContext(userId: Types.ObjectId, assignmentId: string | Types.ObjectId, unitId: Types.ObjectId, contentVersion: number, session: ClientSession) {
  const context = await assignmentContext(userId, assignmentId, session);
  if (!context.units.some(u => u._id.equals(unitId) && u.contentVersion === contentVersion)) throw classMissing();
  return context;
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
    $inc: {activeSeconds: seconds, attempts: answered, answered, correct}}, {upsert: true, returnDocument: 'after', session});
  if (!row!.startedAt) {row!.startedAt = now; await row!.save({session});}
}

/** Self-study can complete an assigned word, but contributes no time or answers. */
export async function recordAssignmentCompletion(userId: Types.ObjectId, entryIds: Types.ObjectId[], session: ClientSession, now = authClock.now(), kind = 'WORD') {
  const memberships = await ClassMembership.find({userId, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion,
    consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}}).select('classId').session(session);
  const assignments = await Assignment.find({classId: {$in: memberships.map(row => row.classId)}, status: 'ACTIVE', openAt: {$lte: now},
    items: {$elemMatch: {kind, refId: {$in: entryIds}}}}).session(session);
  if (!assignments.length) return;
  const allowed = new Set<string>();
  for (const classId of new Set(assignments.map(a => String(a.classId)))) {
    try {await studentClassContext(userId, new Types.ObjectId(classId), session); allowed.add(classId);}
    catch (error) {if (!(error instanceof AppError) || error.statusCode !== 404) throw error;}
  }
  const eligible = assignments.filter(a => allowed.has(String(a.classId)));
  const stats = await loadAssignmentProgress(eligible, [userId], session);
  for (const assignment of eligible) {
    const {entries, rows} = stats.get(String(assignment._id))!;
    if (!entryIds.some(id => entries.some(entry => entry._id.equals(id)))) continue;
    if (rows[0].done === rows[0].total) {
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
