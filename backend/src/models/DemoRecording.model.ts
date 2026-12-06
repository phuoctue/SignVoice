import {Schema, model} from 'mongoose';

/** Metadata only: the video itself lives in the owner's Google Drive (see docs/quay-demo). */
const schema = new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  word: {type: String, required: true, maxlength: 64},
  driveFileId: {type: String, required: true, maxlength: 128},
  mimeType: {type: String, enum: ['video/webm', 'video/mp4'], required: true},
  sizeBytes: {type: Number, required: true},
  durationMs: {type: Number, required: true},
  deletedAt: {type: Date, default: null},
}, {timestamps: true, strict: 'throw'});
schema.index({userId: 1, deletedAt: 1, word: 1});
schema.index({userId: 1, createdAt: -1});
export const DemoRecording = model('DemoRecording', schema);
