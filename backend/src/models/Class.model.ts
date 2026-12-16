import {Schema, model} from 'mongoose';

const classroom = new Schema({
  ownerUserId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true, maxlength: 80},
  description: {type: String, default: '', maxlength: 300},
  level: {type: String, default: '', maxlength: 40},
  joinMode: {type: String, enum: ['APPROVE', 'OPEN'], default: 'APPROVE', required: true},
  joinCodeHash: {type: String, default: null}, joinCodeExpiresAt: {type: Date, default: null},
  previousJoinCodeHash: {type: String, default: null}, previousJoinCodeExpiresAt: {type: Date, default: null},
  memberCount: {type: Number, default: 0}, pendingCount: {type: Number, default: 0},
  joinWindowAt: {type: Date, default: () => new Date(0)}, joinWindowCount: {type: Number, default: 0},
  status: {type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE', required: true},
  archivedAt: {type: Date, default: null}, retentionUntil: {type: Date, default: null},
  consentVersion: {type: String, required: true},
}, {collection: 'classes', timestamps: true});
classroom.index({ownerUserId: 1, status: 1});
classroom.index({joinCodeHash: 1}, {unique: true, partialFilterExpression: {joinCodeHash: {$type: 'string'}}});
classroom.index({previousJoinCodeHash: 1}, {partialFilterExpression: {previousJoinCodeHash: {$type: 'string'}}});
classroom.index({retentionUntil: 1}, {partialFilterExpression: {status: 'ARCHIVED'}});
export const Classroom = model('Classroom', classroom);

// Removed markers deliberately have no alias, consent, role or timestamps.
const membership = new Schema({
  classId: {type: Schema.Types.ObjectId, required: true}, userId: {type: Schema.Types.ObjectId, required: true},
  role: {type: String, enum: ['TEACHER', 'STUDENT']},
  state: {type: String, enum: ['PENDING', 'ACTIVE', 'REMOVED'], required: true},
  classAlias: {type: String, maxlength: 40}, teacherDisplayName: {type: String, maxlength: 40}, teacherNote: {type: String, maxlength: 300},
  consentAt: Date, consentVersion: String, eligibilityConfirmedAt: Date, joinedAt: Date, pendingExpiresAt: Date,
}, {collection: 'class_memberships', versionKey: false});
membership.index({classId: 1, userId: 1}, {unique: true});
membership.index({userId: 1, state: 1});
membership.index({classId: 1, state: 1, role: 1});
membership.index({state: 1, pendingExpiresAt: 1});
export const ClassMembership = model('ClassMembership', membership);

const invitation = new Schema({
  classId: {type: Schema.Types.ObjectId, required: true}, userId: {type: Schema.Types.ObjectId, required: true},
  invitedBy: {type: Schema.Types.ObjectId, required: true}, expiresAt: {type: Date, required: true},
}, {collection: 'class_invitations', timestamps: true});
invitation.index({classId: 1, userId: 1}, {unique: true});
invitation.index({userId: 1, expiresAt: 1});
invitation.index({expiresAt: 1}, {expireAfterSeconds: 0});
export const ClassInvitation = model('ClassInvitation', invitation);

export type ClassroomDocument = NonNullable<Awaited<ReturnType<typeof Classroom.findOne>>>;
export type MembershipDocument = NonNullable<Awaited<ReturnType<typeof ClassMembership.findOne>>>;

const assignment = new Schema({
  classId: {type: Schema.Types.ObjectId, required: true}, createdBy: {type: Schema.Types.ObjectId, required: true},
  kind: {type: String, enum: ['TOPIC', 'COLLECTION', 'SENTENCES'], required: true},
  source: {type: new Schema({topicId: Schema.Types.ObjectId, collectionId: Schema.Types.ObjectId, unitIds: [Schema.Types.ObjectId], offset: Number, limit: Number}, {_id: false}), required: true},
  items: {type: [new Schema({kind: {type: String, enum: ['WORD', 'SENTENCE'], required: true}, refId: {type: Schema.Types.ObjectId, required: true}, contentVersion: {type: Number, min: 1, required: function (this: {kind: string}): boolean {return this.kind === 'SENTENCE';}}}, {_id: false})], required: true,
    validate: (items: unknown[]) => items.length > 0 && items.length <= 200},
  title: {type: String, required: true, maxlength: 120}, instructions: {type: String, default: '', maxlength: 500},
  openAt: {type: Date, required: true}, dueAt: {type: Date, required: true},
  requirements: {type: new Schema({cameraRequired: {type: Boolean, default: false}}, {_id: false}), default: () => ({})},
  status: {type: String, enum: ['ACTIVE', 'CANCELLED'], default: 'ACTIVE', required: true},
}, {collection: 'assignments', timestamps: true});
assignment.index({classId: 1, status: 1, dueAt: 1});
assignment.index({'items.refId': 1});
export const Assignment = model('Assignment', assignment);

export const assignmentTimingSchema = new Schema({
  lastAt: {type: Date, required: true}, seconds: {type: Number, default: 0}, ended: {type: Boolean, default: false},
}, {_id: false});
const assignmentProgress = new Schema({
  assignmentId: {type: Schema.Types.ObjectId, required: true}, classId: {type: Schema.Types.ObjectId, required: true}, userId: {type: Schema.Types.ObjectId, required: true},
  startedAt: {type: Date, default: null}, completedAt: {type: Date, default: null},
  activeSeconds: {type: Number, default: 0, min: 0}, attempts: {type: Number, default: 0, min: 0},
  correct: {type: Number, default: 0, min: 0}, answered: {type: Number, default: 0, min: 0},
  lessonTiming: {type: assignmentTimingSchema},
  cameraNotApplicable: {type: Boolean, default: false},
  cameraNotApplicableReason: {type: String, enum: ['NO_CAMERA', 'PERMISSION_DENIED', 'ACCESSIBILITY', 'DEVICE_UNSUPPORTED']},
  lastNudgeAt: {type: Date, default: null},
}, {collection: 'assignment_progress', timestamps: true});
assignmentProgress.index({assignmentId: 1, userId: 1}, {unique: true});
assignmentProgress.index({classId: 1, userId: 1});
export const AssignmentProgress = model('AssignmentProgress', assignmentProgress);
export type AssignmentDocument = NonNullable<Awaited<ReturnType<typeof Assignment.findOne>>>;
