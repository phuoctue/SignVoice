# Dictionary editorial review API — REV1

> **Superseding update, 2026-12-10 / dbea8731:** the owner-run bulk script described below now exists. The original REV1 statement that no automatic bulk approval was performed remains a historical result; it does not mean tooling is absent. Current cross-feature contracts: [N13 snapshot](CONTRACT_SNAPSHOT_20261210.md).

UI handoff for Neon, 2026-12-09. Both existing endpoints are extended; there is
no second queue endpoint. Auth uses the current bearer token and management
access (`admin:access` or `staff:access`). Public dictionary DTOs do not expose
reviewer identities, notes, provenance or rights metadata.

## Read the queue

`GET /api/v1/admin/dictionary/content-review` requires `dictionary:read`.

| Query | Contract |
| --- | --- |
| `reviewStatus` | `UNREVIEWED`, `CHANGES_REQUESTED`, `APPROVED` |
| `rights` | `UNKNOWN`, `OWNER_APPROVED`, `CLEARED`, `RESTRICTED` |
| `source` | Original provenance: `VSL400`, `VIESIGN_10K`, `DICTNEW`, `LEGACY_NOTES`, `AI_DRAFT`, `HUMAN`, `UNKNOWN` |
| `contentSource` | Compatible legacy filter: `AI_DRAFT`, `HUMAN`, `UNKNOWN` (null/missing) |
| `needsReview` | Compatible `true`/`false`; false includes missing legacy review metadata |
| `category`, `search` | Category ObjectId; literal case-insensitive word substring, max 100 chars |
| `sort` | `priority` (default), or `updatedAt` descending |
| `pageSize` | 1–50, preferred; overrides legacy `limit` (1–50, default 20) |
| `cursor` | Opaque `nextCursor` from preceding response; keep filters and sort identical |
| `page` | Legacy offset paging, default 1; cursor cannot accompany page >1 |

All filters combine with AND. Response: `{success:true,data:{items,nextCursor,
pagination:{page,limit,total,pages},counts:{byContentSource,byNeedsReview}}}`.
Counts/total cover **all filtered entries**, not just the current page.
`nextCursor` is null at the end. Cursor pages retain `page:1`; do not use that
value as an infinite-scroll page counter. Cursor is keyset based, with `_id`
ascending as deterministic tie-breaker; it is not a historical DB snapshot.
Refresh the first page after saving or changing filters because report/review
changes can move an entry between priority groups. Invalid/changed-filter
cursors return 400. No list request writes metadata to the DB. Query budget is
5 seconds; a timeout is an error, never an empty queue.

`priority` / `priorityReason`, in order:

1. `0` / `REPORTED`: active `OPEN` or `IN_REVIEW` ContentReport.
2. `1` / `HARD_WORD`: at least one real, nondeleted learner's PRACTICE or
   QUIZ_REVIEWED event with score 0, or CAMERA event with outcome FAIL.
3. `2` / `UNREVIEWED`: editorial status is UNREVIEWED.
4. `3` / `UNKNOWN_SOURCE`: originalSource is UNKNOWN.
5. `4` / `OTHER`.

Items include the existing management entry and populated
`categoryId:{_id,name,slug}` (or null), plus:

```json
{
  "provenance": {
    "originalSource": "VSL400",
    "sourceRef": "legacy tag: VSL400",
    "importedAt": "2026-12-08T00:00:00.000Z"
  },
  "editorialReview": {
    "status": "UNREVIEWED",
    "version": 0,
    "checklist": {"meaning": false, "example": false, "videoMatch": false, "rights": false}
  },
  "mediaRights": {"state": "UNKNOWN", "evidenceRef": "docs/licenses/VSL400.md"},
  "priority": 2,
  "priorityReason": "UNREVIEWED"
}
```

