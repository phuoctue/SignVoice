# Realtime and live presentation contract (RTSCALE)

Private `/api/v1/realtime` keeps its Bearer authentication, permanent-account guard, three connections per user, expiry, minute revalidation, 20-second heartbeats and backpressure disconnect. Mongo `realtime_events` carries scoped invalidations to each instance; insert change streams use the existing Mongo driver, with one server-side polling loop per instance if change streams fail. Events expire after five minutes. Startup provisions collections and indexes idempotently before ingress. Shutdown drains both kinds of SSE and closes the Mongo watcher.

Teacher endpoints require a permanent account with `teacher:use`, 180 requests/minute/user; creation additionally allows 10/minute/user. Responses and streams are never cached.

| Method/path | Input | Result |
| --- | --- | --- |
| POST `/api/v1/presentations` | `{collectionId: ObjectId, position: 1..200, hidden: boolean, quiz: boolean}` | 201 `{success:true,data:{id,position,hidden,quiz,version}}`; collection must belong to teacher and have an active share code |
| PATCH `/api/v1/presentations/:id` | `{position: 1..200, hidden: boolean}` | 200 safe state; owner only; renews inactivity deadline |
| DELETE `/api/v1/presentations/:id` | No query | 204; owner only; connected students receive `ended` |
| GET `/api/v1/shared-collections/:code/presentations/:id/events` | No query, credentials or body | Public read-only SSE, scoped to both 32-lowercase-hex capabilities |

Bodies reject extra fields. Unauthenticated teacher requests return 401, missing permission 403, invalid parameters 400, unavailable/expired/mismatched sessions or collections 404, request/connection limits 429. A session expires after two minutes without teacher updates and at most four hours after creation; TTL cleanup is never relied on for authorization. Teacher UI renews every 30 seconds while visible, coalesces position changes, ends explicitly and on unmount (unload failures expire through inactivity).

Public SSE sends `event: position` with only `{position,hidden,quiz,version}`, `event: ended` with `{}`, and comment heartbeats. Share validity, owner account activity and session expiry are rechecked on update/heartbeat. No teacher name, user id, private notes, progress or student identity is transmitted. Public requests allow 120 connections/minute/IP; each instance admits at most 200 concurrent connections/IP, 500/session and 2000 total. Existing trusted-proxy configuration applies. Request logging redacts both capability segments. Public API paths remain in Express and outside the Next document proxy allowlist; locale-prefixed API paths and writes to the SSE endpoint are rejected.

Student links add `session=<id>` to the existing `follow=1&sign=<position>&mode=quiz` URL. Students can turn automatic follow off and browse independently, then on to read the current state. There is one SSE connection and no background browser polling or automatic reconnect; disconnect, stream failure or a 45-second stall falls back to manual navigation. Long-hidden tabs stop their connection after 60 seconds. Shared presentation data keeps its existing cache, bounded prefetch, explicit refresh and five-minute visibility refresh policy.

Checks: backend `npm test -- tests/realtime-bus.test.ts tests/presentation-live.test.ts tests/realtime.test.ts tests/next-public-proxy.test.ts`; website `node --conditions=react-server --test app/presentation-live.test.ts`; full task checks and two-context browser acceptance are recorded in `E:/WorkSpace/SignVoice/RTSCALE-report.md`.
