# Permanent account deletion (DEL2)

Owner decision: 2026-12-09, seven-day grace. The follow-up owner decision removes self-service soft closure; administrator close/reopen tools remain available. No production DDL or deployment is performed by this feature task.

## Contract

All responses use the existing `{success, data}` / `{success:false, error:{code,message}}` envelope and `Cache-Control: no-store`. A signed-in permanent account is required. Ownership always comes from the verified session, never a supplied user ID.

| Method and path | Input | Result |
| --- | --- | --- |
| POST `/api/v1/users/me/deletion-request` | Strict JSON `{currentPassword?: string}` | Password users must prove their current password. OAuth-only users need the current session's original `authenticatedAt` within ten minutes; token rotation does not renew this timestamp. Returns the status below. Repeated requests preserve the original deadline. |
| GET `/api/v1/users/me/deletion-request` | None | Own status only. |
| DELETE `/api/v1/users/me/deletion-request` | None | Cancels `PENDING` or `PURGE_FAILED`, unlocks the account; no additional re-auth required. Repeating cancellation is harmless. |
| GET `/api/v1/admin/account-deletions` | `status=PENDING\|CANCELLED\|PURGE_FAILED` optional; `limit=1..100`, default 50 | ADMIN role plus `admin:access`; bounded list ordered by deadline and ID. |
| POST `/api/v1/admin/account-deletions/sweep` | `{}` | Same admin checks; sweep result `{considered,purged,failed}`. Only already-due requests are eligible. |
| DELETE `/api/v1/users/account` | Existing validated payload | Retired endpoint returns 410 `USE_DELETION_REQUEST`. It does not reinterpret an older app's close-account consent as permanent deletion consent. |

Status: `{status:'NONE'|'PENDING'|'CANCELLED'|'PURGE_FAILED', requestedAt:ISO8601|null, scheduledPurgeAt:ISO8601|null, remainingSeconds:number}`. The deadline is exactly 604800 seconds after the accepted request, measured by the server. Remaining seconds are nonnegative; failed due requests remain visible and cancellable until a successful sweep. Once purged, there is no account/session with which to query status.

Errors: 401 `REAUTH_REQUIRED` asks for the current password or a fresh login; clients keep the existing verified session on this business error. Proof requests are limited to ten per account per ten minutes with the existing in-process rate limiter (429 `TOO_MANY_REQUESTS`); this limit resets on restart. Guests receive the existing guest denial. During grace, application mutations return 423 `ACCOUNT_DELETION_PENDING`; status, cancel, logout and reads remain available. The shared user transaction fence also prevents background learning/reward writes and administrator restore into a pending account. Existing last-active-administrator protection applies at request time. Other session chains are revoked, including refresh replay material; the current chain can rotate its tokens. New login remains possible to view/cancel.

## Purge and indexes

The server performs a sweep after DB initialization and every six hours while running. Render sleep can delay execution beyond the scheduled date. A sweep considers at most twenty due requests within a thirty-second transaction budget; simultaneous local invocations share one sweep. Least-recently-attempted ordering prevents a batch of failing requests from blocking later due accounts. Transactions serialize with cancellation and account writes. Failure rolls back database changes, retains a locked `PURGE_FAILED` request and records a retryable audit event; later sweeps retry it. If an administrator already removed the user, the authorized due request still cleans remaining owned data/backups and becomes a tombstone. An existing user without the pending fence is never purged by this path.

Every registered private model with an explicit `userId` ownership field is removed with a strict `{userId}` filter, including profile settings, sessions/chains, all learning progress/cursors/quizzes/events/mistake sources/sentences, personal words/collections/notes, favourites, search, conversations, notifications, scoring metadata, reward grants/evaluations and administrator learning backups. Avatar files are removed from the validated owner directory. Spent voucher allocations are detached to an unusable sentinel, never returned to stock. Public dictionary entries remain, with authorship detached; favourite counts are updated. Owned content reports and user-identifying audit records are removed. The request and user document are deleted in the same transaction as the anonymous tombstone `{hashedUserId,purgedAt,counts}` and its anonymous audit event.

Retained-record exception explicitly approved by Lead in `msg_f67e42b5492f`: immutable guest lifecycle outbox/exported append-only ledger and independent `guest_trials` allowances remain. The strict discriminated event schema accepts only opaque technical IDs, hashes, sequence/version fields and timestamps; it contains no name, email, IP, audio, image or conversation content. The allowance schema contains device/request hashes and dates. These technical records preserve ledger integrity and anti-abuse and no longer join to the deleted user profile. They are not a copy of personal learning/content data. Operational log files, external ledger copies and operator backups are outside this database transaction; no backup deletion deadline is promised. Reintroducing a backup operationally requires respecting purge tombstones before serving restored data.

Declare/provision, using the existing owner-managed index procedure, `account_deletion_user_unique`, `account_deletion_due`, `account_deletion_retry`, and `account_deletion_tombstone_unique`. The production index script imports the new models. Runtime performs no index creation; missing or incompatible required indexes produce 503 `ACCOUNT_DELETION_INDEXES_REQUIRED` for request/sweep, and the startup job warns without crashing the server. Cancellation remains available.

## Verification plan

Use disposable loopback MongoDB via the existing isolated test runner. Focused API tests cover proof rejection, original OAuth login timestamps, current/other chain behavior, idempotency, cancellation, grace locks, missing indexes, exact owner isolation across private collections, tombstones, transaction rollback/retry and admin access. Website tests cover status decoding and preserving the session on re-auth rejection. Flutter tests cover password/confirmation/retry/cancel, large text, restored status and cancellation. Run each area's full suite once, serialized with other workers, then review the diff. No production database, Render, DNS, browser/device release acceptance or external backup operation is included.
