import {Types} from 'mongoose';
import {AppError} from '../common/errors/AppError';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../models/Learning.model';
import {cameraPolicy, cameraStatus, lessonUnlocks} from './camera-practice.service';
import {TOPIC_PAGE_SIZE, topicOrFail} from './learning.service';
import {withSignTemplates} from './sign-template.service';
import {userTransaction} from './user-data.service';
import {assignmentContext, recordAssignmentLesson} from './assignment-context.service';

type Cursor = {entryId: Types.ObjectId; version: number; contentVersion: string; updatedAt: Date};
async function context(userId: Types.ObjectId, topicId: Types.ObjectId, assignmentId?: string) {
  const assignment = assignmentId ? await assignmentContext(userId, assignmentId, null, topicId) : null;
  await topicOrFail(topicId);
  const enrollment = await TopicEnrollment.findOne({userId, topicId}).lean();
  if (!enrollment) throw new AppError('Bạn chưa tham gia chủ đề này.', 404, 'ENROLLMENT_NOT_FOUND');
  const entries = await DictionaryEntry.find({categoryId: topicId, status: EntryStatus.PUBLISHED, ...(assignment ? {_id: {$in: assignment.entryIds}} : {})})
    .select('word videoUrl updatedAt').sort({word: 1, _id: 1}).lean();
  const progress = await WordProgress.find({userId, entryId: {$in: entries.map(entry => entry._id)}})
    .select('entryId stage camera assignmentMasteryWithoutCameraAt').lean();
  const byId = new Map(progress.map(row => [String(row.entryId), row]));
  const order = entries.map(entry => ({...entry, stage: byId.get(String(entry._id))?.stage ?? 'LEARNING',
    cameraStatus: cameraStatus(byId.get(String(entry._id)), entry)}));
  const gates = assignment ? order.map(() => true) : await withSignTemplates(order.map(e => e.videoUrl), () => lessonUnlocks(order, cameraPolicy().enabled));
  const unlocked = gates.map((value, index) => value || Boolean(byId.get(String(order[index]._id))?.assignmentMasteryWithoutCameraAt && ['REMEMBERED', 'REVIEW'].includes(order[index].stage)));
  return {enrollment, order, unlocked};
}
type Context = Awaited<ReturnType<typeof context>>;
function resolved(data: Context, cursor: Cursor | null | undefined, requestedId?: string) {
  const identity = requestedId ?? (cursor ? String(cursor.entryId) : undefined);
  let index = data.order.findIndex(e => String(e._id) === identity);
  let fallbackReason: string | undefined;
  if (index < 0 || !data.unlocked[index]) {
    fallbackReason = index >= 0 ? 'ENTRY_LOCKED' : identity ? 'ENTRY_UNAVAILABLE' : 'NO_CURSOR';
    index = data.order.findIndex((e, i) => data.unlocked[i] && e.stage === 'LEARNING');
    if (index < 0) index = data.unlocked.findIndex(Boolean);
  }
  const entry = data.order[index];
  return {entryId: entry ? String(entry._id) : null, word: entry?.word ?? null,
    version: cursor?.version ?? 0, contentVersion: entry?.updatedAt.toISOString() ?? null,
    updatedAt: cursor?.updatedAt.toISOString() ?? null,
    page: index < 0 ? 1 : Math.floor(index / TOPIC_PAGE_SIZE) + 1, ordinal: index + 1, pageSize: TOPIC_PAGE_SIZE,
    ...(fallbackReason ? {fallbackReason} : {})};
}
export async function readStudyCursor(userId: Types.ObjectId, topicId: Types.ObjectId, entryId?: string, assignmentId?: string) {
  if (assignmentId && entryId) await assignmentContext(userId, assignmentId, null, topicId, [entryId]);
  const data = await context(userId, topicId, assignmentId);
  return resolved(data, data.enrollment.studyCursor, entryId);
}
export async function updateStudyCursor(userId: Types.ObjectId, topicId: Types.ObjectId, entryId: Types.ObjectId, expectedVersion: number, assignmentId?: string) {
  const data = await context(userId, topicId, assignmentId);
  const index = data.order.findIndex(e => e._id.equals(entryId));
  if (index < 0) throw new AppError('Từ không còn khả dụng trong chủ đề này.', 404, 'CURSOR_ENTRY_NOT_FOUND');
  if (!data.unlocked[index]) throw new AppError('Hãy hoàn tất các bài trước để mở bài này.', 409, 'CURSOR_ENTRY_LOCKED');
  // A cursor is navigation only. Never create enrollment, progress, events or grants here.
  return userTransaction(userId, async session => {
    if (assignmentId) await assignmentContext(userId, assignmentId, session, topicId, [entryId]);
    const current = await TopicEnrollment.findOne({userId, topicId}).session(session).lean();
    if (!current) throw new AppError('Bạn chưa tham gia chủ đề này.', 404, 'ENROLLMENT_NOT_FOUND');
    const previous = current.studyCursor;
    const version = previous?.version ?? 0;
    const duplicate = previous && String(previous.entryId) === String(entryId) &&
      (version === expectedVersion || version === expectedVersion + 1);
    if (duplicate) return {conflict: false, cursor: resolved(data, previous)};
    if (version !== expectedVersion) return {conflict: true, cursor: resolved(data, previous)};
    const cursor = {entryId, version: version + 1, contentVersion: data.order[index].updatedAt.toISOString(), updatedAt: new Date()};
    const result = await TopicEnrollment.updateOne({_id: current._id, userId,
      ...(version ? {'studyCursor.version': version} : {'studyCursor.version': {$exists: false}})},
    {$set: {studyCursor: cursor}}, {session, runValidators: true});
    if (!result.modifiedCount) {
      const latest = await TopicEnrollment.findOne({userId, topicId}).session(session).lean();
      return {conflict: true, cursor: resolved(data, latest?.studyCursor)};
    }
    if (assignmentId) await recordAssignmentLesson(userId, new Types.ObjectId(assignmentId), session);
    return {conflict: false, cursor: resolved(data, cursor)};
  });
}
