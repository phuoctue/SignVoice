import {Schema, model} from 'mongoose';

export const teacherStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const;
export const teacherRoles = ['TEACHER', 'ASSISTANT', 'INTERPRETER'] as const;
const schema = new Schema({
  userId: {type: Schema.Types.ObjectId, ref: 'User', required: true},
  displayName: {type: String, required: true, trim: true, maxlength: 80},
  organisation: {type: String, required: true, trim: true, maxlength: 120},
  role: {type: String, enum: teacherRoles, required: true},
  isDeaf: {type: Boolean},
  message: {type: String, trim: true, maxlength: 500, default: ''},
  status: {type: String, enum: teacherStatuses, default: 'PENDING', required: true},
  reviewedBy: {type: Schema.Types.ObjectId, ref: 'User', default: null},
  reviewedAt: {type: Date, default: null},
  cooldownResetAt: {type: Date, default: null},
  reviewReason: {type: String, maxlength: 300, default: ''},
  version: {type: Number, default: 1, required: true},
  activeClassCount: {type: Number, default: 0},
  classroomAccessSuspended: {type: Boolean, default: false},
  onboardingUnderstoodAt: {type: Date, default: null},
}, {timestamps: true, collection: 'teacher_applications'});
schema.index({userId: 1}, {unique: true});
schema.index({status: 1, _id: 1});
export const TeacherApplication = model('TeacherApplication', schema);
