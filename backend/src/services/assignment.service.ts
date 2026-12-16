import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {Assignment, AssignmentProgress, ClassMembership, Classroom, type AssignmentDocument} from '../models/Class.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {SignCollection} from '../models/SignCollection.model';
import {WordProgress} from '../models/Learning.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {User} from '../models/User.model';
import {UserSettings} from '../models/UserSettings.model';
import {UserNotification} from '../models/Notification.model';
import {AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {activeAccount, classMissing, eligibleClassMembers, loadClassForTeacher, safeTeacherName} from './class-access.service';
import {classAudit, mutateClass} from './class.service';
import {assignmentContext, availableAssignmentEntries} from './assignment-context.service';
import {classConsentVersion} from './class-policy';
import {authClock} from './auth-clock';
import {TeacherApplication} from '../models/TeacherApplication.model';

export const assignmentStatuses = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'LATE', 'DONE_LATE'] as const;
type Status = typeof assignmentStatuses[number];
function dates(openAt: Date, dueAt: Date) {
  if (+openAt > +dueAt || +dueAt > +authClock.now() + 365 * 86400000) throw new AppError('Thời hạn bài tập chưa hợp lệ.', 422, 'DUE_DATE_INVALID');
}
async function teacher(req: Request, session: ClientSession | null = null, writing = false) {
  const result = await loadClassForTeacher(req.params.id, req.user!.id, session, writing);
  if (result.profile.status !== 'APPROVED') throw new AppError('Bạn chưa được duyệt làm giáo viên.', 403, 'TEACHER_NOT_VERIFIED');
  return result;
}
async function assignmentOrFail(classId: string, aid: string, session: ClientSession | null = null) {
  const row = await Assignment.findOne({_id: aid, classId}).session(session);
  if (!row) throw classMissing();
  return row;
}

export async function createAssignment(req: Request) {
  return mutateClass(req, async context => {
    const {row} = await teacher(req, context.session, true);
    if (await Assignment.countDocuments({classId: row._id, status: 'ACTIVE'}).session(context.session) >= 200) throw new AppError('Lớp đã có tối đa 200 bài đang mở.', 409, 'ASSIGNMENT_LIMIT_REACHED');
    const {kind, source} = req.body;
    let ids: Types.ObjectId[];
    if (kind === 'TOPIC') {
      const topic = await Category.findOne({_id: source.topicId, status: CategoryStatus.ACTIVE}).session(context.session);
      if (!topic) throw classMissing();
      const children = await Category.find({parentId: topic._id, status: CategoryStatus.ACTIVE}).select('_id').session(context.session);
      ids = (await DictionaryEntry.find({categoryId: {$in: [topic._id, ...children.map(row => row._id)]}, status: EntryStatus.PUBLISHED})
        .sort({word: 1, _id: 1}).skip(source.offset ?? 0).limit(source.limit ?? 201).select('_id').session(context.session)).map(entry => entry._id);
    } else {
      const collection = await SignCollection.findOne({_id: source.collectionId, userId: req.user!.id}).session(context.session);
      if (!collection) throw classMissing();
      ids = collection.entryIds;
    }
    if (ids.length > 200) throw new AppError('Mỗi bài tập có tối đa 200 mục.', 422, 'ASSIGNMENT_TOO_LARGE');
    const entries = await availableAssignmentEntries(ids, context.session);
    const available = new Set(entries.map(entry => String(entry._id)));
    const skipped = ids.filter(id => !available.has(String(id))).map(String);
    const items = ids.filter(id => available.has(String(id))).map(refId => ({kind: 'WORD', refId}));
    if (!items.length) throw new AppError('Nguồn chưa có từ khả dụng.', 422, 'ASSIGNMENT_EMPTY');
    const openAt = req.body.openAt ? new Date(req.body.openAt) : authClock.now(), dueAt = new Date(req.body.dueAt);
    dates(openAt, dueAt);
    const [assignment] = await Assignment.create([{classId: row._id, createdBy: req.user!.id, kind, source, items,
      title: req.body.title, instructions: req.body.instructions, openAt, dueAt}], {session: context.session});
    if (req.body.notifyStudents !== false) {
      for (const member of await eligibleClassMembers(row._id, 'ACTIVE', context.session)) {
        const settings = await UserSettings.findOne({userId: member.userId}).session(context.session);
        context.notify.add(String(member.userId));
        if (settings?.notificationsEnabled === false) continue;
        const english = settings?.language === 'en';
        await UserNotification.updateOne({userId: member.userId, key: `ASSIGNMENT_NEW:${assignment._id}`}, {$setOnInsert: {
          kind: 'ASSIGNMENT_NEW', title: english ? 'New assignment' : 'Bài tập mới',
          body: english ? `New assignment: ${assignment.title}` : `Bài tập mới: ${assignment.title}`,
          route: `/assignments/${assignment._id}`, read: false, expiresAt: new Date(+authClock.now() + 30 * 86400000),
        }}, {upsert: true, session: context.session});
      }
    }
    await classAudit(req, context, AuditAction.ASSIGNMENT_CREATE, row._id, {assignmentId: String(assignment._id)});
    return {assignment: await assignmentDto(assignment, null, context.session), skipped};
  });
}

