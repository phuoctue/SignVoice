import { Schema, model, Types } from 'mongoose';

export const SentenceProgress = model('SentenceProgress', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  unitId: { type: Schema.Types.ObjectId, ref: 'SentenceUnit', required: true },
  contentVersion: { type: Number, required: true },
  unlockedAt: { type: Date, required: true },
  stage: { type: String, enum: ['LEARNING', 'REMEMBERED', 'REVIEW'], default: 'LEARNING' },
  seen: { type: Boolean, default: false },
  meaningCorrect: { type: Boolean, default: false },
  orderCorrect: { type: Boolean, default: false },
  attempts: { type: Number, default: 0 },
  firstTryCorrect: { type: Number, default: 0 },
  reviewStep: { type: Number, default: 0 },
  nextReviewAt: { type: Date, default: null },
}, { timestamps: true, collection: 'sentence_progress' })
  .index({ userId: 1, unitId: 1, contentVersion: 1 }, { unique: true }));

// Bounded receipts expire after seven days; retries after expiry must start a new exercise.
interface SentenceExerciseRecord {
  assignmentId?: Types.ObjectId; assignmentTiming?: {lastAt: Date; seconds: number; ended: boolean};
  userId: Types.ObjectId; unitId: Types.ObjectId; contentVersion: number; type: string; mode: string; progressAttempts: number;
  options: { id: string; text: string }[]; correctOptionId: string; allowedOrderings: string[][];
  expiresAt: Date; purgeAt: Date; submission: string; correct?: boolean; answeredAt?: Date;
  cameraResult?: Record<string, unknown>;
}
export const SentenceExercise = model('SentenceExercise', new Schema<SentenceExerciseRecord>({
  assignmentId: {type: Schema.Types.ObjectId},
  assignmentTiming: {type: new Schema({lastAt: {type: Date, required: true}, seconds: {type: Number, default: 0}, ended: {type: Boolean, default: false}}, {_id: false})},
  userId: { type: Schema.Types.ObjectId, required: true },
  unitId: { type: Schema.Types.ObjectId, required: true },
  contentVersion: { type: Number, required: true },
  type: { type: String, enum: ['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS', 'CAMERA'], required: true },
  mode: { type: String, enum: ['LEARN', 'REVIEW'], default: 'LEARN' },
  progressAttempts: { type: Number, default: 0 },
  options: [{ _id: false, id: String, text: String }],
  correctOptionId: { type: String, select: false },
  allowedOrderings: { type: [[String]], select: false },
  expiresAt: { type: Date, required: true },
  purgeAt: { type: Date, required: true },
  submission: { type: String, default: '' },
  correct: Boolean,
  answeredAt: Date,
  cameraResult: Schema.Types.Mixed,
}, { collection: 'sentence_exercises', timestamps: true }).index({ purgeAt: 1 }, { expireAfterSeconds: 0 })
  .index({ userId: 1, unitId: 1 })
  .index({userId: 1, unitId: 1, contentVersion: 1, type: 1, answeredAt: 1, expiresAt: 1}));
