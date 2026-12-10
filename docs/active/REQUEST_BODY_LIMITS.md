# Request body budgets

Limits apply to JSON and URL-encoded request bodies in Express, in bytes after
decompression. KiB/MiB mean 1024/1048576 bytes. A body at the limit is accepted by
the parser; route authentication and validation still apply. No multipart upload
or bulk JSON import API is introduced.

| Endpoint / method | Cap | Caller inventory and compatibility |
| --- | --- | --- |
| `/api/v1/auth/*` | 32 KiB | Password/display name fields are small; native Google proof accepts an `idToken` of up to 16384 characters plus a 43-character challenge (`auth.routes.ts`). 16 KiB would reject that existing contract. |
| `POST /api/v1/learning/my-words`, `PATCH /api/v1/learning/my-words/:id` | 2 MiB | Inline image data URL up to 1500000 characters, plus text fields. Flutter `personal_word_form.dart` permits 1000000 decoded image bytes (about 1333336 base64 characters); web personal editor caps the resulting data URL at 1500000 characters. |
| `POST /api/v1/sign-collections/:id/personal-words`, `PATCH /api/v1/sign-collections/:id/personal-words/:wordId` | 2 MiB | Same personal-word schema; `/attach` and other sibling actions retain the ordinary cap. |
| Other JSON/form endpoints, including `PATCH /api/v1/users/profile` | 1 MiB | Avatar schema allows 700000 characters; decoded image service cap is 512 KiB (699052 base64 characters plus data URL prefix). Flutter picker uses that byte cap; web resize checks 512 KiB. Collection metadata image is at most 100000 characters; collection picker uses 72 KiB decoded. |
| `/api/v1/scoring-reports` | 4 KiB JSON | Existing dedicated parser and `REPORT_TOO_LARGE` / `INVALID_SCORING_REPORT` contract retained. |
| `POST /sign-ai/v1/compose` | 1 MiB JSON | Existing AI parser cap retained; authentication/trial validation runs first. Oversize uses the global sanitized 413 response. |

`POST /api/v1/sign-collections/import` sends only a 32-hex share code, not a
collection export. Attach/add-entry lists contain at most 200 ObjectIds. Admin
dictionary routes accept media URLs (up to 10 images), not inline video uploads;
the largest ordinary conversation text is 10000 characters. Import/repair CLI
scripts do not pass through the HTTP parser. Camera practice submits scoring
metadata, not high-resolution pictures, to the ordinary API.

These are source-derived caller bounds, not production traffic measurements.
The image allowance is restricted to the listed write methods and paths; it does
not raise a whole collection/learning router's budget. Byte budgets also include
JSON escaping, UTF-8 and form encoding overhead. Inline base64 and maximum text
fields from current clients fit within their budgets. Existing per-field limits
still reject invalid input after parsing.

Parser overflow returns HTTP 413 with `success: false`, error code
`REQUEST_BODY_TOO_LARGE`, a fixed user message and `requestId`. Parser body,
length, configured limit and stack are omitted, including in development logs
and responses. Scoring reports retain their existing specific error code.

The Next proxy remains before the parsers; its allowlist/method rules are
unchanged. AI health/compose/WebSocket proxy ordering and its own compose cap
remain independent of the general API parsers. Media GET/range delivery is
unchanged. No global 50 MiB fallback remains.

Verification: `cd backend` then `npm test -- tests/request-body-limits.test.ts
tests/auth.test.ts tests/user-data.test.ts tests/collection-personal-words.test.ts
tests/scoring-reports.test.ts tests/ai-public-proxy.test.ts
tests/next-public-proxy.test.ts --silent`.
