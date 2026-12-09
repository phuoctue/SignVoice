# Review queue budgets (N7)

`GET /api/v1/learning/review/queue` allows 60 requests/minute per authenticated user;
`POST /api/v1/learning/review/start` allows 15. They have independent counters.
Invalid input consumes a request too. A rejected request returns JSON
`{success:false,error:{code:"TOO_MANY_REQUESTS",message:...}}`, HTTP 429 and
`Retry-After` in seconds. Users sharing an IP do not share these limits.
The existing in-memory limiter applies per backend process and resets on restart.

Queue/day-budget reads retain `maxTimeMS=1500` and now carry abort deadlines:
settings and the two daily-count aggregates share 1500 ms; word selection and
sentence title enrichment each have their own 1500 ms. This is a per-phase budget,
not a 1500 ms HTTP deadline. Existing sentence concurrency guards are unchanged.
Queue still returns HTTP 200 with `degraded=true` and null unknown counts on read
failure, retaining usable data. Start returns `REVIEW_QUEUE_UNAVAILABLE`/503 when
queue selection fails; daily-cap validation on quiz submission uses the same
bounded read. No cap, ranking, mastery, reward or draft policy changes.

Unhandled Mongo deadline (including code 50), network, server-selection, pool
timeout and retryable transaction/write failures return sanitized JSON 503 with
`DATABASE_UNAVAILABLE` and `Retry-After: 1`. Permanent errors remain 500; duplicate
keys remain 409, including when `keyPattern` is missing. A 503 is permission to
offer retry, not a guarantee a write did not happen: reconcile a draft/submission
before retrying a mutation automatically.

## Reproduce locally

From `backend`, run
`node scripts/test-isolated.cjs tests/review-queue-performance.test.ts`.
The existing runner strips credentials and creates/disposes a loopback MongoDB
7.0.24 replica set, with Mongoose 9.13.3/Zod 4.6.7. No Atlas connection is used.
Each size seeds that many events, completed quizzes, and sentence receipts for
one learner, 200 due words and 1% receipts/quizzes answered today; there are two
distinct sentence IDs today and one reviewed word. It checks identical queue
payloads before/after the candidate index, takes 3 warmups + 20 service reads,
and prints `N7_BENCHMARK` JSON with executionStats for emitted query pipelines.
The before phase removes only the candidate index in its disposable test DB.

Dedicated local run on 2026-12-10 (another worker's suite was active; latency is
machine-dependent, excludes HTTP/auth/start transaction and is not Atlas evidence):

| Fixture size (each collection) | Queue p95 before / after | Sentence docsExamined before / after | Sentence keysExamined before / after |
| --- | --- | --- | --- |
| 10,000 | 580.18 / 546.24 ms | 100 / 100 | 298 / 100 |
| 100,000 | 1811.95 / 468.87 ms | 100,000 / 1,000 | 100,000 / 1,000 |

Word selection examined 200 progress documents and 120 event documents in its
bounded wrong-attempt lookups at both sizes, before and after. Dictionary, topic,
and enrollment lookups each examined 200 documents using existing indexes. Daily
quiz count examined 100 / 1,000 documents at 10k / 100k using the existing
`userId_1_status_1_completedAt_-1` index. No extra word/event/quiz index is added.

At 10k, Mongo used the existing compound receipt index with an answeredAt suffix;
at 100k, the optimizer chose `userId_1_unitId_1` and scanned the user's entire
receipt history. The candidate `review_day_sentence_budget` on
`{userId:1,mode:1,answeredAt:1}` reduced that scan by 100x with identical results.
It is planned by `scripts/create-prod-indexes.ts` on its isolated schema clone,
so it remains optional for sentence readiness and is never created by startup.
Lead/owner must separately review and provision it through that existing guarded
index workflow; N7 performs no real DDL or migration. The benchmark creates it
only in the disposable database. TTL and existing indexes remain unchanged.
