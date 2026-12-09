import {Schema, model} from 'mongoose';

export const deletionStatuses = ['PENDING', 'CANCELLED', 'PURGE_FAILED'] as const;
// Production indexes are provisioned explicitly, never during startup.
export const AccountDeletionRequest = model('AccountDeletionRequest', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  requestedAt: {type: Date, required: true},
  scheduledPurgeAt: {type: Date, required: true},
  status: {type: String, enum: deletionStatuses, required: true},
  attempts: {type: Number, default: 0},
  lastAttemptAt: Date,
}, {collection: 'account_deletion_requests', autoCreate: process.env.NODE_ENV === 'test', autoIndex: process.env.NODE_ENV === 'test'})
  .index({userId: 1}, {unique: true, name: 'account_deletion_user_unique'})
  .index({status: 1, scheduledPurgeAt: 1, _id: 1}, {name: 'account_deletion_due'})
  .index({status: 1, lastAttemptAt: 1, scheduledPurgeAt: 1, _id: 1}, {name: 'account_deletion_retry'}));

export const AccountDeletionTombstone = model('AccountDeletionTombstone', new Schema({
  hashedUserId: {type: String, required: true},
  purgedAt: {type: Date, required: true},
  counts: {type: Map, of: Number, required: true},
}, {collection: 'account_deletion_tombstones', versionKey: false,
  autoCreate: process.env.NODE_ENV === 'test', autoIndex: process.env.NODE_ENV === 'test'})
  .index({hashedUserId: 1}, {unique: true, name: 'account_deletion_tombstone_unique'}));
