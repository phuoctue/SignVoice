import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {Assignment, AssignmentProgress, ClassMembership, Classroom, type AssignmentDocument} from '../models/Class.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {SignCollection} from '../models/SignCollection.model';
import {SentenceUnit} from '../models/SentenceUnit.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {User} from '../models/User.model';
import {UserSettings} from '../models/UserSettings.model';
import {UserNotification, NotificationDismissal} from '../models/Notification.model';
import {AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {activeAccount, classMissing, eligibleClassMembers, loadClassForTeacher, safeTeacherName, lockClassAccount} from './class-access.service';
import {classAudit, mutateClass} from './class.service';
import {assignmentContext, availableAssignmentEntries, studentClassContext} from './assignment-context.service';
import {assignmentStatuses, type AssignmentStatus as Status, loadAssignmentProgress, progressRows} from './assignment-progress.service';
import {notificationCopy} from './notification-copy';
import {classConsentVersion} from './class-policy';
import {authClock} from './auth-clock';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {userTransaction} from './user-data.service';
import {sentencePublicationFilter, availableSentenceConstituents} from './sentence-publication.service';

export {assignmentStatuses};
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
    let items: {kind: string; refId: Types.ObjectId; contentVersion?: number}[];
    let skipped: string[];
    if (kind === 'SENTENCES') {
      if (!await Category.exists({_id: source.topicId, status: CategoryStatus.ACTIVE}).session(context.session)) throw classMissing();
      const candidates = await SentenceUnit.find({topicId: source.topicId, ...sentencePublicationFilter, ...(source.unitIds ? {_id: {$in: source.unitIds}} : {})})
        .sort({order: 1, _id: 1}).session(context.session);
      const units = await availableSentenceConstituents(candidates, context.session);
      const unreviewed = units.filter(u => u.reviewStatus === 'NEEDS_EXPERT_REVIEW').map(u => String(u._id));
      if (unreviewed.length && req.body.acknowledgeUnreviewed !== true) throw Object.assign(new AppError('Vui lòng xác nhận nội dung chưa được chuyên gia duyệt.', 409, 'UNREVIEWED_CONTENT_CONFIRM'), {unitIds: unreviewed});
      items = units.map(u => ({kind: 'SENTENCE', refId: u._id, contentVersion: u.contentVersion}));
      skipped = (source.unitIds ?? []).filter((id: string) => !units.some(u => String(u._id) === id));
    } else {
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
      skipped = ids.filter(id => !available.has(String(id))).map(String);
      items = ids.filter(id => available.has(String(id))).map(refId => ({kind: 'WORD', refId}));
    }
    if (items.length > 200) throw new AppError('Mỗi bài tập có tối đa 200 mục.', 422, 'ASSIGNMENT_TOO_LARGE');
    if (!items.length) throw new AppError('Nguồn chưa có từ khả dụng.', 422, 'ASSIGNMENT_EMPTY');
    const openAt = req.body.openAt ? new Date(req.body.openAt) : authClock.now(), dueAt = new Date(req.body.dueAt);
    dates(openAt, dueAt);
    const [assignment] = await Assignment.create([{classId: row._id, createdBy: req.user!.id, kind, source, items,
      title: req.body.title, instructions: req.body.instructions, requirements: req.body.requirements, openAt, dueAt}], {session: context.session});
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
      await UserNotification.deleteMany({kind: /^ASSIGNMENT_/, key: {$regex: `^ASSIGNMENT_[A-Z]+:${assignment._id}(:|$)`}, read: false}, {session: context.session});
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

const counts = (rows: {status: Status}[]) => ({notStarted: rows.filter(row => row.status === 'NOT_STARTED').length,
  inProgress: rows.filter(row => row.status === 'IN_PROGRESS').length, done: rows.filter(row => ['DONE', 'DONE_LATE'].includes(row.status)).length,
  late: rows.filter(row => row.status === 'LATE' || row.status === 'DONE_LATE').length});

async function assignmentDto(assignment: AssignmentDocument, userId: Types.ObjectId | null, session: ClientSession | null = null, detail = false,
  batch?: Awaited<ReturnType<typeof progressRows>>, teacherName?: string) {
  const base = {id: String(assignment._id), kind: assignment.kind, title: assignment.title, instructions: assignment.instructions,
    openAt: assignment.openAt, dueAt: assignment.dueAt, status: assignment.status, itemCount: assignment.items.length, requirements: {cameraRequired: Boolean(assignment.requirements?.cameraRequired)}};
  if (!userId) {
    const data = batch ?? await progressRows(assignment, (await eligibleClassMembers(assignment.classId, 'ACTIVE', session)).map(member => member.userId), session);
    const {rows} = data;
    return {...base, counts: counts(rows)};
  }
  const {entries, rows} = batch ?? await progressRows(assignment, [userId], session);
  if (!teacherName) {
    const row = await Classroom.findById(assignment.classId).session(session);
    const profile = row && await TeacherApplication.findOne({userId: row.ownerUserId}).session(session);
    teacherName = safeTeacherName(profile?.displayName);
  }
  const {states, ...my} = rows[0];
  return {...base, my, teacherName, ...(detail ? {items: assignment.items.map(item => {
    const entry = entries.find(entry => entry._id.equals(item.refId));
    return {kind: item.kind, refId: String(item.refId), ...(item.kind === 'SENTENCE' ? {contentVersion: item.contentVersion} : {}), title: entry?.title ?? '', state: states.get(String(item.refId)) ?? 'UNAVAILABLE'};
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
    await studentClassContext(req.user!.id, row._id);
  }
  const filter = {classId: row._id, ...(!isTeacher ? {status: 'ACTIVE' as const, openAt: {$lte: authClock.now()}} : {})};
  if (detail) {
    const assignment = await assignmentOrFail(req.params.id, req.params.aid);
    if (!isTeacher) await assignmentContext(req.user!.id, assignment._id);
    return assignmentDto(assignment, isTeacher ? null : req.user!.id, null, true);
  }
  const rows = await Assignment.find(filter).sort({dueAt: 1, _id: 1});
  const users = isTeacher ? (await eligibleClassMembers(row._id, 'ACTIVE')).map(m => m.userId) : [req.user!.id];
  const stats = await loadAssignmentProgress(rows, users);
  const name = safeTeacherName((await TeacherApplication.findOne({userId: row.ownerUserId}))?.displayName);
  const items = [];
  for (const assignment of rows) {
    if (req.query.status === 'ACTIVE' && assignment.status !== 'ACTIVE' || req.query.status === 'CANCELLED' && assignment.status !== 'CANCELLED' ||
        req.query.status === 'OVERDUE' && (assignment.status !== 'ACTIVE' || +assignment.dueAt >= +authClock.now())) continue;
    items.push(await assignmentDto(assignment, isTeacher ? null : req.user!.id, null, false, stats.get(String(assignment._id)), name));
  }
  return duePage(items, req);
}
function duePage<T extends {id: string; dueAt: Date}>(items: T[], req: Request) {
  // Cursor names an item in the caller's already authorised, due-date-sorted result.
  const offset = req.query.cursor ? items.findIndex(item => item.id === String(req.query.cursor).toLowerCase()) + 1 : 0;
  const limit = Number(req.query.limit ?? 50), selected = items.slice(offset, offset + limit);
  return {items: selected, nextCursor: offset + limit < items.length ? selected.at(-1)!.id : null};
}
export async function myAssignments(req: Request) {
  const memberships = await ClassMembership.find({userId: req.user!.id, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion,
    ...(req.query.classId ? {classId: String(req.query.classId)} : {})});
  const assignments = await Assignment.find({classId: {$in: memberships.map(row => row.classId)}, status: 'ACTIVE', openAt: {$lte: authClock.now()}}).sort({dueAt: 1, _id: 1});
  const items = [];
  const classes = new Map<string, {name: string; teacherName: string}>();
  for (const classId of new Set(assignments.map(a => String(a.classId)))) {
    try {
      const {row} = await studentClassContext(req.user!.id, new Types.ObjectId(classId));
      const profile = await TeacherApplication.findOne({userId: row.ownerUserId});
      classes.set(classId, {name: row.name, teacherName: safeTeacherName(profile?.displayName)});
    } catch (error) {if (!(error instanceof AppError) || error.statusCode !== 404) throw error;}
  }
  const eligible = assignments.filter(a => classes.has(String(a.classId)));
  const stats = await loadAssignmentProgress(eligible, [req.user!.id]);
  for (const assignment of eligible) {
    const row = classes.get(String(assignment.classId))!;
    const dto = await assignmentDto(assignment, req.user!.id, null, false, stats.get(String(assignment._id)), row.teacherName);
    if (req.query.status && 'my' in dto && dto.my.status !== req.query.status) continue;
    items.push({...dto, classId: String(assignment.classId), className: row.name});
  }
  await refreshAssignmentDue(req.user!.id);
  return duePage(items, req);
}

export async function assignmentBoard(req: Request) {
  const {row} = await teacher(req);
  const assignment = await assignmentOrFail(req.params.id, req.params.aid);
  const members = await eligibleClassMembers(row._id, 'ACTIVE');
  const {entries, progress, sentences, rows} = await progressRows(assignment, members.map(member => member.userId));
  const oldMembers = await ClassMembership.find({classId: row._id, role: 'STUDENT', state: 'ACTIVE', consentVersion: {$ne: classConsentVersion}}).select('userId');
  const pendingConsent = await User.countDocuments({_id: {$in: oldMembers.map(member => member.userId)}, ...activeAccount});
  const active = rows.filter(row => row.activeSeconds > 0);
  const summary = {...counts(rows), cameraNotApplicable: rows.filter(r => r.cameraNotApplicable).length,
    avgActiveSeconds: active.length ? Math.round(active.reduce((sum, row) => sum + row.activeSeconds, 0) / active.length) : 0, pendingConsent};
  const students = members.map((member, index) => {
    const stats = rows[index];
    return {memberId: String(member._id), displayName: member.teacherDisplayName || member.classAlias!,
      done: stats.done, total: stats.total, percent: stats.percent, status: stats.status, signsMemorised: stats.done,
      startedAt: stats.startedAt, completedAt: stats.completedAt, activeSeconds: stats.activeSeconds, accuracy: stats.accuracy, late: stats.late, cameraNotApplicable: stats.cameraNotApplicable};
  }).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi') || a.memberId.localeCompare(b.memberId));
  const hard = [];
  if (members.length >= 5 && entries.length) {
    const events = await LearningEvent.find({userId: {$in: members.map(member => member.userId)}, createdAt: {$gte: assignment.openAt}, $or: [
      {entryId: {$in: entries.filter(e => e.kind === 'WORD').map(e => e._id)}, $or: [{kind: {$in: ['QUIZ_REVIEWED', 'PRACTICE']}, score: 0}, {kind: 'CAMERA', 'camera.outcome': 'FAIL'}]},
      ...entries.filter(e => e.kind === 'SENTENCE').map(e => ({unitId: e._id, contentVersion: e.contentVersion, kind: 'SENTENCE_REVIEWED' as const, score: 0})),
    ]}).select('userId entryId unitId stage').lean();
    const versions = new Set(entries.filter(e => e.kind === 'SENTENCE').map(e => `${e._id}:${e.contentVersion}`));
    const reviews = new Set([...progress.filter(row => row.stage === 'REVIEW').map(row => `${row.userId}:${row.entryId}`),
      ...sentences.filter(row => row.stage === 'REVIEW' && versions.has(`${row.unitId}:${row.contentVersion}`)).map(row => `${row.userId}:${row.unitId}`)]);
    const failures = new Map<string, {count: number; review: boolean}>();
    for (const event of events) {
      const key = `${event.userId}:${event.unitId ?? event.entryId}`, failed = failures.get(key) ?? {count: 0, review: false};
      failed.count++; failed.review ||= event.stage === 'REVIEW'; failures.set(key, failed);
    }
    for (const entry of entries) {
      const struggling = members.filter(member => {
        const key = `${member.userId}:${entry._id}`, failed = failures.get(key);
        return failed && (failed.count >= 2 || failed.review && reviews.has(key));
      });
      if (struggling.length >= 5) hard.push({refId: String(entry._id), title: entry.title, kind: entry.kind});
    }
  }
  const filtered = students.filter(student => !req.query.status || student.status === req.query.status);
  const offset = req.query.cursor ? filtered.findIndex(student => student.memberId === String(req.query.cursor).toLowerCase()) + 1 : 0, limit = Number(req.query.limit ?? 60);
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
  const batch = await loadAssignmentProgress(assignments, [member.userId]);
  const items = [];
  for (const assignment of assignments) {
    const {rows} = batch.get(String(assignment._id))!;
    const stats = rows[0];
    items.push({assignmentId: String(assignment._id), title: assignment.title, dueAt: assignment.dueAt,
      status: stats.status, done: stats.done, total: stats.total, percent: stats.percent, startedAt: stats.startedAt,
      completedAt: stats.completedAt, activeSeconds: stats.activeSeconds, accuracy: stats.accuracy});
  }
  return {items};
}

export async function cameraNotApplicable(req: Request) {
  return mutateClass(req, async ({session}) => {
    const context = await assignmentContext(req.user!.id, req.params.aid, session);
    if (req.params.id && String(context.row._id) !== req.params.id.toLowerCase()) throw classMissing();
    if (!context.assignment.requirements?.cameraRequired) throw new AppError('Bài tập không yêu cầu camera.', 409, 'CAMERA_NOT_REQUIRED');
    const filter = {assignmentId: context.assignment._id, userId: req.user!.id};
    if (!(await AssignmentProgress.findOne(filter).session(session))?.cameraNotApplicable) {
      await AssignmentProgress.updateOne(filter, {$set: {cameraNotApplicable: true, cameraNotApplicableReason: req.body.reason},
        $setOnInsert: {classId: context.row._id}}, {upsert: true, session});
    }
    return {cameraNotApplicable: true};
  });
}

function vietnamTime(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(date);
  const p = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+07:00`;
}
export function csvCell(value: unknown) {
  let text = value == null ? '' : String(value);
  if (/^[\t\r\n]|^\s*[=+\-@]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export async function exportAssignment(req: Request) {
  return mutateClass(req, async context => {
    const {row} = await teacher(req, context.session, true);
    const assignment = await assignmentOrFail(req.params.id, req.params.aid, context.session);
    const members = (await eligibleClassMembers(row._id, 'ACTIVE', context.session))
      .sort((a, b) => (a.teacherDisplayName || a.classAlias!).localeCompare(b.teacherDisplayName || b.classAlias!, 'vi') || String(a._id).localeCompare(String(b._id)));
    const {rows} = await progressRows(assignment, members.map(m => m.userId), context.session);
    const date = vietnamTime(authClock.now()).slice(0, 10);
    const cells: unknown[][] = [[`# SignVoice export ${date}`], ['displayName', 'done', 'total', 'percent', 'status', 'startedAt', 'completedAt', 'activeMinutes', 'accuracy', 'late'],
      ...members.map((m, i) => {const s = rows[i]; return [m.teacherDisplayName || m.classAlias, s.done, s.total, s.percent, s.status,
        s.startedAt ? vietnamTime(s.startedAt) : '', s.completedAt ? vietnamTime(s.completedAt) : '', Math.round(s.activeSeconds / 60 * 100) / 100, s.accuracy, s.late];})];
    await classAudit(req, context, AuditAction.CLASS_PROGRESS_EXPORT, row._id, {classId: String(row._id), assignmentId: String(assignment._id), rowCount: members.length});
    return {filename: `class-${row._id}-${assignment._id}-${date.replace(/-/g, '')}.csv`, csv: '\uFEFF' + cells.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'};
  });
}

async function assignmentNotice(userId: Types.ObjectId, assignment: AssignmentDocument, kind: 'ASSIGNMENT_NUDGE' | 'ASSIGNMENT_DUE', session: ClientSession, now: Date) {
  const settings = await UserSettings.findOne({userId}).session(session);
  if (settings?.notificationsEnabled === false) return false;
  const key = `${kind}:${assignment._id}${kind === 'ASSIGNMENT_NUDGE' ? ':' + vietnamTime(now).slice(0, 10).replace(/-/g, '') : ''}`;
  if (await NotificationDismissal.exists({userId, key, expiresAt: {$gt: now}}).session(session)) return false;
  await UserNotification.updateOne({userId, key}, {$setOnInsert: {kind, ...notificationCopy(settings?.language).assignment(kind, assignment.title),
    route: `/assignments/${assignment._id}`, read: false, expiresAt: new Date(+now + 30 * 86400000)}}, {upsert: true, session});
  return true;
}
export async function nudgeAssignment(req: Request) {
  return mutateClass(req, async context => {
    const {row} = await teacher(req, context.session, true);
    const assignment = await assignmentOrFail(req.params.id, req.body.assignmentId, context.session);
    const now = authClock.now(), day = vietnamTime(now).slice(0, 10);
    if (assignment.status !== 'ACTIVE' || +assignment.openAt > +now || +assignment.dueAt < +now - 30 * 86400000) throw classMissing();
    const members = await eligibleClassMembers(row._id, 'ACTIVE', context.session);
    const {rows} = await progressRows(assignment, members.map(m => m.userId), context.session);
    for (let i = 0; i < members.length; i++) {
      if (rows[i].done === rows[i].total) continue;
      const userId = members[i].userId;
      await lockClassAccount(userId, context.session);
      const prior = await AssignmentProgress.findOne({assignmentId: assignment._id, userId}).session(context.session);
      if (prior?.lastNudgeAt && vietnamTime(prior.lastNudgeAt).slice(0, 10) === day) continue;
      if (await assignmentNotice(userId, assignment, 'ASSIGNMENT_NUDGE', context.session, now)) {
        await AssignmentProgress.updateOne({assignmentId: assignment._id, userId}, {$set: {lastNudgeAt: now}, $setOnInsert: {classId: row._id}}, {upsert: true, session: context.session});
        context.notify.add(String(userId));
      }
    }
    await classAudit(req, context, AuditAction.CLASS_NUDGE, row._id, {assignmentId: String(assignment._id)});
    return {accepted: true};
  });
}

/** Lazy only; the inbox and A6 call this under the same account/settings guards. */
export async function refreshAssignmentDue(userId: Types.ObjectId, now = authClock.now()) {
  await userTransaction(userId, async session => {
    if (!await User.exists({_id: userId, ...activeAccount}).session(session) ||
      (await UserSettings.findOne({userId}).session(session))?.notificationsEnabled === false) return;
    const memberships = await ClassMembership.find({userId, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion}).session(session);
    const assignments = await Assignment.find({classId: {$in: memberships.map(m => m.classId)}, status: 'ACTIVE', openAt: {$lte: now},
      dueAt: {$gt: now, $lte: new Date(+now + 86400000)}}).session(session);
    const allowed = new Set<string>();
    for (const classId of new Set(assignments.map(a => String(a.classId)))) {
      try {await studentClassContext(userId, new Types.ObjectId(classId), session); allowed.add(classId);}
      catch (error) {if (!(error instanceof AppError) || error.statusCode !== 404) throw error;}
    }
    const eligible = assignments.filter(a => allowed.has(String(a.classId)));
    const stats = await loadAssignmentProgress(eligible, [userId], session);
    for (const assignment of eligible) {
      const s = stats.get(String(assignment._id))!.rows[0];
      if (s.done !== s.total) await assignmentNotice(userId, assignment, 'ASSIGNMENT_DUE', session, now);
    }
  });
}
