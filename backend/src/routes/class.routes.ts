import {Router, RequestHandler} from 'express';
import {rateLimit, ipKeyGenerator} from 'express-rate-limit';
import {z} from 'zod';
import {requireAuth, requirePermanentAccount} from '../common/middlewares/auth.middleware';
import {requireProxyClientIp} from '../common/middlewares/auth-rate-limit';
import {validate} from '../common/middlewares/validate.middleware';
import {AppError} from '../common/errors/AppError';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {classTeacherProfile, loadClassForTeacher, recordClassDenial} from '../services/class-access.service';
import {classAlias, classText, classConsent} from '../services/class-policy';
import {classDto, createClass, listClasses, mutateClass, updateClass} from '../services/class.service';
import {previewClass, joinClass, myClasses, listClassMembers, changeClassMember, ownClassMembership, inviteToClass, answerClassInvitation} from '../services/class-membership.service';
import {ensureClassroomIndexes} from '../services/class-indexes.service';
import {streamUserExport} from '../services/user-export.service';
import {classPresentation, shareClassPresentation} from '../services/presentation-live.service';
import {assignmentStatuses, createAssignment, updateAssignment, listAssignments, myAssignments, assignmentBoard, memberAssignments, cameraNotApplicable, exportAssignment, nudgeAssignment} from '../services/assignment.service';