`reviewerId`, `reviewedAt`, `note` appear after review writes. Provenance may
also contain `generatedAt` and `modelVersion` when explicitly stored; this
feature never invents them. Legacy importedAt means the existing record's
createdAt (insertion time), **not** a verified upstream acquisition date; it
is omitted when createdAt is unavailable. Explicit VSL400/VieSign/dictnew tags
or `Nguồn:` attribution identify the source; other `Nguồn:` text becomes
LEGACY_NOTES/sourceRef; otherwise contentSource or UNKNOWN is used. Existing
stored provenance always wins. VSL400 and VieSign rights default UNKNOWN,
with evidenceRef to their notice under `docs/licenses`, not a rights clearance.

## Save a review

`PATCH /api/v1/admin/dictionary/:id/content` requires `dictionary:write`.
Published entries additionally require `content:publish`. Without publish,
staff can edit only their own DRAFT; the existing admin editing guard remains.

```json
{
  "expectedVersion": 0,
  "definition": "Nghĩa đã được kiểm tra.",
  "usageExample": "Ví dụ đã được kiểm tra.",
  "status": "APPROVED",
  "checklist": {"meaning": true, "example": true, "videoMatch": true, "rights": true},
  "mediaRights": {"state": "OWNER_APPROVED", "evidenceRef": "Owner decision identifier"},
  "note": "Đã đối chiếu video và nghĩa."
}
```

All fields optional, but at least one change field or `markReviewed:true`
required. **UI must always send expectedVersion from the displayed entry.**
It remains optional only to preserve existing web/Android clients. Missing
versions increment the token and record `unversionedWrite:true` in AuditLog;
they cannot provide stale-write protection. Expected versions are integers
0–9007199254740990. Every successful review save increments the version once.

`status` is editorial status, never publication status. Save draft uses
UNREVIEWED; request changes uses CHANGES_REQUESTED; approve uses APPROVED.
`markReviewed:true` is the compatibility alias for APPROVED and requires the
same checklist/rights checks. It cannot contradict explicit `status`.
`checklist` must contain exactly all four booleans when provided.

APPROVED requires all four checks, a video without `referenceMissing`, and
rights OWNER_APPROVED or CLEARED with a nonempty evidenceRef. UNKNOWN and
RESTRICTED cannot be approved. OWNER_APPROVED explicitly records an owner
waiver; CLEARED denotes documentary clearance. The API records the reviewer's
decision; it cannot verify the legal evidence or linguistic quality itself.
Changing rights of an approved entry to UNKNOWN/RESTRICTED must also change
status to UNREVIEWED/CHANGES_REQUESTED. Text editing an APPROVED entry resets
status to UNREVIEWED and clears checks unless the same request explicitly
reapproves with a complete checklist and resolved rights. Audit records why.

Text and note are trimmed plain text, rejecting HTML/encoded HTML, URLs and
control characters: definition 5–300 chars, usageExample 0–200, note 0–1000.
evidenceRef is an opaque nonempty reference of at most 2000 chars; the server
does not fetch it. Unknown keys (including client reviewerId/reviewedAt,
provenance, contentSource, publication status/media fields) return 400.

Response: `{success:true,data:<updated full entry>}`; categoryId is an
**unpopulated ObjectId string**. Server sets reviewerId/reviewedAt and
lastModifiedBy. Entry and ENTRY_UPDATE AuditLog commit atomically. Legacy
contentSource becomes HUMAN and contentReview.needsReview=false for backward
compatibility; use provenance.originalSource for immutable origin labels and
editorialReview for specialist-review labels. Neither compatibility field
proves human approval. Original provenance is captured before the first edit.

| Status | Meaning / UI action |
| --- | --- |
| 400 | Malformed fields, unsafe text, unknown keys or invalid cursor; display validation error |
| 401 | Sign in required |
| 403 | Existing permission/ownership/publication guard; hide unavailable action |
| 404 | Entry removed; refresh queue |
| 409 `CONTENT_REVIEW_CONFLICT` | Another writer changed version; retain local draft, reload row and require explicit reapplication |
| 422 `CONTENT_REVIEW_INVALID` | Approval checklist/video/rights incomplete or contradictory decisions; show the missing checks |
| 500 | Transaction/audit failure; no partial entry update |

## Other write paths and publication policy

