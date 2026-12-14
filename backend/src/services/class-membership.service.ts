import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {Classroom, ClassMembership, ClassInvitation, type ClassroomDocument, type MembershipDocument} from '../models/Class.model';
import {User} from '../models/User.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {authClock} from './auth-clock';
import {classMissing, activeAccount, classOwnerBound, classTeacherProfile, eligibleClassMembers, loadClassForTeacher, lockClassAccount, safeTeacherName} from './class-access.service';
import {classConsent, classConsentVersion, classCodeHash, confirmClassConsent, invalidClassCode, normalizeClassCode, codeAlphabet} from './class-policy';
import {mutateClass, classAudit, classNotice, type ClassMutation} from './class.service';
import {clearClassNotices, expireClassPending} from './class-lifecycle.service';
import {classPresentationPaths} from './presentation-live.service';

export async function resolveClassCode(code: string, session: ClientSession | null = null) {
  const now = authClock.now(), hash = classCodeHash(code);
  const rows = await Classroom.find({status: 'ACTIVE', $or: [{joinCodeHash: hash, joinCodeExpiresAt: {$gt: now}},
    {previousJoinCodeHash: hash, previousJoinCodeExpiresAt: {$gt: now}}]}).session(session);
  const normalized = normalizeClassCode(code);
  const row = rows[0];
  // Same lookup sequence for unknown/expired/disabled and inaccessible-owner codes.
  const ownerId = rows.length === 1 ? row.ownerUserId : '000000000000000000000000';
  const owner = await User.findOne({_id: ownerId, ...activeAccount}).select('displayName').session(session);
  const profile = await TeacherApplication.findOne({userId: ownerId, status: {$in: ['APPROVED', 'PENDING']}}).session(session);
  const bound = await classOwnerBound(row?._id ?? new Types.ObjectId('000000000000000000000000'), new Types.ObjectId(ownerId), session);
  if (normalized.length !== 8 || [...normalized].some(character => !codeAlphabet.includes(character)) || rows.length !== 1 || !owner || !profile || profile.classroomAccessSuspended || !bound) throw invalidClassCode();
  return {row, profile, owner};
}
export async function previewClass(req: Request) {
  const {row, profile} = await resolveClassCode(req.body.code);
  return {className: row.name, description: row.description, level: row.level, teacherName: safeTeacherName(profile.displayName),
    teacherVerified: profile.status === 'APPROVED', joinMode: row.joinMode, consent: classConsent,
    alreadyMember: Boolean(await ClassMembership.exists({classId: row._id, userId: req.user!.id, state: {$in: ['ACTIVE', 'PENDING']}}))};
}
const stateError = () => new AppError('Trạng thái thành viên đã thay đổi. Vui lòng tải lại.', 409, 'MEMBERSHIP_STATE_INVALID');
async function enrol(req: Request, context: ClassMutation, row: ClassroomDocument) {
  confirmClassConsent(req.body);
  await lockClassAccount(row.ownerUserId, context.session);
  const profile = await classTeacherProfile(row.ownerUserId, context.session);
  if (!await classOwnerBound(row._id, row.ownerUserId, context.session)) throw classMissing();
  await expireClassPending(row._id, context.session);
  const existing = await ClassMembership.findOne({classId: row._id, userId: req.user!.id}).session(context.session);
  if (row.ownerUserId.equals(req.user!.id)) throw new AppError('Bạn đã là giáo viên chủ lớp.', 409, 'OWNER_ALREADY_MEMBER');
  if (existing?.state === 'REMOVED') throw new AppError('Bạn đã được gỡ khỏi lớp. Vui lòng liên hệ giáo viên.', 403, 'MEMBERSHIP_REMOVED');
  if (existing) return {membership: {classId: String(row._id), state: existing.state}, alreadyMember: true};
  const now = authClock.now(), cap = profile.status === 'APPROVED' ? 60 : 5;
  const freshWindow = +row.joinWindowAt <= +now - 600000;
  if (!freshWindow && row.joinWindowCount >= cap) throw new AppError('Lớp đang có nhiều lượt tham gia. Vui lòng thử lại sau.', 429, 'CLASS_RATE_LIMITED');
  const open = row.joinMode === 'OPEN', counter = open ? 'memberCount' : 'pendingCount';
  const pendingCap = profile.status === 'APPROVED' ? 30 : 5;
  const update = await Classroom.updateOne({_id: row._id, status: 'ACTIVE', [counter]: {$lt: open ? cap : pendingCap}},
    {$inc: {[counter]: 1, ...(!freshWindow ? {joinWindowCount: 1} : {})}, ...(freshWindow ? {$set: {joinWindowAt: now, joinWindowCount: 1}} : {})}, {session: context.session});
  if (!update.matchedCount) throw new AppError(open ? 'Lớp đã đủ học sinh.' : 'Lớp đã đủ yêu cầu chờ duyệt.', 409, open ? 'CLASS_FULL' : 'CLASS_PENDING_LIMIT');
  const member = (await ClassMembership.create([{classId: row._id, userId: req.user!.id, role: 'STUDENT', state: open ? 'ACTIVE' : 'PENDING',
    classAlias: req.body.classAlias, consentAt: now, consentVersion: classConsentVersion, eligibilityConfirmedAt: now, joinedAt: now,
    pendingExpiresAt: open ? null : new Date(+now + 7 * 86400000)}], {session: context.session}))[0];
  await ClassInvitation.deleteOne({classId: row._id, userId: req.user!.id}, {session: context.session});
  await clearClassNotices(req.user!.id, row._id, context.session);
  await classAudit(req, context, AuditAction.CLASS_JOIN_REQUEST, row._id, {state: member.state});
  context.notify.add(String(row.ownerUserId));
  return {membership: {classId: String(row._id), state: member.state}, alreadyMember: false};
}
export async function joinClass(req: Request) {
  return mutateClass(req, async context => enrol(req, context, (await resolveClassCode(req.body.code, context.session)).row));
}
export async function listClassMembers(req: Request) {
  const {row} = await loadClassForTeacher(req.params.id, req.user!.id);
  if (row.status !== 'ACTIVE') return {items: [], nextCursor: null};
  const members = await eligibleClassMembers(row._id, (req.query.state as 'ACTIVE' | 'PENDING') ?? 'ACTIVE');
  const limit = Number(req.query.limit ?? 60), rows = members.filter(member => !req.query.cursor || String(member._id) > String(req.query.cursor));
  return {items: rows.slice(0, limit).map(memberDto), nextCursor: rows.length > limit ? String(rows[limit - 1]._id) : null};
}
function memberDto(member: MembershipDocument) {
  return {memberId: String(member._id), displayName: member.teacherDisplayName || member.classAlias, note: member.teacherNote ?? '', state: member.state, joinedAt: member.joinedAt};
}
export async function changeClassMember(req: Request, action: 'approve' | 'reject' | 'remove' | 'restore' | 'edit') {
  const result = await mutateClass(req, async context => {
    const {row, profile} = await loadClassForTeacher(req.params.id, req.user!.id, context.session, true);
    const expired = await ClassMembership.exists({_id: req.params.memberId, classId: row._id, role: 'STUDENT', state: 'PENDING', pendingExpiresAt: {$lte: authClock.now()}}).session(context.session);
    await expireClassPending(row._id, context.session);
    if (expired) return {expired: true};
    const member = await ClassMembership.findOne({_id: req.params.memberId, classId: row._id,
      ...(action === 'restore' ? {state: 'REMOVED'} : {role: 'STUDENT'})}).session(context.session);
    if (!member) throw classMissing();
    if (action === 'restore') {
      await ClassMembership.deleteOne({_id: member._id, state: 'REMOVED'}, {session: context.session});
    } else {
      await lockClassAccount(member.userId, context.session);
      if (!['ACTIVE', 'PENDING'].includes(member.state)) throw stateError();
      if (action === 'approve') {
        if (member.state !== 'PENDING' || member.consentVersion !== classConsentVersion) throw stateError();
        const cap = profile.status === 'APPROVED' ? 60 : 5;
        if (!(await Classroom.updateOne({_id: row._id, memberCount: {$lt: cap}, pendingCount: {$gt: 0}}, {$inc: {memberCount: 1, pendingCount: -1}}, {session: context.session})).matchedCount) {
          throw new AppError('Lớp đã đủ học sinh.', 409, 'CLASS_FULL');
        }
        member.set({state: 'ACTIVE', pendingExpiresAt: null}); await member.save({session: context.session});
        await classNotice(context, member.userId, row._id, 'CLASS_JOIN_APPROVED', `APPROVED:${member._id}`, row.name);
      } else if (action === 'edit') {
        if (member.consentVersion !== classConsentVersion) throw stateError();
        if ('displayName' in req.body) member.teacherDisplayName = req.body.displayName ?? undefined;
        if ('note' in req.body) member.teacherNote = req.body.note;
        await member.save({session: context.session});
      } else {
        if (action === 'reject' && member.state !== 'PENDING') throw stateError();
        await Classroom.updateOne({_id: row._id}, {$inc: {[member.state === 'ACTIVE' ? 'memberCount' : 'pendingCount']: -1}}, {session: context.session});
        await clearClassNotices(member.userId, row._id, context.session);
        if (action === 'reject') await ClassMembership.deleteOne({_id: member._id}, {session: context.session});
        else {
          await ClassMembership.replaceOne({_id: member._id}, {classId: row._id, userId: member.userId, state: 'REMOVED'}, {session: context.session});
          await ClassInvitation.deleteOne({classId: row._id, userId: member.userId}, {session: context.session});
          await classNotice(context, member.userId, row._id, 'CLASS_MEMBER_REMOVED', `REMOVED:${member._id}`, row.name);
        }
      }
    }
    await classAudit(req, context, {approve: AuditAction.CLASS_MEMBER_APPROVE, reject: AuditAction.CLASS_MEMBER_REJECT, remove: AuditAction.CLASS_MEMBER_REMOVE,
      restore: AuditAction.CLASS_MEMBER_RESTORE, edit: AuditAction.CLASS_ALIAS_UPDATE}[action], row._id, {memberId: String(member._id)});
    context.notify.add(String(member.userId));
    return action === 'restore' ? {restored: true} : action === 'edit' ? memberDto(member) : {memberId: String(member._id), state: action === 'approve' ? 'ACTIVE' : action === 'remove' ? 'REMOVED' : 'LEFT'};
  });
  if ('expired' in result) throw stateError();
  return result;
}
export async function ownClassMembership(req: Request, action: 'leave' | 'alias' | 'consent') {
  return mutateClass(req, async context => {
    const row = await Classroom.findById(req.params.id).session(context.session);
    if (!row) throw classMissing();
    if (row.ownerUserId.equals(req.user!.id)) throw new AppError('Giáo viên chủ lớp cần lưu trữ lớp thay vì rời lớp.', 409, 'OWNER_CANNOT_LEAVE');
    const member = await ClassMembership.findOne({classId: row._id, userId: req.user!.id}).session(context.session);
    if (!member || member.state === 'REMOVED') {if (action === 'leave') return {left: true}; throw classMissing();}
    if (member.role !== 'STUDENT') throw new AppError('Thao tác này dành cho học sinh.', 403, 'CLASS_ROLE_FORBIDDEN');
    if (action === 'leave') {
      await Classroom.updateOne({_id: row._id}, {$inc: {[member.state === 'ACTIVE' ? 'memberCount' : 'pendingCount']: -1}}, {session: context.session});
      await ClassMembership.deleteOne({_id: member._id}, {session: context.session});
      await clearClassNotices(req.user!.id, row._id, context.session);
    } else {
      if (member.state === 'PENDING' && member.pendingExpiresAt && +member.pendingExpiresAt <= +authClock.now()) throw stateError();
      if (action === 'consent') {confirmClassConsent(req.body); member.set({consentVersion: classConsentVersion, consentAt: authClock.now(), eligibilityConfirmedAt: authClock.now()});}
      else member.classAlias = req.body.classAlias ?? `Học viên ${String(member._id).slice(-6)}`;
      await member.save({session: context.session});
    }
    context.notify.add(String(row.ownerUserId));
    await classAudit(req, context, action === 'leave' ? AuditAction.CLASS_MEMBER_LEAVE : action === 'alias' ? AuditAction.CLASS_ALIAS_UPDATE : AuditAction.CLASS_CONSENT, row._id);
    return action === 'leave' ? {left: true} : {classAlias: member.classAlias, consentVersion: member.consentVersion};
  });
}
export async function myClasses(req: Request) {
  const limit = Number(req.query.limit ?? 60), cursor = req.query.cursor ? {_id: {$gt: req.query.cursor}} : {};
  const members = await ClassMembership.find({userId: req.user!.id, ...cursor, state: {$in: ['ACTIVE', 'PENDING']}, $or: [{state: 'ACTIVE'}, {pendingExpiresAt: {$gt: authClock.now()}}]}).sort({_id: 1}).limit(limit + 1);
  const invites = await ClassInvitation.find({userId: req.user!.id, ...cursor, expiresAt: {$gt: authClock.now()}}).sort({_id: 1}).limit(limit + 1);
  const combined = [...members, ...invites].sort((a, b) => String(a._id).localeCompare(String(b._id)));
  const selected = new Set(combined.slice(0, limit).map(row => String(row._id)));
  const items = [];
  const presentationClasses: {classId: string; userId: string}[] = [];
  for (const member of members) {
    if (!selected.has(String(member._id))) continue;
    const row = await Classroom.findById(member.classId); if (!row) continue;
    const profile = await TeacherApplication.findOne({userId: row.ownerUserId});
    const owner = await User.findOne({_id: row.ownerUserId, ...activeAccount}).select('_id');
    if (member.role === 'TEACHER' && (!row.ownerUserId.equals(member.userId) || member.state !== 'ACTIVE' || !owner ||
      !profile || !['APPROVED', 'PENDING'].includes(profile.status) || profile.classroomAccessSuspended)) continue;
    if (member.role === 'STUDENT' && member.state === 'ACTIVE' && member.consentVersion === classConsentVersion && member.consentAt && member.eligibilityConfirmedAt &&
      row.status === 'ACTIVE' && owner && profile?.status === 'APPROVED' && !profile.classroomAccessSuspended) presentationClasses.push({classId: String(row._id), userId: String(row.ownerUserId)});
    items.push({classId: String(row._id), name: row.name, description: row.description, role: member.role, state: member.state, classAlias: member.classAlias,
      consentCurrent: member.role === 'TEACHER' || member.consentVersion === classConsentVersion, consentVersion: classConsentVersion,
      teacherName: owner ? safeTeacherName(profile?.displayName) : 'Giáo viên đã xóa tài khoản', teacherVerified: Boolean(owner && profile?.status === 'APPROVED'),
      archived: row.status === 'ARCHIVED', suspended: !owner || profile?.status === 'REVOKED' || Boolean(profile?.classroomAccessSuspended)});
  }
  const invitations = [];
  for (const invite of invites) {
    if (!selected.has(String(invite._id))) continue;
    const row = await Classroom.findOne({_id: invite.classId, status: 'ACTIVE'}); if (!row) continue;
    const profile = await TeacherApplication.findOne({userId: row.ownerUserId, status: {$in: ['APPROVED', 'PENDING']}});
    if (!profile || profile.classroomAccessSuspended || !await User.exists({_id: row.ownerUserId, ...activeAccount}) || !await classOwnerBound(row._id, row.ownerUserId)) continue;
    invitations.push({id: String(invite._id), className: row.name, teacherName: safeTeacherName(profile.displayName), teacherVerified: profile.status === 'APPROVED', joinMode: row.joinMode, consent: classConsent, expiresAt: invite.expiresAt});
  }
  const paths = await classPresentationPaths(presentationClasses);
  return {items: items.map(item => ({...item, studentPath: paths.get(item.classId) ?? null})), invitations, nextCursor: combined.length > limit ? String(combined[limit - 1]._id) : null};
}
export async function inviteToClass(req: Request) {
  return mutateClass(req, async context => {
    const {row} = await loadClassForTeacher(req.params.id, req.user!.id, context.session, true);
    // A fixed receipt avoids exposing whether an email has an account or existing membership.
    const target = await User.findOne({...activeAccount, email: req.body.identifier.trim().toLowerCase()}).session(context.session);
    if (!target || target._id.equals(req.user!.id)) return {accepted: true};
    await lockClassAccount(target._id, context.session);
    const member = await ClassMembership.findOne({classId: row._id, userId: target._id}).session(context.session);
    if (member && member.state !== 'REMOVED') return {accepted: true};
    const existing = await ClassInvitation.findOne({classId: row._id, userId: target._id, expiresAt: {$gt: authClock.now()}}).session(context.session);
    if (existing) return {accepted: true};
    if (await ClassInvitation.countDocuments({classId: row._id, expiresAt: {$gt: authClock.now()}}).session(context.session) >= 30) {
      return {accepted: true};
    }
    // The owner account fence serializes invitations, including their independent 30-slot cap.
    if (member) {
      await ClassMembership.deleteOne({_id: member._id, state: 'REMOVED'}, {session: context.session});
      await classAudit(req, context, AuditAction.CLASS_MEMBER_RESTORE, row._id, {memberId: String(member._id)});
    }
    const invite = await ClassInvitation.findOneAndUpdate({classId: row._id, userId: target._id}, {$set: {invitedBy: req.user!.id, expiresAt: new Date(+authClock.now() + 7 * 86400000)}}, {session: context.session, upsert: true, new: true});
    await classNotice(context, target._id, row._id, 'CLASS_INVITATION', `INVITE:${invite!._id}`, row.name);
    await classAudit(req, context, AuditAction.CLASS_INVITE, row._id);
    return {accepted: true};
  });
}
export async function answerClassInvitation(req: Request, accept: boolean) {
  return mutateClass(req, async context => {
    const invite = await ClassInvitation.findOne({_id: req.params.id, userId: req.user!.id, expiresAt: {$gt: authClock.now()}}).session(context.session);
    if (!invite) throw classMissing();
    const row = await Classroom.findOne({_id: invite.classId, status: 'ACTIVE'}).session(context.session); if (!row) throw classMissing();
    if (accept) return enrol(req, context, row);
    await ClassInvitation.deleteOne({_id: invite._id}, {session: context.session});
    await clearClassNotices(req.user!.id, row._id, context.session);
    return {declined: true};
  });
}