const router = Router();
const prefixes = ['/classes', '/me/classes', '/me/assignments', '/class-invitations', '/teachers/onboarding'];
router.use(prefixes, (_req, res, next) => {res.set('Cache-Control', 'no-store'); next();}, requireAuth, requirePermanentAccount);
const limit = (count: number, windowMs = 60000, perClass = false) => rateLimit({windowMs, limit: count,
  keyGenerator: req => perClass ? `${req.user!.id}:${req.params.id.toLowerCase()}` : String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false,
  message: {success: false, error: {code: 'CLASS_RATE_LIMITED', message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.'}}});
const reads = limit(120), writes = limit(30);
router.use(prefixes, (req, res, next) => (req.method === 'GET' ? reads : writes)(req, res, next));
router.use(['/classes', '/me/classes', '/me/assignments', '/class-invitations'], async (_req, _res, next) => {
  try {await ensureClassroomIndexes(); next();} catch (error) {next(error);}
});
const invalidCodeLimiter = (ip: boolean) => rateLimit({windowMs: 600000, limit: ip ? 100 : 5,
  keyGenerator: req => ip ? ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown') : String(req.user!.id),
  standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.locals.invalidClassCode !== true,
  handler: (req, res) => {
    void recordClassDenial(req, true).catch(() => {console.warn('Classroom security audit unavailable');});
    res.status(429).json({success: false, error: {code: 'CLASS_CODE_RATE_LIMITED', message: 'Bạn đã thử nhiều mã không hợp lệ. Vui lòng chờ 10 phút.'}});
  },
  message: {success: false, error: {code: 'CLASS_CODE_RATE_LIMITED', message: 'Bạn đã thử nhiều mã không hợp lệ. Vui lòng chờ 10 phút.'}}});
const codeLimits = [requireProxyClientIp, invalidCodeLimiter(false), invalidCodeLimiter(true)];
const empty = z.object({}).strict(), id = z.string().regex(/^[a-f\d]{24}$/i), params = z.object({id}).strict();
const page = {limit: z.coerce.number().int().min(1).max(60).default(60), cursor: id.optional()};
const consent = {consentVersion: z.string().min(1).max(40), eligibilityConfirmed: z.boolean()};
const code = z.string().min(1).max(24);
function check(body: z.ZodType = empty, path: z.ZodObject = empty, query: z.ZodObject = empty): RequestHandler {
  const middleware = validate(z.object({body, params: path, query}));
  return (req, res, next) => {
    if (req.body === undefined) req.body = {};
    return middleware(req, res, error => next(error instanceof AppError && error.code === 'VALIDATION_ERROR' ?
      new AppError('Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường.', 422, error.code) : error));
  };
}
function handle(operation: (req: Parameters<RequestHandler>[0]) => Promise<unknown>, status = 200): RequestHandler {
  return async (req, res, next) => {
    try {const data = await operation(req); res.status(status === 201 && (data as {alreadyMember?: boolean})?.alreadyMember ? 200 : status).json({success: true, data});}
    catch (error) {
      if (error instanceof AppError && error.code === 'UNREVIEWED_CONTENT_CONFIRM') {
        res.status(409).json({success: false, error: {code: error.code, message: error.message}, data: {unitIds: (error as AppError & {unitIds: string[]}).unitIds}}); return;
      }
      if (error instanceof AppError && error.code === 'CLASS_CODE_INVALID') res.locals.invalidClassCode = true;
      if (error instanceof AppError && error.code === 'NOT_FOUND' && req.params.id) await recordClassDenial(req).catch(() => {console.warn('Classroom security audit unavailable');});
      next(error);
    }
  };
}
const fields = {name: classText(80), description: z.string().trim().max(300).refine(value => !/\p{Cc}/u.test(value)).optional(), level: z.string().trim().max(40).optional(), joinMode: z.enum(['APPROVE', 'OPEN']).optional()};
router.get('/teachers/onboarding', check(), handle(async req => ({understood: Boolean((await classTeacherProfile(req.user!.id)).onboardingUnderstoodAt)})));
router.post('/teachers/onboarding', check(), handle(req => mutateClass(req, async context => {
  await classTeacherProfile(req.user!.id, context.session);
  await TeacherApplication.updateOne({userId: req.user!.id, onboardingUnderstoodAt: null}, {$set: {onboardingUnderstoodAt: new Date()}}, {session: context.session});
  return {understood: true};
})));
router.post('/classes/join/preview', ...codeLimits, check(z.object({code}).strict()), handle(previewClass));
router.post('/classes/join', ...codeLimits, check(z.object({code, classAlias, ...consent}).strict()), handle(joinClass, 201));
router.post('/classes', limit(10, 3600000), check(z.object(fields).strict()), handle(createClass, 201));
router.get('/classes', check(empty, empty, z.object(page).strict()), handle(listClasses));
router.get('/me/classes/export', limit(5, 3600000), check(), async (req, res, next) => {
  try {await streamUserExport(req.user!.id, res, true);} catch (error) {next(error);}
});
router.get('/me/classes', check(empty, empty, z.object(page).strict()), handle(myClasses));
router.get('/classes/:id', check(empty, params), handle(async req => classDto((await loadClassForTeacher(req.params.id, req.user!.id)).row)));
router.get('/classes/:id/presentation', check(empty, params), handle(req => classPresentation(req.user!.id, req.params.id)));
router.post('/classes/:id/presentation', check(z.object({sessionId: z.string().regex(/^[a-f0-9]{32}$/), studentPath: z.string().startsWith('/').max(10000)}).strict(), params), handle(req => shareClassPresentation(req.user!.id, req.params.id, req.body.sessionId, req.body.studentPath)));
router.patch('/classes/:id', check(z.object(fields).partial().strict().refine(value => Object.keys(value).length > 0), params), handle(req => updateClass(req, 'update')));
router.post('/classes/:id/archive', check(empty, params), handle(req => updateClass(req, 'archive')));
router.post('/classes/:id/join-code', limit(10, 3600000, true), check(z.object({expiresInDays: z.number().int().min(1).max(30).optional()}).strict(), params), handle(req => updateClass(req, 'rotate')));
router.delete('/classes/:id/join-code', check(empty, params), handle(req => updateClass(req, 'disable')));
router.get('/classes/:id/members', check(empty, params, z.object({...page, state: z.enum(['ACTIVE', 'PENDING']).optional()}).strict()), handle(listClassMembers));
const memberParams = z.object({id, memberId: id}).strict();
router.post('/classes/:id/members/:memberId/approve', check(empty, memberParams), handle(req => changeClassMember(req, 'approve')));
router.post('/classes/:id/members/:memberId/reject', check(empty, memberParams), handle(req => changeClassMember(req, 'reject')));
router.post('/classes/:id/members/:memberId/restore', check(empty, memberParams), handle(req => changeClassMember(req, 'restore')));
router.delete('/classes/:id/members/:memberId', check(empty, memberParams), handle(req => changeClassMember(req, 'remove')));
router.patch('/classes/:id/members/:memberId', check(z.object({displayName: classAlias.nullable().optional(), note: z.string().trim().max(300).refine(value => !/\p{Cc}/u.test(value)).optional()}).strict().refine(value => Object.keys(value).length > 0), memberParams), handle(req => changeClassMember(req, 'edit')));
router.delete('/classes/:id/membership', check(empty, params), handle(req => ownClassMembership(req, 'leave')));
router.patch('/classes/:id/membership', check(z.object({classAlias: classAlias.nullable()}).strict(), params), handle(req => ownClassMembership(req, 'alias')));
router.post('/classes/:id/consent', check(z.object(consent).strict(), params), handle(req => ownClassMembership(req, 'consent')));
router.post('/classes/:id/invitations', limit(10, 3600000, true), check(z.object({identifier: z.email().max(254)}).strict(), params), handle(inviteToClass, 202));
router.post('/class-invitations/:id/accept', check(z.object({...consent, classAlias}).strict(), params), handle(req => answerClassInvitation(req, true), 201));
router.post('/class-invitations/:id/decline', check(empty, params), handle(req => answerClassInvitation(req, false)));
router.get('/classes/:id/privacy', check(empty, params), handle(async req => {
  const {ClassMembership} = await import('../models/Class.model');
  const member = await ClassMembership.findOne({classId: req.params.id, userId: req.user!.id, state: {$in: ['ACTIVE', 'PENDING']}});
  if (!member) throw new AppError('Không tìm thấy lớp học.', 404, 'NOT_FOUND');
  return {...classConsent, retentionDays: 90, myConsentAt: member.consentAt};
}));
export default router;

const assignmentParams = z.object({id, aid: id}).strict();
const assignmentFields = {title: classText(120), instructions: z.string().trim().max(500).refine(value => !/\p{Cc}/u.test(value)).optional(),
  dueAt: z.iso.datetime(), requirements: z.object({cameraRequired: z.boolean()}).strict().optional()};
const assignmentSource = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('TOPIC'), source: z.object({topicId: id, offset: z.number().int().min(0).max(100000).optional(), limit: z.number().int().min(1).max(200).optional()}).strict(), ...assignmentFields,
    openAt: z.iso.datetime().optional(), notifyStudents: z.boolean().optional(), acknowledgeUnreviewed: z.boolean().optional()}).strict(),
  z.object({kind: z.literal('COLLECTION'), source: z.object({collectionId: id}).strict(), ...assignmentFields,
    openAt: z.iso.datetime().optional(), notifyStudents: z.boolean().optional(), acknowledgeUnreviewed: z.boolean().optional()}).strict(),
  z.object({kind: z.literal('SENTENCES'), source: z.object({topicId: id, unitIds: z.array(id.transform(s => s.toLowerCase())).min(1).max(200).refine(ids => new Set(ids).size === ids.length).optional()}).strict(), ...assignmentFields,
    openAt: z.iso.datetime().optional(), notifyStudents: z.boolean().optional(), acknowledgeUnreviewed: z.boolean().optional()}).strict(),
]);
router.post('/classes/:id/assignments', limit(30, 3600000, true), check(assignmentSource, params), handle(createAssignment, 201));
router.get('/classes/:id/assignments', check(empty, params, z.object({...page, status: z.enum(['ACTIVE', 'OVERDUE', 'CANCELLED']).optional()}).strict()), handle(req => listAssignments(req)));
router.get('/classes/:id/assignments/:aid', check(empty, assignmentParams), handle(req => listAssignments(req, true)));
router.patch('/classes/:id/assignments/:aid', (req, _res, next) => {
  if (req.body && ['items', 'kind', 'source'].some(key => key in req.body)) return next(new AppError('Nội dung bài tập đã giao không thể thay đổi.', 422, 'ASSIGNMENT_ITEMS_IMMUTABLE'));
  next();
}, check(z.object(assignmentFields).partial().strict().refine(value => Object.keys(value).length > 0), assignmentParams), handle(req => updateAssignment(req)));
router.delete('/classes/:id/assignments/:aid', check(empty, assignmentParams), handle(req => updateAssignment(req, true)));
router.get('/me/assignments', check(empty, empty, z.object({limit: z.coerce.number().int().min(1).max(50).default(50), cursor: id.optional(), classId: id.optional(), status: z.enum(assignmentStatuses).optional()}).strict()), handle(myAssignments));
router.get('/classes/:id/assignments/:aid/progress', limit(20), check(empty, assignmentParams, z.object({...page, status: z.enum(assignmentStatuses).optional()}).strict()), handle(assignmentBoard));
router.get('/classes/:id/members/:memberId/assignments', check(empty, memberParams), handle(memberAssignments));
const cameraNotApplicableLimit = limit(20, 3600000);
const cameraNotApplicableBody = z.object({reason: z.enum(['NO_CAMERA', 'PERMISSION_DENIED', 'ACCESSIBILITY', 'DEVICE_UNSUPPORTED'])}).strict();
router.post('/me/assignments/:aid/camera-not-applicable', cameraNotApplicableLimit, check(cameraNotApplicableBody, z.object({aid: id}).strict()), handle(cameraNotApplicable));
router.post('/classes/:id/assignments/:aid/camera-not-applicable', cameraNotApplicableLimit, check(cameraNotApplicableBody, assignmentParams), handle(cameraNotApplicable));
router.post('/classes/:id/nudge', limit(20, 3600000, true), check(z.object({assignmentId: id}).strict(), params), handle(nudgeAssignment, 202));
router.get('/classes/:id/assignments/:aid/export.csv', limit(10, 3600000), check(empty, assignmentParams), async (req, res, next) => {
  try {
    const data = await exportAssignment(req);
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${data.filename}"`).send(data.csv);
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') await recordClassDenial(req).catch(() => {console.warn('Classroom security audit unavailable');});
    next(error);
  }
});
