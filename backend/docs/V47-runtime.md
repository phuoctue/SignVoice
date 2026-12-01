# V47 backend deployment notes

V47 adds no package, API contract, migration or AI requirement. Production Mongoose automatic index creation is disabled; pre-provision the deployment's existing correctness/unique indexes before deploying to a new database. The existing explicit sentence index checks/provisioning remain unchanged. Missing optional performance indexes do not block application creation, readiness or learning reads; no query hints require them.

The owner can review and create these four additional non-unique indexes in Atlas. They are also declared in the existing Mongoose schemas. No Atlas index was created during this task, and no existing index needs to be dropped:

```javascript
db.categories.createIndex({status: 1, sortOrder: 1, _id: 1});
db.categories.createIndex({parentId: 1, status: 1, sortOrder: 1, _id: 1});
db.dictionary_entries.createIndex({categoryId: 1, status: 1, word: 1, _id: 1});
db.learning_events.createIndex({userId: 1, entryId: 1, topicId: 1, kind: 1, createdAt: -1, _id: -1});
```

Use `/health/live` for process liveness and `/health/ready` for database/sentence-index readiness; both are `no-store`. Production currently binds the backend to loopback, so a Render installation needs its public ingress process to forward to the backend. This task does not change that established ingress boundary. Next document warming retains its existing five-second total budget; Mongo connection selection permits one 15-second retry. V47 local startup measurements are not Render cold-start measurements.

Public category responses are cached for 15 seconds, at most 64 keys / 2 MiB, with an individual 1 MiB ceiling. Cache hits carry `Age`; learning/progress responses remain `no-store`. Template byte caches remain bounded and checksum-verified; request-local asset snapshots use at most eight asynchronous file operations per snapshot. Missing/corrupt templates log a sanitized, throttled warning and degrade to unavailable metadata.

JSON/text responses, including large practice POST responses, negotiate asynchronous Brotli/gzip; auth/trial-ticket endpoints, byte ranges, already encoded responses and `no-transform` stay excluded. Template representations have separate ETags. Hashed dictionary videos/JPEGs use `public, max-age=86400, immutable, must-revalidate`, retaining the existing one-day freshness window; sentence videos retain `public, max-age=300, must-revalidate`. Live publication checks still run for every media request that reaches the server, including Range/conditional requests. Already-fresh browser caches can retain withdrawn dictionary bytes for up to the existing one-day window; sentence media is never made immutable. Referenced files missing from disk return no-store 404 responses so a later media sync is not trapped by negative caching.

The Express-to-Next proxy already forwards Accept-Encoding, compressed bytes, Vary, ETag and static Cache-Control. `_next/static` preserves the upstream immutable policy; no proxy production change was needed. Learning AI permits at most four provider chains and no waiting queue: LM Studio (3 s), then configured Workers AI (8 s), then static text. Background job admission remains bounded by its existing limits. No AI service or credential is needed for learning to work.

Verify locally, using the isolated Mongo runner and running test groups sequentially: `npm run typecheck`, `npm run lint`, and `npm test -- tests/learning-endpoint-profile.test.ts`. The profile uses 312 categories, 3,600 words, 73 sentences, 200 progress rows and 1,200 practice receipts. Its p50/p95 values are local empirical samples, not an Atlas/Render load-test guarantee; inspect the external V47 backend report for every targeted group and the before/after evidence.
