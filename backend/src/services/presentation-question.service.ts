import {createHmac} from 'node:crypto';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {activeCategoryIds, sharedCollection, type CollectionRow} from './sign-collection.service';

export type QuestionSession = {id: string; code: string; secret?: string; position: number; hidden: boolean};
export async function presentationQuestion(row: QuestionSession, source?: CollectionRow) {
  if (!row.secret) return undefined; // Sessions opened before this protocol must be restarted.
  const collection = source ?? await sharedCollection(row.code);
  if (!collection.entryIds.length) return undefined;
  // One bounded query, regardless of the collection size or number of student devices.
  const entries = await DictionaryEntry.find({_id: {$in: collection.entryIds}, status: EntryStatus.PUBLISHED, categoryId: {$in: await activeCategoryIds()}})
    .sort({word: 1, _id: 1}).limit(200).select('word videoUrl').lean();
  const item = entries[row.position - 1];
  if (!item) return undefined;
  const token = (value: string) => createHmac('sha256', row.secret!).update(value).digest('hex');
  const id = token(`question:${item._id}`);
  const label = (word: string) => word.trim().normalize('NFC').toLocaleLowerCase('vi');
  const seen = new Set([label(item.word)]);
  const others = entries.filter(entry => {
    const key = label(entry.word);
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a, b) => token(`${id}:pick:${a._id}`).localeCompare(token(`${id}:pick:${b._id}`))).slice(0, 3);
  const answers = others.length === 3 ? [item, ...others].map(entry => ({id: token(`${id}:choice:${entry._id}`), word: entry.word}))
    .sort((a, b) => a.id.localeCompare(b.id)) : [];
  const file = item.videoUrl?.match(/\/sign-media\/([a-f0-9]{64}\.mp4)$/)?.[1];
  // Public video bytes can be matched to the dictionary even behind an opaque URL.
  return {id, answers, teacherScreen: row.hidden,
    ...(!row.hidden ? {word: item.word, correct: token(`${id}:choice:${item._id}`), video: file ? `/sign-media/${file}` : undefined} : {})};
}