export async function updateAssignment(req: Request, cancel = false) {
  return mutateClass(req, async context => {
    const {row} = await teacher(req, context.session, true);
    const assignment = await assignmentOrFail(req.params.id, req.params.aid, context.session);
    if (cancel) {
      assignment.status = 'CANCELLED';
      await UserNotification.deleteMany({key: `ASSIGNMENT_NEW:${assignment._id}`, read: false}, {session: context.session});
    } else {
      if (assignment.status !== 'ACTIVE') throw classMissing();
      dates(assignment.openAt, req.body.dueAt ? new Date(req.body.dueAt) : assignment.dueAt);
      assignment.set(req.body);
    }
    await assignment.save({session: context.session});
    await classAudit(req, context, cancel ? AuditAction.ASSIGNMENT_CANCEL : AuditAction.ASSIGNMENT_UPDATE, row._id, {assignmentId: String(assignment._id)});
    return assignmentDto(assignment, null, context.session);
  });
}

async function progressRows(assignment: AssignmentDocument, users: Types.ObjectId[], session: ClientSession | null = null) {
  const entries = await availableAssignmentEntries(assignment.items.map(item => item.refId), session);
  const progress = await WordProgress.find({userId: {$in: users}, entryId: {$in: entries.map(entry => entry._id)}}).select('userId entryId stage').session(session).lean();
  const timing = await AssignmentProgress.find({assignmentId: assignment._id, userId: {$in: users}}).session(session).lean();
  const byUser = new Map<string, typeof progress>(), timeByUser = new Map(timing.map(row => [String(row.userId), row]));
  for (const row of progress) {
    const key = String(row.userId), mine = byUser.get(key) ?? [];
    mine.push(row); byUser.set(key, mine);
  }
  return {entries, progress, rows: users.map(userId => {
    const mine = byUser.get(String(userId)) ?? [], time = timeByUser.get(String(userId));
    const done = mine.filter(row => row.stage === 'REMEMBERED').length, total = entries.length;
    const late = Boolean(time?.completedAt && +time.completedAt > +assignment.dueAt) || done !== total && +assignment.dueAt < +authClock.now();
    const status: Status = done === total ? (late ? 'DONE_LATE' : 'DONE') : +assignment.dueAt < +authClock.now() ? 'LATE' : mine.length || time?.startedAt ? 'IN_PROGRESS' : 'NOT_STARTED';
    return {done, total, percent: total ? Math.floor(100 * done / total) : 100, needsReview: mine.filter(row => row.stage === 'REVIEW').length,
      status, startedAt: time?.startedAt ?? null, completedAt: time?.completedAt ?? null, activeSeconds: Math.floor(time?.activeSeconds ?? 0),
      accuracy: time?.answered ? Math.round(time.correct / time.answered * 10000) / 100 : null, late};
  })};
}
const counts = (rows: {status: Status}[]) => ({notStarted: rows.filter(row => row.status === 'NOT_STARTED').length,
  inProgress: rows.filter(row => row.status === 'IN_PROGRESS').length, done: rows.filter(row => ['DONE', 'DONE_LATE'].includes(row.status)).length,
  late: rows.filter(row => row.status === 'LATE' || row.status === 'DONE_LATE').length});

