# Cross-device study cursor

The additive `TopicEnrollment.studyCursor` stores `entryId`, a server-incremented `version`, the entry's `updatedAt` as `contentVersion`, and server `updatedAt`. No migration is required. Existing enrollment ownership/indexes are reused; no new index or production DDL is required. Queries do not hint a new index, so an absent optional index remains a slower collection scan, not a startup failure. The production index script already imports `Learning.model`.

The API contract is in `backend/docs/openapi.yaml`: authenticated `GET /api/v1/learning/topics/:id/cursor` and `PATCH` with `{entryId, expectedVersion}`. Read/update require an existing owner enrollment, active topic and current guest trial rules. Saving validates published topic membership and existing camera/page unlocks. It creates no progress, events, enrollment, or reward evaluation. Read responses are private/no-store. The optional GET `entryId` only locates a legacy local identity; it never persists it.

Positions are resolved against current `word,_id` order, returning one-based `ordinal`, `page` and `pageSize`. Missing/locked entries fall back to the first accessible learning word, then the first accessible word; an empty topic has `entryId:null`. A different stale writer receives 409 `CURSOR_CONFLICT` with the latest position in `data`. An exact retry at the same entry and expected/current previous version is idempotent. UI choices explicitly adopt the latest position or continue locally with its version; failed saves retain local state and require retry/reconnect. Pending saves are scoped to the account session and cancelled/discarded on session changes.

Account-local pending markers survive reload, so an unsent offline position prompts a choice when it differs from the server. Successful saves clear the marker; logout discards pending writes while retaining the ordinary local position. Android invalidates its short-lived topic cache after resolving a cursor so content reorder cannot reopen a stale page. Home uses the server ordinal only after a cursor has been saved; version-zero accounts keep the legacy local fallback.

Legacy page-only positions retain the ten-word offset converter. New local positions include `pageSize`; current API pagination remains twenty words. Identity lookup asks the server for the target page and loads it once instead of walking all topic pages. The cursor never marks preceding words seen or changes mastery/SRS/camera receipts.

Account export includes the embedded cursor through its existing enrollment export. Learning reset, leave-topic, guest purge and account purge remove the enrollment, and therefore the cursor. There is no separate collection to orphan.

Verification: `backend/tests/learning-cursor.test.ts`, `apps/website/app/study-cursor.test.ts`, and `test/study_cursor_test.dart`. These are isolated API/unit/widget checks; physical web-to-Android device acceptance remains a separate owner QA step.
