# F7 admin statistics operations

The admin dashboard request has a 15-second browser deadline. On the existing Render TEST build, the approved read-only capture on 2026-12-06 (+07) observed 104 effective sessions and roughly 13-15 second admin stats responses; staff stats were roughly 0.4 seconds. This is strong evidence of an admin-only latency problem, not a payload decoder failure. The precise slow database operation was not profiled remotely.

`getSystemStats` gives each optional session, report and learning group a 5-second response budget. Successful session-count and learning snapshots are shared for 60 seconds per backend process, including in-flight deduplication. Failures are not cached. Authorization still runs for every request, and only aggregate numbers are cached. Account/content counts and report counts remain fresh. `unavailableGroups` marks partial results; a zero for an unavailable group must be interpreted with that warning.

Learning aggregation/count commands additionally use MongoDB `maxTimeMS: 4000`. This bounds server execution time, not time waiting for a database connection. Effective-session validation remains unchanged and may continue after the HTTP deadline, populating the shared count for a later refresh. A cold request can therefore show a partial result; a later refresh uses the completed snapshot. Session revocation and authentication never use this cache.

## Index candidates for owner review

No index was created or migration executed by F7. Inspect existing indexes and run `explain('executionStats')` on an isolated representative dataset before approving any deployment-side index work.

| Query | Candidate | Reason / limitation |
|---|---|---|
| Global seven-day learning activity match | `learning_events: {createdAt: -1, userId: 1, kind: 1}` | Existing indexes all start with `userId`, so they do not efficiently support the global date range. This candidate supports the date filter and covers the fields used for grouping. |
| Global remembered-word count | `learning_word_progress: {stage: 1}` | Existing compound indexes start with `userId`; the dashboard count filters only `stage`. |
| Effective active sessions | Existing `auth_sessions: {status: 1, expiresAt: 1}` | Already defined in source; verify the deployed index exists before proposing another. The per-session user and linearizable chain reads are still sequential, so adding an index alone does not remove their round trips. |
| Pending-review count | No new index proposed for the current combined content aggregate | It counts all content statuses in one pass over 3,434 observed entries; merely adding a status index does not eliminate that full aggregate. Profile before changing its query or indexes. |

The approved capture is sanitized to numbers/status/timings at `E:/WorkSpace/SignVoice/tmp-work/F7/render-readonly.json`. It is evidence from the old deployment, not a verification of the uncommitted F7 patch on Render. Lead should deploy the reviewed patch and rerun cold/refresh/partial-result checks before recording a live PASS.
