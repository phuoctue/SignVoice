import type {PipelineStage, Types} from 'mongoose';

export const REVIEW_STATUSES = ['UNREVIEWED', 'CHANGES_REQUESTED', 'APPROVED'] as const;
export const RIGHTS_STATES = ['UNKNOWN', 'OWNER_APPROVED', 'CLEARED', 'RESTRICTED'] as const;
export const ORIGINAL_SOURCES = ['VSL400', 'VIESIGN_10K', 'DICTNEW', 'LEGACY_NOTES', 'AI_DRAFT', 'HUMAN', 'UNKNOWN'] as const;
export type Checklist = {meaning: boolean; example: boolean; videoMatch: boolean; rights: boolean};
export type Provenance = {originalSource: string; sourceRef?: string; importedAt?: Date; generatedAt?: Date; modelVersion?: string};
export type EditorialReview = {status: typeof REVIEW_STATUSES[number]; version: number; reviewerId?: Types.ObjectId;
  reviewedAt?: Date; checklist: Checklist; note?: string};
export type MediaRights = {state: typeof RIGHTS_STATES[number]; evidenceRef?: string};
export const emptyChecklist = (): Checklist => ({meaning: false, example: false, videoMatch: false, rights: false});
export const unreviewed = (): EditorialReview => ({status: 'UNREVIEWED', version: 0, checklist: emptyChecklist()});
const sources = [
  {name: 'VSL400', pattern: /vsl[-_ ]?400/i, evidence: 'docs/licenses/VSL400.md'},
  {name: 'VIESIGN_10K', pattern: /viesign(?:[-_ ]?10k)?/i, evidence: 'docs/licenses/VieSign-10K.md'},
  {name: 'DICTNEW', pattern: /dictnew/i, evidence: ''},
];
export type LegacyEditorialEntry = {tags?: string[]; notes?: string; contentSource?: string | null; createdAt?: Date;
  provenance?: Provenance | null; editorialReview?: EditorialReview | null; mediaRights?: MediaRights | null};

/** Only existing source markers are evidence; never infer generation dates or a model version. */
export function editorialMetadata(entry: LegacyEditorialEntry) {
  const sourceLine = /(?:^|\n)Nguồn:\s*([^\r\n]+)/i.exec(entry.notes ?? '')?.[1]?.trim();
  const marker = [...(entry.tags ?? []), sourceLine ?? ''].join(' ');
  const source = sources.find(item => item.name === entry.provenance?.originalSource) ?? sources.find(item => item.pattern.test(marker));
  return {
    provenance: entry.provenance ?? {originalSource: source?.name ?? (sourceLine ? 'LEGACY_NOTES' : entry.contentSource ?? 'UNKNOWN'),
      ...(sourceLine ? {sourceRef: sourceLine} : source ? {sourceRef: `legacy tag: ${source.name}`} : {}),
      ...(entry.createdAt ? {importedAt: entry.createdAt} : {})},
    editorialReview: entry.editorialReview ?? unreviewed(),
    mediaRights: entry.mediaRights ?? {state: 'UNKNOWN' as const, ...(source?.evidence ? {evidenceRef: source.evidence} : {})},
  };
}

/** Same explicit markers as editorialMetadata, for filtering before pagination. */
export function editorialMetadataStages(): PipelineStage[] {
  const rightsSource = {$cond: [{$in: [{$ifNull: ['$provenance.originalSource', '']}, sources.map(row => row.name)]},
    '$provenance.originalSource', '$_legacySource']};
  return [
    {$set: {_sourceLine: {$regexFind: {input: {$ifNull: ['$notes', '']}, regex: /(?:^|\n)Nguồn:\s*([^\r\n]+)/i}}}},
    {$set: {_sourceRef: {$trim: {input: {$ifNull: [{$arrayElemAt: ['$_sourceLine.captures', 0]}, '']}}}}},
    {$set: {_legacySource: {$switch: {branches: sources.map(source => ({case: {$or: [
      {$regexMatch: {input: '$_sourceRef', regex: source.pattern}},
      {$anyElementTrue: {$map: {input: {$ifNull: ['$tags', []]}, as: 'tag', in: {$regexMatch: {input: '$$tag', regex: source.pattern}}}}},
    ]}, then: source.name})), default: {$cond: [{$ne: ['$_sourceRef', '']}, 'LEGACY_NOTES', {$ifNull: ['$contentSource', 'UNKNOWN']}]}}}}},
    {$set: {
      provenance: {$ifNull: ['$provenance', {originalSource: '$_legacySource', importedAt: '$createdAt',
        sourceRef: {$cond: [{$ne: ['$_sourceRef', '']}, '$_sourceRef', {$cond: [{$in: ['$_legacySource', sources.map(row => row.name)]},
          {$concat: ['legacy tag: ', '$_legacySource']}, '$$REMOVE']}]}}]},
      editorialReview: {$ifNull: ['$editorialReview', unreviewed()]},
      mediaRights: {$ifNull: ['$mediaRights', {state: 'UNKNOWN', evidenceRef: {$switch: {
        branches: sources.filter(row => row.evidence).map(row => ({case: {$eq: [rightsSource, row.name]}, then: row.evidence})), default: '$$REMOVE'}}}]},
    }},
    {$unset: ['_sourceLine', '_sourceRef', '_legacySource']},
  ];
}
