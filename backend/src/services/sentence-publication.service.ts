import {ClientSession, Types} from 'mongoose';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';

// Owner-approved publication policy; expert review is disclosed separately in the learner DTO.
export const sentencePublicationFilter = {
  status: 'PUBLISHED',
  reviewStatus: {$in: ['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW']},
  license: {$in: ['MIT', 'THIRD_PARTY_UNCLEARED', 'OWNER_RECORDED']},
  videoUrl: {$type: 'string' as const, $regex: /\S/},
};

export async function availableSentenceConstituents<T extends {constituentEntryIds: Types.ObjectId[]}>(units: T[], session: ClientSession | null = null) {
  if (!units.length) return units;
  const published = new Set((await DictionaryEntry.find({_id: {$in: units.flatMap(u => u.constituentEntryIds)}, status: EntryStatus.PUBLISHED})
    .select('_id').session(session).lean()).map(e => String(e._id)));
  return units.filter(u => u.constituentEntryIds.length > 0 && u.constituentEntryIds.every(id => published.has(String(id))));
}
