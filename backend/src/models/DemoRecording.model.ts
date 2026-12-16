import {Schema, model} from 'mongoose';

/** Metadata only: the video itself lives in the owner's Google Drive (see docs/quay-demo). */
const schema = new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  takeId: {type: String},
  word: {type: String, required: true, maxlength: 64},
  driveFileId: {type: String, default: '', maxlength: 128},
  mimeType: {type: String, enum: ['video/webm', 'video/mp4'], required: true},
  sizeBytes: {type: Number, required: true},
  durationMs: {type: Number, required: true},
  deletedAt: {type: Date, default: null},
}, {timestamps: true, strict: 'throw'});
schema.index({userId: 1, deletedAt: 1, word: 1});
schema.index({userId: 1, createdAt: -1});
schema.index({userId: 1, takeId: 1}, {unique: true, partialFilterExpression: {takeId: {$exists: true}}});
export const DemoRecording = model('DemoRecording', schema);

let takeIndexReady: Promise<string> | undefined;
/** Production disables autoIndex; no reservation may proceed without this constraint. */
export function ensureDemoTakeIndex() {
  return takeIndexReady ??= DemoRecording.collection.createIndex({userId: 1, takeId: 1},
    {unique: true, partialFilterExpression: {takeId: {$exists: true}}}).catch(error => {
    takeIndexReady = undefined;
    throw error;
  });
}
