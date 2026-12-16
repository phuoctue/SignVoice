import { Schema, model, Types } from 'mongoose';

export interface SentenceUnitRecord {
  seedKey?: string; topicId: Types.ObjectId; order: number; title: string; vietnameseMeaning: string;
  videoUrl: string; mediaId: string; signGloss: string; constituentEntryIds: Types.ObjectId[];
  type: string; reviewStatus: string; source: string; license: string; attribution: string; status: string;
  contentVersion: number; orderable: boolean; orderReviewStatus: string; allowedOrderings: string[][];
}

export const SentenceUnit = model('SentenceUnit', new Schema<SentenceUnitRecord>({
  seedKey: { type: String, unique: true, sparse: true },
  topicId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  order: { type: Number, required: true, min: 0 },
  title: { type: String, required: true, maxlength: 200 },
  vietnameseMeaning: { type: String, required: true, maxlength: 2000 },
  videoUrl: { type: String, default: '' },
  mediaId: { type: String, default: '' },
  signGloss: { type: String, default: '', maxlength: 2000 },
  constituentEntryIds: [{ type: Schema.Types.ObjectId, ref: 'DictionaryEntry' }],
  type: { type: String, enum: ['PHRASE', 'SENTENCE', 'DIALOGUE'], required: true },
  reviewStatus: { type: String, enum: ['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW'], required: true },
  source: { type: String, default: '' },
  license: { type: String, default: '' },
  attribution: { type: String, default: '' },
  status: { type: String, enum: ['PUBLISHED', 'DRAFT_NO_MEDIA', 'ARCHIVED'], required: true },
  contentVersion: { type: Number, default: 1, min: 1 },
  orderable: { type: Boolean, default: false },
  orderReviewStatus: { type: String, enum: ['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW'], default: 'NEEDS_EXPERT_REVIEW' },
  allowedOrderings: { type: [[String]], default: [], select: false },
}, { timestamps: true, collection: 'sentence_units' }).index({ topicId: 1, status: 1, order: 1 }));
