import {sentenceReviewCount} from './sentence-learning.service';
import {publicMeaningEn, MeaningEn} from './dictionary-meaning';
import { isCameraExempt } from './camera-exemption';
import { PipelineStage, Types } from 'mongoose';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { TopicEnrollment, WordProgress } from '../models/Learning.model';
import { AppError } from '../common/errors/AppError';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {addInlineThumbnails} from './sign-media-preview.service';
import { cameraPolicy, cameraStatus, lessonUnlocks } from './camera-practice.service';
import {withSignTemplates, signTemplateForVideo} from './sign-template.service';
import {access} from 'node:fs/promises';
import {AsyncLocalStorage} from 'node:async_hooks';
import {learningAnomaly} from './learning-attempt-guards';

export const PAGE_SIZE = 10;
export const TOPIC_PAGE_SIZE = 20;
export function objectId(value: string) {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw new AppError('Mã không hợp lệ.', 400, 'INVALID_ID');
  return new Types.ObjectId(value);
}
export function regexLiteral(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
export function pagination(page: number, total: number, pageSize = PAGE_SIZE) {
  return { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) };
}
const projectedEntry = { word: 1, aliases: 1, definition: 1, meaningEn: 1, categoryId: 1, thumbnailUrl: 1, imageUrls: 1, videoUrl: 1, usageExample: 1, instructionText: 1, learningGoal: 1, socialUse: 1, notes: 1, contentSource: 1 };
const mediaRoot = path.resolve(__dirname, '../../../.runtime/sign-library-media');
const preparedFiles = new AsyncLocalStorage<Map<string, boolean>>();
let lastMediaWarningAt = 0;
export async function withLearningAssets<T>(entries: {videoUrl?: unknown; thumbnailUrl?: unknown; imageUrls?: unknown}[], operation: () => T | Promise<T>): Promise<T> {
  const names = new Set<string>();
  for (const entry of entries) {
    for (const value of [entry.videoUrl, entry.thumbnailUrl, ...(Array.isArray(entry.imageUrls) ? entry.imageUrls : [])]) {
      if (typeof value !== 'string') continue;
      try {
        const filename = new URL(value, 'http://localhost').pathname.split('/sign-media/')[1] || '';
        if (/^[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)$/.test(filename)) {
          names.add(filename);
          if (filename.endsWith('.mp4')) for (let frame = 1; frame <= 5; frame++) names.add(filename.replace('.mp4', `-${frame}.jpg`));
        }
      } catch { /* Invalid media is handled by the existing DTO policy. */ }
    }
  }
  const files = [...names], available = new Map<string, boolean>();
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(files.length, 8)}, async () => {
    while (cursor < files.length) {
      const name = files[cursor++];
      try {await access(path.join(mediaRoot, name)); available.set(name, true);}
      catch {
        available.set(name, false);
        if (name.endsWith('.mp4') && Date.now() - lastMediaWarningAt > 15000) {
          lastMediaWarningAt = Date.now();
          console.warn('Managed learning media unavailable; learning response degraded.');
        }
      }
    }
  }));
  return withSignTemplates(entries.map(entry => entry.videoUrl), () => preparedFiles.run(available, operation));
}
// Deployment media is immutable for the lifetime of a backend process.
let availableImages: Set<string> | undefined;
function imageFiles() {
  if (!availableImages) {
    try { availableImages = new Set(readdirSync(mediaRoot).filter(name => name.endsWith('.jpg'))); }
    catch { availableImages = new Set(); }
  }
  return availableImages;
}
function availableMedia(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  let filename: string;
  try { filename = new URL(value, 'http://localhost').pathname.split('/sign-media/')[1] || ''; }
  catch { return ''; }
  if (!filename) return value;
  return /^[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)$/.test(filename) &&
    (preparedFiles.getStore()?.get(filename) ?? (filename.endsWith('.jpg') ? imageFiles().has(filename) : existsSync(path.join(mediaRoot, filename)))) ? value : '';
}
export function availableTopicImage(word: Record<string, unknown>): string {
  const candidates = [word.thumbnailUrl, ...(Array.isArray(word.imageUrls) ? word.imageUrls : [])];
  const video = managedCoverPath(word.videoUrl, 'mp4');
  if (video) {
    for (let frame = 1; frame <= 5; frame++) candidates.push(video.replace('.mp4', `-${frame}.jpg`));
  }
  return candidates.map(value => managedCoverPath(value, 'jpg')).filter(Boolean)
    .map(availableMedia).find(Boolean) || '';
}

