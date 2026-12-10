# Personal data export v2

`GET /api/v1/users/data/export` keeps the existing authentication, guest/account policy,
rate limits, `Cache-Control: no-store`, and `Content-Type: application/json; charset=utf-8`.
The route has no Content-Disposition header; the existing clients choose the JSON filename.
Ownership always comes from the authenticated user, never query/body fields.

The response is one JSON document, `{success:true,data:{...}}`. Existing data keys retain
their v1 types: `profile`, `settings` (object or null), `favorites`, `conversations`,
`searchHistory`, `learningHistory`, `learningProgress`, `signCollections`, `signNotes`,
`personalWords`, `enrollments`, `reviews`, `practiceSessions`, `rewards` (arrays), and
`exportedAt` (ISO timestamp). Existing conversation DTOs, defaults and history ordering
are retained. Profile uses safeUser; reward projection still excludes voucher codes.
There is no credential/session export. Enrollment data includes the existing studyCursor.

Additions inside data:

- `exportVersion: 2` identifies the expanded export and answer-key removals.
- `sentenceProgress`: `_id,unitId,contentVersion,unlockedAt,stage,seen,meaningCorrect,
  orderCorrect,attempts,firstTryCorrect,reviewStep,nextReviewAt,createdAt,updatedAt`.
- `sentenceExercises`: `_id,unitId,contentVersion,type,mode,progressAttempts,expiresAt,
  purgeAt,submission,correct,answeredAt,createdAt,updatedAt` when stored. Both answered
  and unanswered receipts are included while retained; this does not extend their seven-day
  TTL. `submission` is the user's submitted answer; `correct` is their recorded outcome.

Sentence DTOs explicitly allowlist fields and exclude userId, answer-option snapshots,
correctOptionId and allowedOrderings. Review exports remove gradingToken and question
correctOptionId; VIDEO_CHOICE/VIDEO_RECALL question snapshots also omit word, aliases,
definition and usageExample because they reveal hidden answers. Practice question snapshots
omit targetEntryId and VIDEO_TO_MEANING word. Other existing fields, submitted answers,
attempts and completed feedback/results keep their v1 shape. These are exports of personal
records, not exercise-start responses; no new lookup of sentence/dictionary answer keys occurs.

The server streams each collection sequentially using cursor batches of ten, honoring
HTTP backpressure. Hydration of individual documents preserves legacy defaults. No collection
array or full JSON document is materialized, and no export transaction increments dataVersion.
Server memory depends on a cursor's small buffers and the largest individual document, not
the account's total record count. MongoDB operations have a five-second execution budget;
the handler has a 60-second total deadline including time spent waiting for a slow client.
Disconnect/deadline aborts DB iteration and closes the current cursor. Structured failure logs
contain only event, phase, enum code and elapsed time, without user identifiers/data/errors.

Before streaming, failures return JSON503 `EXPORT_UNAVAILABLE` (missing account remains404).
After bytes have been written, errors/deadlines terminate the transport: incomplete JSON must
be rejected, never saved as a successful partial export. Web allows65 seconds and reports
retry guidance; Flutter export alone allows65 seconds (ordinary requests keep30 seconds).
Leaving the export screen, cancelling, logout or changing accounts aborts the native HTTP
request; JSON is parsed completely and the current account is checked before saving/sharing.
Cancelled exports do not show a success message or save a partial file. Transport errors,
503 and incomplete JSON offer retry rather than being treated as successful exports.
Both clients keep their existing JSON parser and file-save format, supporting v1 and v2.
Clients still buffer the downloaded JSON; this task bounds server memory, not client memory.
Flutter also holds the decoded records, a defensive response copy and an indented output
string before file save/share; memory grows with the payload and can substantially exceed
the wire size. A desktop fixture measurement is recorded in the W8 report; it is not an
Android heap limit or a maximum supported account size. Large low-memory device qualification
and a future bounded client/file streaming design remain separate work.

This is a best-effort read, not an atomic snapshot across collections. Concurrent reset,
learning updates or purge may change rows during export. Export does not write or resurrect
progress, cursor, receipt, reward or deletion state. Account reset/purge policy is unchanged.
Local tests use disposable databases only; production activation and privacy review remain
subject to owner sign-off.
