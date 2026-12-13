import {PipelineStage, Types} from 'mongoose';
import {Classroom, ClassInvitation, ClassMembership} from '../models/Class.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {User} from '../models/User.model';
import {activeAccount} from './class-access.service';
import {authClock} from './auth-clock';
import {classConsentVersion} from './class-policy';

const cap = 100;
// Each lookup uses an existing owner/user/class index; one deadline covers the whole count.
function eligibleOwner(classId: string, ownerId: string): PipelineStage[] {
  return [
    {$lookup: {from: TeacherApplication.collection.name, localField: ownerId, foreignField: 'userId',
      pipeline: [{$match: {status: {$in: ['APPROVED', 'PENDING']}, classroomAccessSuspended: {$ne: true}}}, {$limit: 1}], as: 'profile'}},
    {$match: {'profile.0': {$exists: true}}},
    {$lookup: {from: User.collection.name, localField: ownerId, foreignField: '_id',
      pipeline: [{$match: activeAccount}, {$project: {_id: 1}}], as: 'owner'}},
    {$match: {'owner.0': {$exists: true}}},
    {$lookup: {from: ClassMembership.collection.name, localField: classId, foreignField: 'classId',
      let: {ownerId: `$${ownerId}`}, pipeline: [{$match: {role: 'TEACHER', state: 'ACTIVE',
        $expr: {$eq: ['$userId', '$$ownerId']}}}, {$limit: 1}], as: 'binding'}},
    {$match: {'binding.0': {$exists: true}}},
  ];
}

export async function countClassRequests(userId: Types.ObjectId) {
  const rows = await Classroom.aggregate<{count: number}>([
    {$match: {ownerUserId: userId, status: 'ACTIVE'}},
    ...eligibleOwner('_id', 'ownerUserId'),
    {$lookup: {from: ClassMembership.collection.name, localField: '_id', foreignField: 'classId', pipeline: [
      {$match: {role: 'STUDENT', state: 'PENDING', consentVersion: classConsentVersion,
        consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}, pendingExpiresAt: {$gt: authClock.now()},
        classAlias: {$type: 'string', $ne: ''}}},
      {$lookup: {from: User.collection.name, localField: 'userId', foreignField: '_id',
        pipeline: [{$match: activeAccount}, {$project: {_id: 1}}], as: 'student'}},
      {$match: {'student.0': {$exists: true}}}, {$limit: cap}, {$project: {_id: 1}},
    ], as: 'requests'}},
    {$unwind: '$requests'}, {$limit: cap}, {$count: 'count'},
  ]).hint({ownerUserId: 1, status: 1}).option({maxTimeMS: 3000});
  return rows[0]?.count ?? 0;
}

export async function countClassInvitations(userId: Types.ObjectId) {
  const rows = await ClassInvitation.aggregate<{count: number}>([
    {$match: {userId, expiresAt: {$gt: authClock.now()}}},
    {$lookup: {from: Classroom.collection.name, localField: 'classId', foreignField: '_id',
      pipeline: [{$match: {status: 'ACTIVE'}}], as: 'classroom'}},
    {$unwind: '$classroom'},
    ...eligibleOwner('classId', 'classroom.ownerUserId'),
    {$limit: cap}, {$count: 'count'},
  ]).hint({userId: 1, expiresAt: 1}).option({maxTimeMS: 3000});
  return rows[0]?.count ?? 0;
}
