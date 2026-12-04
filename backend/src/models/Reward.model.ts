import {Schema, model} from 'mongoose';

export const rewardKinds = ['BADGE', 'TITLE', 'VOUCHER_CODE', 'CUSTOM_TEXT'] as const;
export const RewardDefinition = model('RewardDefinition', new Schema({
  seedKey: {type: String},
  name: {type: String, required: true, trim: true, maxlength: 100},
  description: {type: String, default: '', maxlength: 500},
  icon: {type: String, default: '🏅', maxlength: 100},
  kind: {type: String, enum: rewardKinds, required: true},
  criteria: {type: {type: String, enum: ['STREAK_DAYS'], default: 'STREAK_DAYS'}, threshold: {type: Number, required: true, min: 1}},
  active: {type: Boolean, default: true},
  validFrom: {type: Date, default: null}, validTo: {type: Date, default: null},
  maxGrants: {type: Number, default: null, min: 0},
  grantedCount: {type: Number, default: 0, min: 0},
  oncePerUser: {type: Boolean, default: true},
}, {timestamps: true, collection: 'reward_definitions'})
  .index({seedKey: 1}, {unique: true, sparse: true}).index({active: 1, 'criteria.threshold': 1}));

export const RewardGrant = model('RewardGrant', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true, ref: 'User'},
  definitionId: {type: Schema.Types.ObjectId, required: true, ref: 'RewardDefinition'},
  period: {type: String, required: true},
  grantedAt: {type: Date, default: Date.now},
  streakDays: {type: Number, required: true},
  streakStart: String, streakEnd: String,
  status: {type: String, enum: ['GRANTED', 'CLAIMED', 'REVOKED'], default: 'GRANTED'},
  name: {type: String, required: true}, description: String, icon: String,
  kind: {type: String, enum: rewardKinds, required: true},
  voucherCode: {type: String, select: false},
  seenAt: {type: Date, default: null}, claimedAt: Date, revokedAt: Date,
  reason: {type: String, maxlength: 500},
}, {collection: 'reward_grants'})
  .index({userId: 1, definitionId: 1, period: 1}, {unique: true})
  .index({definitionId: 1, grantedAt: -1}).index({userId: 1, grantedAt: -1}).index({grantedAt: -1}));

export const RewardVoucher = model('RewardVoucher', new Schema({
  definitionId: {type: Schema.Types.ObjectId, required: true},
  codeHash: {type: String, required: true, select: false},
  code: {type: String, required: true, select: false},
  allocatedTo: {type: Schema.Types.ObjectId, default: null},
}, {collection: 'reward_vouchers'})
  .index({definitionId: 1, codeHash: 1}, {unique: true}).index({definitionId: 1, allocatedTo: 1}));

export const RewardEvaluation = model('RewardEvaluation', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true, unique: true},
  currentStreak: {type: Number, default: 0},
  evaluatedAt: {type: Date, required: true},
}, {collection: 'reward_evaluations'}).index({evaluatedAt: 1}));
