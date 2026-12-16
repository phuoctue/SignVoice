import {ClientSession, Types} from 'mongoose';
import {AssignmentProgress, type AssignmentDocument} from '../models/Class.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {SentenceUnit} from '../models/SentenceUnit.model';
import {SentenceProgress} from '../models/SentenceProgress.model';
import {WordProgress} from '../models/Learning.model';
import {cameraStatus} from './camera-practice.service';
import {isCameraExempt} from './camera-exemption';
import {signTemplateForVideo, withSignTemplates} from './sign-template.service';
import {authClock} from './auth-clock';
import {sentencePublicationFilter, availableSentenceConstituents} from './sentence-publication.service';

export const assignmentStatuses = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'LATE', 'DONE_LATE'] as const;
export type AssignmentStatus = typeof assignmentStatuses[number];

/** One content/progress read per model for an entire authorised assignment list. */
export async function loadAssignmentProgress(assignments: AssignmentDocument[], users: Types.ObjectId[], session: ClientSession | null = null) {
  const items = assignments.flatMap(row => row.items);
  const words = await DictionaryEntry.find({_id: {$in: items.filter(i => i.kind === 'WORD').map(i => i.refId)}, status: EntryStatus.PUBLISHED})
    .select('_id word categoryId videoUrl').session(session).lean();
  const units = await availableSentenceConstituents(await SentenceUnit.find({_id: {$in: items.filter(i => i.kind === 'SENTENCE').map(i => i.refId)}, ...sentencePublicationFilter})
    .select('_id title topicId contentVersion constituentEntryIds').session(session).lean(), session);
  const topics = new Set((await Category.find({_id: {$in: [...words.map(w => w.categoryId), ...units.map(u => u.topicId)]}, status: CategoryStatus.ACTIVE})
    .select('_id').session(session).lean()).map(t => String(t._id)));
  const content = new Map<string, {_id: Types.ObjectId; kind: string; title: string; word: string; categoryId: Types.ObjectId; videoUrl?: unknown; contentVersion?: number}>([
    ...words.filter(w => topics.has(String(w.categoryId))).map(w => [String(w._id), {...w, kind: 'WORD', title: w.word, contentVersion: undefined as number | undefined}] as const),
    ...units.filter(u => topics.has(String(u.topicId))).map(u => [String(u._id), {...u, kind: 'SENTENCE', word: u.title, categoryId: u.topicId, videoUrl: undefined}] as const),
  ]);
  const progress = await WordProgress.find({userId: {$in: users}, entryId: {$in: words.map(w => w._id)}})
    .select('userId entryId stage camera').session(session).lean();
  const sentences = await SentenceProgress.find({userId: {$in: users}, unitId: {$in: units.map(u => u._id)}})
    .select('userId unitId contentVersion stage attempts').session(session).lean();
  const timing = await AssignmentProgress.find({assignmentId: {$in: assignments.map(a => a._id)}, userId: {$in: users}}).session(session).lean();
  const wp = new Map(progress.map(p => [`${p.userId}:${p.entryId}`, p]));
  const sp = new Map(sentences.map(p => [`${p.userId}:${p.unitId}:${p.contentVersion}`, p]));
  const ap = new Map(timing.map(p => [`${p.assignmentId}:${p.userId}`, p]));
  return withSignTemplates(words.map(w => w.videoUrl), () => new Map(assignments.map(assignment => {
    const entries = assignment.items.flatMap(item => {
      const entry = content.get(String(item.refId));
      return entry && (item.kind === 'WORD' || entry.kind === 'SENTENCE' && item.contentVersion === entry.contentVersion) ? [entry] : [];
    });
    const rows = users.map(userId => {
      const time = ap.get(`${assignment._id}:${userId}`);
      const states = new Map(entries.map(entry => {
        const stored = entry.kind === 'WORD' ? wp.get(`${userId}:${entry._id}`) : sp.get(`${userId}:${entry._id}:${entry.contentVersion}`);
        const camera = entry.kind === 'WORD' ? wp.get(`${userId}:${entry._id}`) : undefined;
        const satisfied = entry.kind === 'SENTENCE' || !assignment.requirements?.cameraRequired || time?.cameraNotApplicable || isCameraExempt(entry) ||
          !signTemplateForVideo(entry.videoUrl) || ['PASSED', 'NOT_APPLICABLE'].includes(cameraStatus(camera, entry));
        return [String(entry._id), stored?.stage === 'REMEMBERED' && satisfied ? 'DONE' : stored?.stage === 'REVIEW' ? 'NEEDS_REVIEW' : 'TODO'] as const;
      }));
      const done = [...states.values()].filter(s => s === 'DONE').length, total = entries.length;
      const late = Boolean(time?.completedAt && +time.completedAt > +assignment.dueAt) || done !== total && +assignment.dueAt < +authClock.now();
      const hasProgress = entries.some(e => e.kind === 'WORD' ? wp.has(`${userId}:${e._id}`) : (sp.get(`${userId}:${e._id}:${e.contentVersion}`)?.attempts ?? 0) > 0);
      const status: AssignmentStatus = done === total ? (late ? 'DONE_LATE' : 'DONE') : +assignment.dueAt < +authClock.now() ? 'LATE' : hasProgress || time?.startedAt ? 'IN_PROGRESS' : 'NOT_STARTED';
      return {done, total, percent: total ? Math.floor(100 * done / total) : 100, needsReview: [...states.values()].filter(s => s === 'NEEDS_REVIEW').length,
        status, startedAt: time?.startedAt ?? null, completedAt: time?.completedAt ?? null, activeSeconds: Math.floor(time?.activeSeconds ?? 0),
        accuracy: time?.answered ? Math.round(time.correct / time.answered * 10000) / 100 : null, late,
        cameraNotApplicable: Boolean(time?.cameraNotApplicable), states};
    });
    return [String(assignment._id), {entries, progress, sentences, rows}] as const;
  })));
}

export async function progressRows(assignment: AssignmentDocument, users: Types.ObjectId[], session: ClientSession | null = null) {
  return (await loadAssignmentProgress([assignment], users, session)).get(String(assignment._id))!;
}
