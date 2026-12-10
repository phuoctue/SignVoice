# Learning calendar and read budgets

Day policy: use the learner's saved `UserSettings.studyReminder.timezone`, default
`Asia/Ho_Chi_Minh` for missing/invalid legacy values. A day is a civil date in that
IANA zone, from its first instant through (excluding) the next civil day's first
instant. Never add 24 hours to find the next local midnight: DST days can have
23/25 hours. Server timestamps are authoritative; future activity is excluded.
Monday starts the weekly goal. A streak ending yesterday survives until today's
end. A full missed day resets it. Retention keeps its existing 400-day cap; admin
keeps its existing 90-day cap and counts the same eligible study/review sources.
Review due times remain absolute instants (`nextReviewAt <= now`); today's review
allowance and daily goals use the civil day above.

W2 (2026-12-10): [sentence activity and soft goals](SENTENCE_REVIEW.md#w2--mục-tiêu-mềm-và-hoạt-động-ôn-câu-10122026)
extend motivational streaks and review goals with durable SENTENCE_REVIEWED events.
Completed server-graded word quiz sources (including historical camera results)
remain eligible, deduplicated by word/day; queue uses the same sources as today,
insights and retention. Sentence units are deduplicated separately by unit/day.
Reward history/eligibility remain word-only; their existing calendar/checkpoints
do not adopt sentence activity. Sentence reviews have no hard daily cap; 30 is a
client batch size, and remaining is a planner target.

Rewards use the same calendar helper. Existing reward checkpoints keep their
persisted timezone, as before: rebucketing historical checkpoints after a settings
change could duplicate or revoke earned rewards. No checkpoint/grant migration
or retention deletion is performed. Learning views recalculate in the current
saved zone. Empty manual grants retain their legacy UTC period identity (zero
activity does not define a learning day). UTC strings used for minute identities, elapsed durations, broad
reward proof envelopes and infrastructure quotas remain UTC; those are not
learning calendar dates.

Reward evaluation after a successful learning mutation runs only for topic starts
(capturing pending eligible history), progress ratings, practice results/completion,
quiz submission and daily/weekly goal changes. Session starts, per-answer saves, camera receipts, cursor writes,
personal words and advice requests no longer trigger history scans. Existing
retention evaluation and the periodic catch-up evaluator remain available.

`GET /api/v1/learning/history` retains page/pageSize/search/entryId and its response
pagination fields. Optional `cursor=start` starts keyset pagination; pass the
returned optional `nextCursor` to continue (null means the end). Cursor requests
use page=1; an explicit higher page is rejected. Keep search/entryId/pageSize
unchanged while continuing. Ordering is `createdAt DESC, _id DESC`, including
labeled legacy progress snapshots. Cursors encode only a timestamp and record ID;
every query still scopes to the authenticated owner. They are positions, not
authorization or a snapshot: concurrent inserts before the position are omitted
until a fresh traversal, and legacy snapshots can move if progress is edited.
Invalid/oversized cursors return 400. Totals remain exact but are separate bounded
counts and may differ during concurrent writes. Responses never expose camera
fingerprints. Each history operation has maxTimeMS=1500 and output <=50; cursor
branches keep <=51 candidates each, avoiding a full timeline sort. Legacy count
and search may still scan under the budget; timeouts follow the existing error
handler rather than returning a misleading partial total.

Practice snapshots cover at most the latest 60 words through the requested study
page (the latest three full pages), including all words on the requested page.
Topics with <=60 words keep cumulative coverage. A snapshot has <=120 questions
including camera items; review and completion event writes are bounded by those
targets. Both start and resume validate the same window; oversized legacy OPEN
snapshots expire and can be restarted. All owner/enrollment/camera/first-attempt
guards remain. Completed legacy snapshots retain their stored replay response;
historical results are not truncated. Practice snapshot-window reads have
maxTimeMS=1500. No index, schema, collection,
dependency, production database or client changes are required.

Validation: PERF1 day tests cover 23:59/00:01 VN, UTC, DST 23/25-hour days and
agreement among today/activity/insights/goals/review/reward/admin. History tests
cover equal timestamps, owners, invalid cursors, legacy rows and fingerprint
privacy. Practice tests cover the late-page bound, resume and existing grading.
The 10k-event memory-server benchmark reports median/p95 over 20 measured reads
after one warm-up, with no production latency claim.