// Imports may store an origin; serve only the exact managed path from our local media.
function managedCoverPath(value: unknown, extension: 'jpg' | 'mp4'): string {
  if (typeof value !== 'string') return '';
  const candidate = value.startsWith('/') ? value : /^https?:\/\/[^/?#@\\\s]+(\/.*)$/i.exec(value)?.[1];
  const pattern = extension === 'jpg' ? /^\/sign-media\/[a-f0-9]{64}(?:-[1-5])?\.jpg$/ : /^\/sign-media\/[a-f0-9]{64}\.mp4$/;
  return candidate && pattern.test(candidate) && (value.startsWith('/') || URL.canParse(value)) ? candidate : '';
}

const topicCoverCache = new Map<string, {image:string; expires:number}>();
/** Only static public covers are cached; publication/progress checks stay live. */
export async function topicImages(topicIds: Types.ObjectId[]) {
  const now = Date.now();
  const missing = topicIds.filter(id => (topicCoverCache.get(String(id))?.expires || 0) <= now);
  if (missing.length) {
    // Batch projected covers together so cache refreshes avoid sequential Mongo round trips.
    const entries = await DictionaryEntry.find({categoryId: {$in: missing}, status: EntryStatus.PUBLISHED})
      .select('categoryId thumbnailUrl imageUrls videoUrl').sort({_id:1}).batchSize(4_000).lean();
    const images = new Map<string,string>();
    for (const entry of entries) {
      const key = String(entry.categoryId);
      if (images.has(key)) continue;
      const image = availableTopicImage(entry as unknown as Record<string, unknown>);
      if (image) images.set(key, image);
    }
    for (const id of missing) topicCoverCache.set(String(id), {image:images.get(String(id)) || '', expires:now + 15000});
  }
  const images = new Map(topicIds.map(id => [String(id), topicCoverCache.get(String(id))?.image || '']));
  while (topicCoverCache.size > 1024) topicCoverCache.delete(topicCoverCache.keys().next().value!);
  return images;
}

function topicImageLookup(topic: string): PipelineStage.FacetPipelineStage {
  return {$lookup:{from:DictionaryEntry.collection.name,let:{topic},pipeline:[
    {$match:{status:'PUBLISHED',$expr:{$eq:['$categoryId','$$topic']}}},
    {$sort:{_id:1}},{$project:{thumbnailUrl:1,imageUrls:1,videoUrl:1}},
  ],as:'_topicImages'}};
}
function imageFromEntries(entries: Record<string, unknown>[]) {
  for (const entry of entries) {
    const image = availableTopicImage(entry);
    if (image) return image;
  }
  return '';
}
function withTopicImage(topic: Record<string, unknown>) {
  const {_topicImages, ...rest} = topic;
  return {...rest,imageUrl:imageFromEntries(_topicImages as Record<string, unknown>[])};
}

export function withAvailableMedia(word: Record<string, unknown>) {
  const videoUrl = availableMedia(word.videoUrl);
  const thumbnailUrl = availableTopicImage(word);
  const imageUrls = Array.isArray(word.imageUrls) ? word.imageUrls.map(availableMedia).filter(Boolean) : [];
  return { ...word, meaningEn: publicMeaningEn(word.meaningEn as MeaningEn | undefined), videoUrl, thumbnailUrl, imageUrls, signTemplate: signTemplateForVideo(word.videoUrl), cameraExempt: isCameraExempt(word),
    mediaUnavailable: !videoUrl && !thumbnailUrl && !imageUrls.length };
}

export async function topicOrFail(id: Types.ObjectId) {
  const topic = await Category.findOne({ _id: id, status: CategoryStatus.ACTIVE }).lean();
  if (!topic) throw new AppError('Chủ đề không còn khả dụng.', 404, 'TOPIC_NOT_FOUND');
  return topic;
}

export function progressStages(userId: Types.ObjectId): PipelineStage.FacetPipelineStage[] {
  return [
    { $lookup: { from: WordProgress.collection.name, let: { entry: '$_id' }, pipeline: [
      { $match: { userId, $expr: { $eq: ['$entryId', '$$entry'] } } },
      { $project: { stage: 1, nextReviewAt: 1, reviewedAt: 1, camera: 1, assignmentMasteryWithoutCameraAt: 1 } },
    ], as: 'progress' } },
    { $set: { progress: { $first: '$progress' } } },
    { $set: { stage: { $cond: [
      { $and: [{ $eq: ['$progress.stage', 'REMEMBERED'] }, { $ne: [{ $ifNull: ['$progress.nextReviewAt', null] }, null] }, { $lte: ['$progress.nextReviewAt', new Date()] }] },
      'REVIEW', { $ifNull: ['$progress.stage', 'LEARNING'] },
    ] } } },
    { $set: { cameraStatus: { $cond: [{ $ne: [{ $ifNull: ['$progress.camera.passedAt', null] }, null] }, 'PASSED',
      { $cond: [{ $ne: [{ $ifNull: ['$progress.camera.bypass.at', null] }, null] },
        { $switch: {branches: [
          {case: {$in: ['$progress.camera.bypass.reason', ['NO_CAMERA', 'PERMISSION_DENIED']]}, then: 'NOT_APPLICABLE'},
          {case: {$eq: ['$progress.camera.bypass.reason', 'NO_TEMPLATE']}, then: 'BYPASSED'},
        ], default: 'NONE'} }, 'NONE'] }] } } },
  ];
}

/** First page (1-based, topic order) that still holds a LEARNING word; null when none is left. */
export function resumePageFromStages(stages: readonly string[]): number | null {
  const index = stages.indexOf('LEARNING');
  return index < 0 ? null : Math.floor(index / TOPIC_PAGE_SIZE) + 1;
}

export async function topicWords(userId: Types.ObjectId, topicId: Types.ObjectId, page: number, stage?: string, options: { inlineThumbs?: boolean; assignmentId?: string } = {}): Promise<{
  topic: Record<string, unknown>; enrolled: boolean; resumePage: number | null;
  summary: { unseen: number; learning: number; remembered: number; review: number; total: number };
  items: Record<string, unknown>[]; pagination: ReturnType<typeof pagination>;
}> {
  const context = options.assignmentId ? await (await import('./assignment-context.service')).assignmentContext(userId, options.assignmentId, null, topicId) : null;
  const [topic, enrollment, result, learners] = await Promise.all([
    topicOrFail(topicId), TopicEnrollment.findOne({ userId, topicId }).lean(),
    DictionaryEntry.aggregate([
      { $match: { categoryId: topicId, status: 'PUBLISHED', ...(context ? {_id: {$in: context.entryIds}} : {}) } },
      { $project: projectedEntry }, ...progressStages(userId),
      { $set: { displayStage: { $cond: [{ $eq: [{ $ifNull: ['$progress', null] }, null] }, 'UNSEEN', '$stage'] } } },
      { $facet: {
        summary: [{ $group: { _id: '$displayStage', count: { $sum: 1 } } }],
        order: [{ $sort: { word: 1, _id: 1 } }, { $project: { stage: 1, cameraStatus: 1, videoUrl: 1, thumbnailUrl: 1, imageUrls: 1 } }],
        count: [...(stage ? [{ $match: stage === 'UNSEEN' ? { displayStage: stage } : { stage } }] : []), { $count: 'total' }],
        items: [...(stage ? [{ $match: stage === 'UNSEEN' ? { displayStage: stage } : { stage } }] : []), { $sort: { word: 1, _id: 1 } }, { $skip: (page - 1) * TOPIC_PAGE_SIZE }, { $limit: TOPIC_PAGE_SIZE }],
      } },
    ]), TopicEnrollment.countDocuments({ topicId }),
  ]);
  const data = result[0];
  return withLearningAssets([...data.order, ...data.items], async () => {
    const summary = { unseen: 0, learning: 0, remembered: 0, review: 0, total: 0 };
    for (const row of data.summary) {
      summary.total += row.count;
      if (row._id === 'REMEMBERED') summary.remembered += row.count;
      else if (row._id === 'REVIEW') summary.review += row.count;
      else {
        summary.learning += row.count;
        if (row._id === 'UNSEEN') summary.unseen += row.count;
      }
    }
    const order = data.order as Array<{ _id: Types.ObjectId; stage: string; videoUrl?: unknown; cameraStatus: ReturnType<typeof cameraStatus> }>;
    const studyPages = new Map(order.map(({ _id }, index) => [String(_id), Math.floor(index / TOPIC_PAGE_SIZE) + 1]));
    const enabled = !context && cameraPolicy().enabled;
    const gates = context ? order.map(() => true) : lessonUnlocks(order, enabled);
    const unlocked = new Map(order.map(({ _id }, index) => [String(_id), gates[index]]));
    const items = data.items.map((word: Record<string, unknown>) => ({
      ...withAvailableMedia(word), cameraStatus: cameraStatus(word.progress as Parameters<typeof cameraStatus>[0], word), studyPage: studyPages.get(String(word._id)), unlocked: unlocked.get(String(word._id)) || Boolean((word.progress as {assignmentMasteryWithoutCameraAt?: Date})?.assignmentMasteryWithoutCameraAt && ['REMEMBERED', 'REVIEW'].includes(String(word.stage))),
    }));
    return { topic: { ...topic, learnerCount: learners, imageUrl: imageFromEntries([...data.order].sort((a: {_id:Types.ObjectId}, b: {_id:Types.ObjectId}) => String(a._id).localeCompare(String(b._id)))) }, enrolled: !!enrollment, summary,
      resumePage: resumePageFromStages(order.map(({ stage }) => stage)),
      items: options.inlineThumbs === false ? items : await addInlineThumbnails(items),
      pagination: pagination(page, data.count[0]?.total || 0, TOPIC_PAGE_SIZE) };
  });
}

export {topicProgressSummary} from './learning-progress-summary.service';

export async function exploreTopics(userId: Types.ObjectId, page: number, search = '') {
  const result = await Category.aggregate([
    { $match: { status: 'ACTIVE', ...(search ? { name: { $regex: regexLiteral(search), $options: 'i' } } : {}) } },
    { $lookup: { from: DictionaryEntry.collection.name, let: { topic: '$_id' }, pipeline: [
      { $match: { status: 'PUBLISHED', $expr: { $eq: ['$categoryId', '$$topic'] } } },
      { $count: 'count' },
    ], as: 'words' } },
    { $set: { wordCount: { $ifNull: [{ $first: '$words.count' }, 0] } } },
    { $match: { wordCount: { $gt: 0 } } },
    { $sort: { sortOrder: 1, _id: 1 } },
    { $facet: {
      items: [
        { $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE },
        { $lookup: { from: TopicEnrollment.collection.name, let: { topic: '$_id' }, pipeline: [
          { $match: { $expr: { $eq: ['$topicId', '$$topic'] } } },
          { $group: { _id: null, count: { $sum: 1 }, enrolled: { $max: { $cond: [{ $eq: ['$userId', userId] }, 1, 0] } } } },
        ], as: 'learners' } },
        { $set: { learnerCount: { $ifNull: [{ $first: '$learners.count' }, 0] }, enrolled: { $eq: [{ $first: '$learners.enrolled' }, 1] } } },
        { $project: { words: 0, learners: 0 } }, topicImageLookup('$_id'),
      ],
      count: [{ $count: 'total' }],
    } },
  ]);
  return { items: await addInlineThumbnails(result[0].items.map(withTopicImage), 'imageUrl'), pagination: pagination(page, result[0].count[0]?.total || 0) };
}

/** Shared owner-scoped counts before pagination, also used by personal analysis. */
export function enrolledTopicStages(userId: Types.ObjectId): PipelineStage[] {
  return [
    { $match: { userId } },
    { $lookup: { from: Category.collection.name, localField: 'topicId', foreignField: '_id', as: 'topic' } },
    { $unwind: '$topic' }, { $match: { 'topic.status': 'ACTIVE' } },
    { $lookup: { from: DictionaryEntry.collection.name, let: { topic: '$topicId' }, pipeline: [
      { $match: { status: 'PUBLISHED', $expr: { $eq: ['$categoryId', '$$topic'] } } },
      { $project: { _id: 1 } }, ...progressStages(userId),
      { $group: { _id: null, total: { $sum: 1 },
        learning: { $sum: { $cond: [{ $eq: ['$stage', 'LEARNING'] }, 1, 0] } },
        remembered: { $sum: { $cond: [{ $eq: ['$stage', 'REMEMBERED'] }, 1, 0] } },
        review: { $sum: { $cond: [{ $eq: ['$stage', 'REVIEW'] }, 1, 0] } },
      } },
    ], as: 'counts' } },
    { $set: { summary: { $first: '$counts' } } },
    { $match: { 'summary.total': { $gt: 0 } } },
  ];
}

export async function enrolledTopics(userId: Types.ObjectId, page: number, stage?: string) {
  const result = await TopicEnrollment.aggregate([
    ...enrolledTopicStages(userId),
    { $sort: { updatedAt: -1, _id: 1 } },
    { $facet: {
      totals: [{ $group: { _id: null, total: { $sum: '$summary.total' }, learning: { $sum: '$summary.learning' }, remembered: { $sum: '$summary.remembered' }, review: { $sum: '$summary.review' } } }],
      count: [...(stage ? [{ $match: { [`summary.${stage}`]: { $gt: 0 } } }] : []), { $count: 'total' }],
      items: [...(stage ? [{ $match: { [`summary.${stage}`]: { $gt: 0 } } }] : []), { $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE }, { $project: { counts: 0 } }, topicImageLookup('$topicId')],
    } },
  ]);
  const items = result[0].items.map((row: {topic:Record<string,unknown>;_topicImages:Record<string,unknown>[]}) => {
    const {_topicImages, ...rest} = row;
    return {...rest, topic:{...row.topic, imageUrl:imageFromEntries(_topicImages)}};
  });
  let sentenceReview: number | null = null;
  let degraded = false;
  try { sentenceReview = await sentenceReviewCount(userId); }
  catch (error) {
    degraded = true;
    learningAnomaly(userId, 'LEARNING_PROGRESS', 'SENTENCE_REVIEW_UNAVAILABLE',
      error instanceof AppError ? error.code : 'AGGREGATE_FAILED');
  }
  return { items, summary: {...(result[0].totals[0] || { total: 0, learning: 0, remembered: 0, review: 0 }), sentenceReview},
    ...(degraded ? {degraded: true} : {}), pagination: pagination(page, result[0].count[0]?.total || 0) };
}
