import { Schema, model } from 'mongoose';

export const CAMERA_BYPASS_REASONS = ['NO_TEMPLATE', 'NO_CAMERA', 'PERMISSION_DENIED'] as const;
// Storage compatibility only; request validation accepts CAMERA_BYPASS_REASONS.
export const STORED_CAMERA_BYPASS_REASONS = [...CAMERA_BYPASS_REASONS, 'ACCESSIBILITY', 'DEVICE_UNSUPPORTED'] as const;
export const CAMERA_REASONS = ['NO_HANDS', 'NO_POSE', 'OUT_OF_FRAME', 'LOW_LIGHT', 'UNSTABLE_TRACKING',
  'TOO_SHORT', 'TOO_LONG', 'INSUFFICIENT_MOTION', 'WRONG_SIGN', 'SCORE_TOO_LOW', 'QUALITY_TOO_LOW',
  'INVALID_POLICY', 'INVALID_INPUT', 'INVALID_TEMPLATE', 'INVALID_DISTANCE', 'TEMPLATE_UNUSABLE',
  'DOMINANT_HAND_NOT_ALLOWED', 'REFERENCE_FRAME_MISMATCH', 'LOW_FPS', 'POSE_COVERAGE', 'HAND_GAP',
  'TEMPLATE_MISSING_HANDS', 'HAND_COVERAGE', 'FACE_COVERAGE', 'FROZEN_INPUT', 'TEMPLATE_MOTION',
  'REVERSED_PHASE', 'MISSING_PHASE'] as const;
const cameraSchema = new Schema({
  passedAt: Date,
  bestScore: { type: Number, min: 0, max: 1 },
  attempts: { type: Number, min: 0 },
  lastQuality: { type: Number, min: 0, max: 1 },
  bypass: { type: new Schema({ at: Date, reason: { type: String, enum: STORED_CAMERA_BYPASS_REASONS } }, { _id: false }) },
  templateVersion: { type: String, maxlength: 64 },
}, { _id: false });

export const TopicEnrollment = model('TopicEnrollment', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  topicId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  studyCursor: {type: new Schema({
    entryId: {type: Schema.Types.ObjectId, ref: 'DictionaryEntry', required: true},
    version: {type: Number, required: true, min: 1},
    contentVersion: {type: String, required: true},
    updatedAt: {type: Date, required: true},
  }, {_id: false})},
}, { timestamps: true, collection: 'learning_enrollments' }).index({ userId: 1, topicId: 1 }, { unique: true }).index({ topicId: 1 }));

export const WordProgress = model('WordProgress', new Schema({
  assignmentMasteryWithoutCameraAt: Date,
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  entryId: { type: Schema.Types.ObjectId, ref: 'DictionaryEntry', required: true },
  topicId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  stage: { type: String, enum: ['LEARNING', 'REMEMBERED', 'REVIEW'], default: 'LEARNING', required: true },
  nextReviewAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  reviewStep: { type: Number, default: 0, min: 0, max: 4 },
  camera: { type: cameraSchema, default: () => ({}) },
}, { timestamps: true, collection: 'learning_word_progress' })
  .index({ userId: 1, entryId: 1 }, { unique: true }).index({ userId: 1, topicId: 1 })
  .index({userId: 1, stage: 1, nextReviewAt: 1}, {name: 'learning_review_due'})
  .index({stage: 1, userId: 1}, {name: 'admin_learning_stage_user'})
  .index({topicId: 1, stage: 1, userId: 1}, {name: 'admin_learning_topic_stage_user'})
  .index({userId: 1}, {name: 'admin_learning_camera_attempted', partialFilterExpression: {'camera.attempts': {$gt: 0}}}));

export const PersonalWord = model('PersonalWord', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  collectionId: {type: Schema.Types.ObjectId, ref: 'SignCollection'},
  word: { type: String, required: true, trim: true, maxlength: 100 },
  definition: { type: String, required: true, trim: true, maxlength: 2000 },
  usageExample: { type: String, default: '', maxlength: 1000 },
  notes: { type: String, default: '', maxlength: 2000 },
  imageUrl: { type: String, default: '', maxlength: 1500000 },
  videoUrl: { type: String, default: '', maxlength: 2000 },
}, { timestamps: true, collection: 'learning_personal_words' }).index({ userId: 1, updatedAt: -1, _id: 1 }).index({userId:1,collectionId:1,word:1,_id:1}));
