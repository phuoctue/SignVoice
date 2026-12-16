import { Schema, model } from 'mongoose';
import { CAMERA_REASONS, STORED_CAMERA_BYPASS_REASONS } from './Learning.model';

const cameraSchema = new Schema({
  attemptId: { type: String, required: true, minlength: 8, maxlength: 64 },
  fingerprint: { type: String, required: true, maxlength: 64 },
  matchScore: { type: Number, required: true, min: 0, max: 1 },
  quality: { type: Number, required: true, min: 0, max: 1 },
  reasons: [{ type: String, enum: CAMERA_REASONS }],
  templateVersion: { type: String, required: true, maxlength: 64 },
  scorerVersion: { type: String, required: true, maxlength: 64 },
  durationMs: { type: Number, required: true, min: 0, max: 120000 },
  outcome: { type: String, required: true, enum: ['PASS', 'FAIL', 'BYPASS'] },
  bypassReason: { type: String, enum: STORED_CAMERA_BYPASS_REASONS },
  passed: { type: Boolean, required: true },
  bypass: { type: Boolean, required: true },
  bestScore: { type: Number, default: null, min: 0, max: 1 },
  unlocked: { type: Boolean, required: true },
  consumedAt: Date,
}, { _id: false });

export const LearningEvent = model('LearningEvent', new Schema({
  assignmentId: Schema.Types.ObjectId,
  cameraRequirement: {type: String, enum: ['NOT_REQUIRED', 'NOT_APPLICABLE', 'REQUIRED']},
  userId: { type: Schema.Types.ObjectId, required: true },
  topicId: { type: Schema.Types.ObjectId, required: true },
  entryId: { type: Schema.Types.ObjectId, default: null },
  unitId: { type: Schema.Types.ObjectId },
  contentVersion: { type: Number },
  quizId: { type: Schema.Types.ObjectId, default: null },
  kind: { type: String, enum: ['TOPIC_STARTED', 'SELF_RATED', 'QUIZ_REVIEWED', 'PRACTICE', 'CAMERA', 'SENTENCE_REVIEWED'], required: true },
  camera: { type: cameraSchema },
  practiceId: { type: String, maxlength: 64 },
  word: { type: String, default: '', maxlength: 200 },
  topicName: { type: String, required: true, maxlength: 200 },
  stage: { type: String, enum: ['LEARNING', 'REMEMBERED', 'REVIEW', null], default: null },
  score: { type: Number, default: null, min: 0, max: 10 },
  applied: { type: Boolean, default: true },
  firstLearning: { type: Boolean, default: false },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'learning_events' })
  .index({ userId: 1, createdAt: -1, _id: -1 })
  .index({createdAt: -1}, {name: 'admin_learning_events_recent'})
  .index({kind: 1, 'camera.outcome': 1, 'camera.bypassReason': 1, userId: 1},
    {name: 'admin_learning_camera_bypass', partialFilterExpression: {kind: 'CAMERA', 'camera.outcome': 'BYPASS'}})
  .index({entryId: 1, kind: 1, score: 1, 'camera.outcome': 1}, {name: 'editorial_hard_word_events'})
  .index({topicId: 1, kind: 1, entryId: 1, createdAt: -1}, {name: 'admin_learning_topic_attempts'})
  .index({ userId: 1, entryId: 1, createdAt: -1 })
  .index({ userId: 1, entryId: 1, topicId: 1, kind: 1, createdAt: -1, _id: -1 })
  .index({ userId: 1, 'camera.attemptId': 1 }, { unique: true, partialFilterExpression: { kind: 'CAMERA' } })
  .index({ userId: 1, quizId: 1, entryId: 1 }, { unique: true, partialFilterExpression: { kind: 'QUIZ_REVIEWED' } })
  .index({ userId: 1, practiceId: 1, entryId: 1 }, { unique: true, partialFilterExpression: { practiceId: { $type: 'string' } } }));
