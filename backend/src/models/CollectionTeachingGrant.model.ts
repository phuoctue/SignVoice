import {Schema, model} from 'mongoose';

export const teachingGrantStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const;
export const CollectionTeachingGrant = model('CollectionTeachingGrant', new Schema({
  collectionId: {type: Schema.Types.ObjectId, required: true},
  ownerId: {type: Schema.Types.ObjectId, required: true},
  teacherId: {type: Schema.Types.ObjectId, required: true},
  status: {type: String, enum: teachingGrantStatuses, default: 'PENDING', required: true},
  message: {type: String, default: '', maxlength: 500},
  shareToken: {type: String, required: true, select: false},
  version: {type: Number, default: 1, required: true},
  reviewedAt: {type: Date, default: null},
}, {timestamps: true, collection: 'collection_teaching_grants', autoIndex: process.env.NODE_ENV === 'test'})
  .index({collectionId: 1, teacherId: 1}, {unique: true})
  .index({teacherId: 1, status: 1, _id: 1})
  .index({ownerId: 1, collectionId: 1, _id: 1}));
