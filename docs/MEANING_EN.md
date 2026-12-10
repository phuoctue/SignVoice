# English dictionary meanings

`word` remains the Vietnamese key and `definition` remains Vietnamese. `meaningEn` is optional; no migration or index is required. Its `text` is trimmed plain text (1–300 characters), `source` is `AI_DRAFT | EDITOR | IMPORT`, and `status` is `DRAFT | APPROVED`. Management writes stamp `updatedAt` and `updatedBy` on the server. Client-supplied timestamps or actor IDs are rejected.

Public dictionary and learning DTOs include the metadata without `updatedBy`. Both draft and approved records are available as data. The later English UI must display only approved English copy and the shared `vslDisclaimer` from `@signvoice/api-client/dictionary-meaning`. No English learner UI is introduced here.

The content review and dictionary editors support English text, source and status. A save changing only English meaning preserves Vietnamese editorial status, checklist, reviewer and legacy content review; the version increases to fence stale editors. Vietnamese edits keep the existing invalidation policy. The checklist asks reviewers to check English copy and its source/status when present. Approval of one language does not approve the other.

Website CSV/XLSX import accepts optional `meaningEn`, `meaningEnSource`, `meaningEnStatus` headers (Vietnamese template labels are also accepted). Defaults are `IMPORT` and `DRAFT`. Error CSV exports preserve these columns. The owner dictionary words export includes optional English metadata and `entryId`, omitting actor IDs. User data export is unchanged.

## Owner-run import

The admin content-review queue accepts optional `meaningEnStatus=DRAFT|APPROVED` and
`meaningEnSource=AI_DRAFT|EDITOR|IMPORT`. Filters combine with AND, exclude entries
without matching English metadata, apply before pagination/counts and bind the cursor.
Invalid enums or a cursor from different filters return 400; existing read permissions
remain required. These are independent of Vietnamese editorial status/content source.
In the review page choose the All tab, English status Draft and English source AI;
edit the English text/source/status fields and Save draft to save English approval
without approving Vietnamese content. English approval requires an expert decision.

Run from `backend/`, with a private environment file and JSON input. These commands are examples for an owner; they have not been run against either real database.

```powershell
npm run db:import-meaning-en:test -- --env-file <private-test-env-file> --input <meanings.json>
npm run db:import-meaning-en:test -- --env-file <private-test-env-file> --input <meanings.json> --apply --confirm signvoice_test
npm run db:import-meaning-en:prod -- --env-file <private-production-env-file> --input <meanings.json>
npm run db:import-meaning-en:prod -- --env-file <private-production-env-file> --input <meanings.json> --apply --confirm signvoice
```

Input:

```json
[{"word":"Xin chào","category":"chao-hoi","meaningEn":"Hello","notes":"Owner review batch"}]
```

Each row requires `word` and a plain English `meaningEn` string. Optional `entryId` takes precedence over word/category matching. Otherwise matching uses Unicode NFC, Vietnamese lowercase and collapsed whitespace, preserving accents. Optional category can be its ID, slug or normalized name. Missing matches, multiple matches and duplicate input targets are reported without writing those rows. `notes` is accepted as input context and does not replace entry notes.

The existing pinned production/test guard validates the host, database, TLS and allowed connection options before connection. Both file flags are required. Dry-run is the default; writes require the exact database confirmation. Counts include `matched` (including protected editor rows), `unmatched`, `ambiguous`, `skipped-existing-editor`, `modified`, and `conflicts`; logs never include connection strings or input content. Unmatched, ambiguous or conflicted runs exit nonzero for owner inspection; other matched rows can have been applied.

Imports write `source=AI_DRAFT`, `status=DRAFT`; an explicit `--status APPROVED` is reserved for an owner-approved batch. Existing `EDITOR` records are always protected. Snapshot comparisons prevent concurrent edits from being overwritten and increment an existing editorial version without resetting Vietnamese approval. Use an owner maintenance window and inspect the dry-run first. The script does not establish translation quality or replace VSL expert review.

## X12 addendum — learner display at 21860c11 (2026-12-11)

The earlier statement “No English learner UI is introduced here” describes the original meaning-storage task only. English dictionary/study/review UI now exists; `cca8f81a` also carries English metadata through quiz/review results and mistakes. The [shared decoder](../packages/api-client/src/dictionary-meaning.ts) accepts learning meanings only with `status=APPROVED` and omits reviewer identity. `source=AI_DRAFT|EDITOR|IMPORT` records provenance, independently of `status=DRAFT|APPROVED`; an AI draft source may be explicitly approved, and an editor source alone is not approval. Public metadata can include drafts, so learner consumers must keep the approved-only display gate. Vietnamese `word` remains the answer/key; an English gloss must not replace it for matching or scoring. Missing/unapproved English text is not silently machine translated.

Use the shared `vslDisclaimer.en` with English learner meaning UI: the signs are Vietnamese Sign Language and can differ from ASL, BSL and other countries' sign languages. Gloss approval is text approval, not proof of sign/video quality, rights clearance or expert approval of the Vietnamese entry. See [I18N contract](active/I18N.md) for route locale, settings sync and untranslated content limits. No owner import or real data review was performed in this documentation task.
