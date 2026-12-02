import {Schema, model} from 'mongoose';

const schema = new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  entryId: {type: Schema.Types.ObjectId, required: true},
  templateHash: {type: String, default: null, maxlength: 64},
  templateId: {type: String, maxlength: 64},
  templateVersion: {type: String, required: true, maxlength: 64},
  day: {type: String, required: true},
  verdict: {type: String, enum: ['PASS', 'FAIL', 'BYPASS'], required: true},
  score: {type: Number, min: 0, max: 1, required: true},
  quality: {type: Number, min: 0, max: 1, required: true},
  reasons: {type: [String], default: []},
  client: {type: String, enum: ['web', 'app'], required: true},
  appVersion: {type: String, required: true, maxlength: 64},
  resolvedAt: {type: Date, default: null},
}, {timestamps: true, strict: 'throw'});
schema.index({userId: 1, entryId: 1, templateHash: 1, templateVersion: 1, day: 1}, {unique: true});
schema.index({userId: 1, day: 1});
schema.index({resolvedAt: 1, entryId: 1, createdAt: -1});
export const ScoringReport = model('ScoringReport', schema);
