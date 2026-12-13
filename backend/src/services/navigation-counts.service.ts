import {Types} from 'mongoose';
import {Classroom, ClassInvitation, ClassMembership} from '../models/Class.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {User} from '../models/User.model';
import {activeAccount, classOwnerBound, eligibleClassMembers} from './class-access.service';
import {authClock} from './auth-clock';

export async function countClassRequests(userId: Types.ObjectId) {
  const profile = await TeacherApplication.findOne({userId, status: {$in: ['APPROVED', 'PENDING']}, classroomAccessSuspended: {$ne: true}}).maxTimeMS(3000);
  if (!profile) return 0;
  const bound = await ClassMembership.find({userId, role: 'TEACHER', state: 'ACTIVE'}).distinct('classId').maxTimeMS(3000);
  const classes = await Classroom.find({ownerUserId: userId, status: 'ACTIVE', _id: {$in: bound}}).maxTimeMS(3000);
  let count = 0;
  for (const classroom of classes) {
    count += (await eligibleClassMembers(classroom._id, 'PENDING')).length;
    if (count >= 100) return 100;
  }
  return count;
}

export async function countClassInvitations(userId: Types.ObjectId) {
  let count = 0;
  const invitations = ClassInvitation.find({userId, expiresAt: {$gt: authClock.now()}}).maxTimeMS(3000).cursor();
  try {
    for await (const invite of invitations) {
      const classroom = await Classroom.findOne({_id: invite.classId, status: 'ACTIVE'}).maxTimeMS(3000);
      if (!classroom) continue;
      const profile = await TeacherApplication.exists({userId: classroom.ownerUserId, status: {$in: ['APPROVED', 'PENDING']}, classroomAccessSuspended: {$ne: true}}).maxTimeMS(3000);
      if (!profile || !await User.exists({_id: classroom.ownerUserId, ...activeAccount}).maxTimeMS(3000) ||
        !await classOwnerBound(classroom._id, classroom.ownerUserId)) continue;
      if (++count >= 100) break;
    }
  } finally {await invitations.close();}
  return count;
}