async function assignmentDto(assignment: AssignmentDocument, userId: Types.ObjectId | null, session: ClientSession | null = null, detail = false) {
  const base = {id: String(assignment._id), kind: assignment.kind, title: assignment.title, instructions: assignment.instructions,
    openAt: assignment.openAt, dueAt: assignment.dueAt, status: assignment.status, itemCount: assignment.items.length, requirements: {cameraRequired: false}};
  if (!userId) {
    const members = await eligibleClassMembers(assignment.classId, 'ACTIVE', session);
    const {rows} = await progressRows(assignment, members.map(member => member.userId), session);
    return {...base, counts: counts(rows)};
  }
  const {entries, progress, rows} = await progressRows(assignment, [userId], session);
  const row = await Classroom.findById(assignment.classId).session(session);
  const profile = row && await TeacherApplication.findOne({userId: row.ownerUserId}).session(session);
  return {...base, my: rows[0], teacherName: safeTeacherName(profile?.displayName), ...(detail ? {items: assignment.items.map(item => {
    const entry = entries.find(entry => entry._id.equals(item.refId)), stored = progress.find(p => p.entryId.equals(item.refId));
    return {kind: 'WORD', refId: String(item.refId), title: entry?.word ?? '', state: !entry ? 'UNAVAILABLE' : stored?.stage === 'REMEMBERED' ? 'DONE' : stored?.stage === 'REVIEW' ? 'NEEDS_REVIEW' : 'TODO'};
  })} : {})};
}

export async function listAssignments(req: Request, detail = false) {
  const row = await Classroom.findById(req.params.id);
  if (!row) throw classMissing();
  const isTeacher = row.ownerUserId.equals(req.user!.id);
  if (isTeacher) await teacher(req);
  else {
    const member = await ClassMembership.findOne({classId: row._id, userId: req.user!.id});
    if (member?.state === 'PENDING') throw new AppError('Yêu cầu tham gia đang chờ duyệt.', 403, 'MEMBERSHIP_PENDING');
    if (!member || member.role !== 'STUDENT' || member.state !== 'ACTIVE') throw classMissing();
    if (member.consentVersion !== classConsentVersion) throw new AppError('Vui lòng xem lại nội dung đồng ý.', 409, 'CONSENT_VERSION_MISMATCH');
  }
  const filter = {classId: row._id, ...(!isTeacher ? {status: 'ACTIVE' as const, openAt: {$lte: authClock.now()}} : {})};
  if (detail) {
    const assignment = await assignmentOrFail(req.params.id, req.params.aid);
    if (!isTeacher) await assignmentContext(req.user!.id, assignment._id);
    return assignmentDto(assignment, isTeacher ? null : req.user!.id, null, true);
  }
  const rows = await Assignment.find(filter).sort({dueAt: 1, _id: 1});
  const items = [];
  for (const assignment of rows) {
    if (!isTeacher) await assignmentContext(req.user!.id, assignment._id);
    if (req.query.status === 'ACTIVE' && assignment.status !== 'ACTIVE' || req.query.status === 'CANCELLED' && assignment.status !== 'CANCELLED' ||
        req.query.status === 'OVERDUE' && (assignment.status !== 'ACTIVE' || +assignment.dueAt >= +authClock.now())) continue;
    items.push(await assignmentDto(assignment, isTeacher ? null : req.user!.id));
  }
  return duePage(items, req);
}
function duePage<T extends {id: string; dueAt: Date}>(items: T[], req: Request) {
  // Cursor names an item in the caller's already authorised, due-date-sorted result.
  const offset = req.query.cursor ? items.findIndex(item => item.id === req.query.cursor) + 1 : 0;
  const limit = Number(req.query.limit ?? 50), selected = items.slice(offset, offset + limit);
  return {items: selected, nextCursor: offset + limit < items.length ? selected.at(-1)!.id : null};
}
export async function myAssignments(req: Request) {
  const memberships = await ClassMembership.find({userId: req.user!.id, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion,
    ...(req.query.classId ? {classId: String(req.query.classId)} : {})});
  const assignments = await Assignment.find({classId: {$in: memberships.map(row => row.classId)}, status: 'ACTIVE', openAt: {$lte: authClock.now()}}).sort({dueAt: 1, _id: 1});
  const items = [];
  for (const assignment of assignments) {
    try {
      const {row} = await assignmentContext(req.user!.id, assignment._id);
      const dto = await assignmentDto(assignment, req.user!.id);
      if (req.query.status && 'my' in dto && dto.my.status !== req.query.status) continue;
      items.push({...dto, classId: String(row._id), className: row.name});
    } catch (error) {if (!(error instanceof AppError) || error.statusCode !== 404) throw error;}
  }
  return duePage(items, req);
}

