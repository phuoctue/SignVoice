import {Schema, model} from 'mongoose';

// Production DDL is owner-managed; reset fails closed until the TTL index exists.
export const LearningAdminBackup = model('LearningAdminBackup', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  actorId: {type: Schema.Types.ObjectId, required: true},
  scope: {type: String, enum: ['ALL', 'TOPIC'], required: true},
  topicId: Schema.Types.ObjectId,
  includeRewards: {type: Boolean, default: false},
  snapshots: {type: Schema.Types.Mixed, required: true, select: false},
  filters: {type: Schema.Types.Mixed, required: true, select: false},
  counts: {type: Schema.Types.Mixed, required: true},
  createdAt: {type: Date, required: true},
  expiresAt: {type: Date, required: true},
  restoredAt: Date,
}, {collection: 'learning_admin_backups', autoCreate: process.env.NODE_ENV === 'test', autoIndex: process.env.NODE_ENV === 'test'})
  .index({expiresAt: 1}, {expireAfterSeconds: 0, name: 'learning_admin_backup_ttl'})
  .index({userId: 1, createdAt: -1}));