All active HTTP dictionary text/media writes route through
`content-management.service.writeContent` or `reviewContent`:
admin dictionary create/update, staff content update/approve/reject, and
dictionary create/update/publish/archive. General edits to word, meaning,
example, instruction, learning goal, social use, media, notes, tags or category
bump editorial version and invalidate APPROVED to UNREVIEWED with an empty
checklist, preserving provenance and recording CONTENT_CHANGED in audit.
Status-only publishing and archiving do not imply editorial approval.

Legacy exported helpers in dictionary.service and unused staff.updateContent
are not mounted writers; owner scripts `import-sign-library.ts`,
`seed-local-dictionary.ts`, `reclassify-sign-library.ts`, and raw dictionary
restore/seed tools write directly and require owner operational review before
running over reviewed records. View/favorite/count/related-reference cleanup
updates do not change editorial content. Script-wide enforcement is deferred
with publishing policy; do not use imports as approval mechanisms.
`import-vsl400-words.ts` is insert-only (`$setOnInsert`), so existing words and
their metadata are preserved. The backfill itself adds missing metadata only.

Per coordinator decision, publication behavior is unchanged. Quality gating
for new content awaits owner-defined effective date and grandfather/exemption
policy; legacy published entries remain published. No automatic bulk approval,
mass unpublish, migration execution, or pilot expert acceptance is performed.

## Owner-run optional backfill

From backend, `npm run db:backfill-editorial:test -- --env-file <test-file>`
or `npm run db:backfill-editorial:prod -- --env-file <prod-file>` defaults to
read-only dry-run. Unlike the offline index plan, this dry-run connects and
counts records missing metadata; it performs no writes/DDL. Apply requires
`--apply --confirm signvoice_test` or `--apply --confirm signvoice` respectively.
`--dry-run` and `--apply` conflict. Guards pin the production host/database,
require an explicit distinct TEST_ATLAS_CLUSTER_HOST for test, reject local,
cross-target, unsafe options and malformed arguments before connecting; env
files are parsed explicitly without falling back to process credentials.
Native Mongo queries avoid application startup, model hooks and implicit DDL.

Apply fills missing/null provenance, editorialReview (UNREVIEWED/version 0)
and mediaRights (UNKNOWN). It preserves all existing metadata, publication,
legacy contentSource/needsReview, text, timestamps and reviewer decisions.
Compare-and-set checks missing fields and updatedAt; concurrent changes win
and count as conflicts (exit 1), safe to rerun. A second unchanged apply writes
nothing. Partial metadata objects are retained for owner inspection, not
silently repaired. No production or test Atlas invocation was made by REV1.

New `LearningEvent` index `editorial_hard_word_events` is declared on the model;
LearningEvent is already imported by create-prod-indexes.ts. Owner provisions
it using the existing guarded index tool; no index DDL was run here.

## Owner-run bulk approval (supersedes REV1 tooling status)

[approve-all-editorial.ts](../../backend/scripts/approve-all-editorial.ts) is an operational script, not a bulk HTTP endpoint. Package commands `db:approve-all-editorial:test` and `db:approve-all-editorial:prod` reuse explicit env/target/confirmation guards from the backfill and require `--reviewer-id` referencing an existing ACTIVE ADMIN in that database. Default is a database-reading dry-run; apply requires `--apply --confirm` with the pinned target database. Do not run either mode without owner operational authorization.

The script scans existing entries in batches of50, considers PUBLISHED/DRAFT, skips ARCHIVED, active OPEN/IN_REVIEW content reports and already APPROVED entries. Apply uses a snapshot transaction and summary audit; it sets APPROVED, increments version, records reviewer/time and all four checklist flags. Missing provenance is filled from existing metadata; UNKNOWN rights becomes OWNER_APPROVED with `owner-decision-2026-12-09`, preserving known rights states. Entry publication status is unchanged. Concurrent reports require an owner-controlled quiescent maintenance window; this script is not a replacement for a specialist checking each sign or evidence of cleared media rights. No dry-run/apply against a real database was performed for N13, and existing approvals are not inferred from the script's presence.