export async function assignmentBoard(req: Request) {
  const {row} = await teacher(req);
  const assignment = await assignmentOrFail(req.params.id, req.params.aid);
  const members = await eligibleClassMembers(row._id, 'ACTIVE');
  const {entries, progress, rows} = await progressRows(assignment, members.map(member => member.userId));
  const oldMembers = await ClassMembership.find({classId: row._id, role: 'STUDENT', state: 'ACTIVE', consentVersion: {$ne: classConsentVersion}}).select('userId');
  const pendingConsent = await User.countDocuments({_id: {$in: oldMembers.map(member => member.userId)}, ...activeAccount});
  const active = rows.filter(row => row.activeSeconds > 0);
  const summary = {...counts(rows), avgActiveSeconds: active.length ? Math.round(active.reduce((sum, row) => sum + row.activeSeconds, 0) / active.length) : 0, pendingConsent};
  const students = members.map((member, index) => {
    const stats = rows[index];
    return {memberId: String(member._id), displayName: member.teacherDisplayName || member.classAlias!,
      done: stats.done, total: stats.total, percent: stats.percent, status: stats.status, signsMemorised: stats.done,
      startedAt: stats.startedAt, completedAt: stats.completedAt, activeSeconds: stats.activeSeconds, accuracy: stats.accuracy, late: stats.late};
  }).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi') || a.memberId.localeCompare(b.memberId));
  const hard = [];
  if (members.length >= 5 && entries.length) {
    const events = await LearningEvent.find({userId: {$in: members.map(member => member.userId)}, entryId: {$in: entries.map(entry => entry._id)},
      createdAt: {$gte: assignment.openAt}, $or: [{kind: {$in: ['QUIZ_REVIEWED', 'PRACTICE']}, score: 0}, {kind: 'CAMERA', 'camera.outcome': 'FAIL'}]}).select('userId entryId stage').lean();
    const reviews = new Set(progress.filter(row => row.stage === 'REVIEW').map(row => `${row.userId}:${row.entryId}`));
    const failures = new Map<string, {count: number; review: boolean}>();
    for (const event of events) {
      const key = `${event.userId}:${event.entryId}`, failed = failures.get(key) ?? {count: 0, review: false};
      failed.count++; failed.review ||= event.stage === 'REVIEW'; failures.set(key, failed);
    }
    for (const entry of entries) {
      const struggling = members.filter(member => {
        const key = `${member.userId}:${entry._id}`, failed = failures.get(key);
        return failed && (failed.count >= 2 || failed.review && reviews.has(key));
      });
      if (struggling.length >= 5) hard.push({refId: String(entry._id), title: entry.word, kind: 'WORD'});
    }
  }
  const filtered = students.filter(student => !req.query.status || student.status === req.query.status);
  const offset = req.query.cursor ? filtered.findIndex(student => student.memberId === req.query.cursor) + 1 : 0, limit = Number(req.query.limit ?? 60);
  return {assignmentId: String(assignment._id), total: entries.length, summary, students: row.status === 'ARCHIVED' ? [] : filtered.slice(offset, offset + limit),
    hardWords: {visible: hard.length > 0, items: hard.sort((a, b) => a.title.localeCompare(b.title, 'vi') || a.refId.localeCompare(b.refId)).slice(0, 10)},
    nextCursor: row.status !== 'ARCHIVED' && offset + limit < filtered.length ? filtered[offset + limit - 1].memberId : null};
}
export async function memberAssignments(req: Request) {
  const {row} = await teacher(req);
  if (row.status !== 'ACTIVE') throw classMissing();
  const member = (await eligibleClassMembers(row._id, 'ACTIVE')).find(member => String(member._id) === req.params.memberId);
  if (!member) throw classMissing();
  const assignments = await Assignment.find({classId: row._id, status: 'ACTIVE'}).sort({dueAt: 1, _id: 1});
  const items = [];
  for (const assignment of assignments) {
    const {rows} = await progressRows(assignment, [member.userId]);
    const stats = rows[0];
    items.push({assignmentId: String(assignment._id), title: assignment.title, dueAt: assignment.dueAt,
      status: stats.status, done: stats.done, total: stats.total, percent: stats.percent, startedAt: stats.startedAt,
      completedAt: stats.completedAt, activeSeconds: stats.activeSeconds, accuracy: stats.accuracy});
  }
  return {items};
}
