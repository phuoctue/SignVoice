import { Schema, model, Types } from 'mongoose';
import type { PracticeDirection } from '../services/practice-generator';
import type { AnswerMaskKind } from '../services/answer-mask';
import type { PracticeUpdate } from '../services/learning-practice.service';
import {assignmentTimingSchema} from './Class.model';
import type {AssignmentTiming} from '../services/assignment-context.service';

export interface PracticeMedia { videoUrl: string; posterUrl: string; answerMaskKind: AnswerMaskKind | null; answerMasked: boolean }
export interface SessionOption extends PracticeMedia { optionId: string; entryId: Types.ObjectId; label: string }
export interface SessionAttempt { optionId: string; correct: boolean; remaining: number }
export interface SessionQuestion extends PracticeMedia {
  questionId: string; direction: PracticeDirection | 'CAMERA'; required?: boolean; targetEntryId: Types.ObjectId; word: string;
  topicId?: Types.ObjectId; topicName?: string;
  options: SessionOption[]; attempts: SessionAttempt[];
}
export interface PracticeCompletion { summary: { score: number; total: number }; updated: PracticeUpdate[] }
export interface StoredPracticeSession {
  assignmentId?: Types.ObjectId; assignmentTiming?: AssignmentTiming;
  userId: Types.ObjectId; topicId?: Types.ObjectId; source?: 'MISTAKES'; page: number; topicName: string;
  questions: SessionQuestion[]; firstAttemptCorrectByEntry: Map<string, boolean>;
  createdAt: Date; status: 'OPEN' | 'COMPLETED' | 'EXPIRED'; expiresAt: Date; completion?: PracticeCompletion | null; __v: number;
}
const media = {
  videoUrl: { type: String, default: '' }, posterUrl: { type: String, default: '' },
  answerMaskKind: { type: String, enum: ['QIPEDC_TOP_RIGHT', 'VIESIGN_BOTTOM_RIGHT', null], default: null },
  answerMasked: { type: Boolean, default: true },
};
const option = new Schema<SessionOption>({ ...media, optionId: { type: String, required: true },
  entryId: { type: Schema.Types.ObjectId, required: true }, label: { type: String, required: true } }, { _id: false });
const attempt = new Schema<SessionAttempt>({ optionId: { type: String, required: true },
  correct: { type: Boolean, required: true }, remaining: { type: Number, required: true } }, { _id: false });
const question = new Schema<SessionQuestion>({ ...media, questionId: { type: String, required: true },
  direction: { type: String, enum: ['WORD_TO_VIDEO', 'VIDEO_TO_MEANING', 'CAMERA'], required: true },
  required: { type: Boolean, default: false },
  topicId: {type: Schema.Types.ObjectId}, topicName: {type: String},
  targetEntryId: { type: Schema.Types.ObjectId, required: true }, word: { type: String, required: true },
  options: { type: [option], required: true, validate: function(this: SessionQuestion, options: SessionOption[]) { return options.length === (this.direction === 'CAMERA' ? 0 : 4); } },
  attempts: { type: [attempt], default: [], validate: function(this: SessionQuestion, attempts: SessionAttempt[]) { return this.direction === 'CAMERA' || attempts.length <= 5; } },
}, { _id: false });
const completion = new Schema<PracticeCompletion>({
  summary: { score: { type: Number, required: true }, total: { type: Number, required: true } },
  updated: { type: [new Schema<PracticeUpdate>({ entryId: { type: String, required: true },
    stage: { type: String, enum: ['LEARNING', 'REMEMBERED', 'REVIEW'], required: true },
    nextReviewAt: { type: Date, default: null }, promoted: { type: Boolean, required: true } }, { _id: false })], required: true },
}, { _id: false });
export const PracticeSession = model<StoredPracticeSession>('PracticeSession', new Schema<StoredPracticeSession>({
  assignmentId: Schema.Types.ObjectId, assignmentTiming: assignmentTimingSchema,
  userId: { type: Schema.Types.ObjectId, required: true }, topicId: { type: Schema.Types.ObjectId, required: function(this: StoredPracticeSession) {return this.source !== 'MISTAKES';} },
  source: {type: String, enum: ['MISTAKES']},
  page: { type: Number, required: true, min: 1 }, topicName: { type: String, required: true },
  questions: { type: [question], required: true }, firstAttemptCorrectByEntry: { type: Map, of: Boolean, default: {} },
  status: { type: String, enum: ['OPEN', 'COMPLETED', 'EXPIRED'], required: true, default: 'OPEN' },
  expiresAt: { type: Date, required: true }, completion: { type: completion, default: null },
}, { timestamps: true, collection: 'learning_practice_sessions' })
  .index({ userId: 1, topicId: 1, page: 1, assignmentId: 1 }, { name: 'open_practice_context_scope', unique: true, partialFilterExpression: { status: 'OPEN' } })
  .index({ userId: 1, topicId: 1, createdAt: -1 })
  // Keep terminal sessions briefly for retry/resume; expiry is enforced in the service, independently of TTL.
  .index({ expiresAt: 1 }, { expireAfterSeconds: 7 * 86400 }));
