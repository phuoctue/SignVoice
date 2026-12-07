import {Schema, model} from 'mongoose';

const indexOptions = {autoCreate: process.env.NODE_ENV === 'test', autoIndex: process.env.NODE_ENV === 'test'};

export const rewardKinds = ['BADGE', 'TITLE', 'VOUCHER_CODE', 'CUSTOM_TEXT', 'AVATAR_FRAME', 'EMOJI', 'AVATAR_PICTURE', 'GOAL'] as const;
export const conditionKeys = ['STREAK_DAYS', 'DAILY_GOAL', 'WEEKLY_GOAL', 'FIRST_LESSON', 'TOPIC_COMPLETED', 'WORDS_REMEMBERED'] as const;
export const avatarKeys = Array.from({length:24}, (_,i) => `avatar-${String(i+1).padStart(2,'0')}`);
export const frameStyles = ['bronze', 'silver', 'gold', 'emerald', 'sapphire', 'ruby', 'rainbow', 'legend',
  'aurora', 'laurel', 'wings', 'flame', 'galaxy', 'crystal', 'dragon', 'phoenix'] as const;
/** GOAL stays readable for old rows/grants but can no longer be created or granted. */
export const creatableRewardKinds = ['BADGE', 'TITLE', 'VOUCHER_CODE', 'CUSTOM_TEXT', 'AVATAR_FRAME', 'EMOJI', 'AVATAR_PICTURE'] as const;
export const rewardTierKeys = ['COMMON', 'RARE', 'EPIC', 'LEGEND'] as const;
export const RewardDefinition = model('RewardDefinition', new Schema({
  seedKey: {type: String},
  name: {type: String, required: true, trim: true, maxlength: 100},
  description: {type: String, default: '', maxlength: 500},
  message: {type: String, default: '', maxlength: 160},
  avatarKey: {type: String, enum: avatarKeys},
  icon: {type: String, default: '🏅', maxlength: 100},
  kind: {type: String, enum: rewardKinds, required: true},
  frameStyle: {type: String, enum: frameStyles},
  tier: {type: String, enum: rewardTierKeys},
  // Set when an admin edits a row, so the startup catalogue upgrade never overwrites it.
  editedByAdmin: {type: Boolean, default: false},
  criteria: {type: {type: String, enum: conditionKeys, default: 'STREAK_DAYS'}, threshold: {type: Number, required: true, min: 1}},
  active: {type: Boolean, default: true},
  archivedAt: {type: Date, default: null},
  validFrom: {type: Date, default: null}, validTo: {type: Date, default: null},
  maxGrants: {type: Number, default: null, min: 0},
  grantedCount: {type: Number, default: 0, min: 0},
  oncePerUser: {type: Boolean, default: true},
}, {...indexOptions, timestamps: true, collection: 'reward_definitions'})
  .index({seedKey: 1}, {unique: true, sparse: true}).index({active: 1, 'criteria.threshold': 1}));

export const RewardGrant = model('RewardGrant', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true, ref: 'User'},
  definitionId: {type: Schema.Types.ObjectId, required: true, ref: 'RewardDefinition'},
  period: {type: String, required: true},
  legacyPeriod: String,
  grantedAt: {type: Date, default: Date.now},
  streakDays: {type: Number, required: true},
  streakStart: String, streakEnd: String,
  sourceStart: Date, sourceEnd: Date,
  status: {type: String, enum: ['GRANTED', 'CLAIMED', 'REVOKED'], default: 'GRANTED'},
  name: {type: String, required: true}, description: String, icon: String,
  kind: {type: String, enum: rewardKinds, required: true},
  frameStyle: {type: String, enum: frameStyles}, tier: {type: String, enum: rewardTierKeys},
  message: String, avatarKey: {type: String, enum: avatarKeys},
  equipped: {type: Boolean, default: false},
  voucherCode: {type: String, select: false},
  seenAt: {type: Date, default: null}, claimedAt: Date, revokedAt: Date,
  reason: {type: String, maxlength: 500},
  // Admin who granted manually (never exposed to the learner endpoints).
  grantedBy: {type: Schema.Types.ObjectId, ref: 'User'},
}, {...indexOptions, collection: 'reward_grants'})
  .index({userId: 1, definitionId: 1, period: 1}, {unique: true})
  .index({definitionId: 1, grantedAt: -1}).index({userId: 1, grantedAt: -1}).index({grantedAt: -1}));

export const RewardVoucher = model('RewardVoucher', new Schema({
  definitionId: {type: Schema.Types.ObjectId, required: true},
  codeHash: {type: String, required: true, select: false},
  code: {type: String, required: true, select: false},
  allocatedTo: {type: Schema.Types.ObjectId, default: null},
}, {...indexOptions, collection: 'reward_vouchers'})
  .index({definitionId: 1, codeHash: 1}, {unique: true}).index({definitionId: 1, allocatedTo: 1}));

export const RewardEvaluation = model('RewardEvaluation', new Schema({
  userId: {type: Schema.Types.ObjectId, required: true, unique: true},
  currentStreak: {type: Number, default: 0},
  evaluatedAt: {type: Date, required: true},
  // Reward calendar is pinned once; changing reminders cannot repartition rewarded activity.
  timezone: String,
  scanFrom: Date,
  definitionAfter: Schema.Types.ObjectId,
  carry: {type: new Schema({days: Number, startDate: String, endDate: String, sourceStart: Date, sourceEnd: Date}, {_id: false})},
  workOffset: {type: Number, default: 0},
}, {...indexOptions, collection: 'reward_evaluations'}).index({evaluatedAt: 1}));
