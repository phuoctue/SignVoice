# Local learning measurements

N14 uses the existing web `app-session.request` and Flutter `ApiClient` request boundary. There is no collector endpoint, provider, network transport, database, persistent identifier or deployment configuration. Remote collection remains off. This measures client workflows, not server learning receipts, mastery, rewards or unique people.

Each local sample has exactly `{version:1, platform:web|flutter, flow, events:[], error, retry:boolean}`. Version is the schema version. Events are only `learning_started`, `lesson_completed`, `review_completed`, `resume_conflict`, `request_failed`; error is only `none|conflict|rate_limited|unavailable|auth|invalid|network`. No email, userId, transcript, answer, video, voucher, raw URL, request body, response body, error text, token or resource ID is serialized. Dynamic route/receipt keys are private in-memory dedupe keys only (maximum 500 keys, one-hour lifetime, bounded key lengths).

The in-memory sink retains at most 500 request samples for one hour and admits at most 60 whole logical requests/minute. Auth refresh inside a logical request is not a learner retry. Closing/changing the account clears local state and discards outcomes still in flight. Exceeding the cap drops measurement only; learning continues normally. Logging failures never replace the original result/error. Web cancellation is excluded. Flutter emits local debug logs only in debug builds; release keeps the bounded in-memory sink without logging.

Samples are emitted as one `SIGNVOICE_LEARNING {json}` line through web `console.debug` or Flutter debug output. Capture only these lines into a local file, then run:

```sh
node scripts/learning-metrics-report.mjs local-learning.log
```

The script also accepts an array from `LearningMetrics.snapshot()`, rejects extra properties/unknown enums, limits input to 10 MiB/100,000 samples, prints aggregate counts only and never echoes invalid input. It needs no credentials. Use a fresh capture for each QA exercise; clearing the console or starting a new capture prevents combining old sessions. Local logs follow the console/debugger's retention; the in-memory buffer's TTL does not erase files an operator has exported.

| Flow | Start | Completion |
| --- | --- | --- |
| `topic` | Topic enrollment/start attempt | No paired completion; report shows no completion rate |
| `word` | First attempt to save REMEMBERED for a word | First successful save; this is save reliability, not video viewing |
| `practice` | Practice session creation | Successful complete without skipRemaining |
| `review` | Topic quiz or Today queue quiz creation | Successful submit |
| `sentence` | Sentence exercise creation | Successful answer receipt, even if incorrect; replay excluded |
| `sentence_review` | Exercise creation with mode REVIEW | Successful answer for that locally known exercise; replay excluded |
| `resume` | Cursor requests | CURSOR_CONFLICT records resume_conflict and request_failed |
| `other` | Other learning requests | Failures only, plus request denominator |

Creation IDs dedupe repeated starts; word/quiz/session/exercise receipt keys dedupe completions. Failure retries count as requests, not duplicate completions. A retry is a later observed logical call with the same method/path/exercise receipt after a failure, until success, expiry, reset or eviction. Query strings and answers are excluded from the retry key. The script reports retry attempts / all observed request attempts, failure attempts / request attempts, and completions / starts **per flow**, with both numerator and denominator; zero denominator yields null. Topic/other/resume have no completion rate. Counts cover admitted requests only: rate limiting, eviction, reload, offline progress not sent through the request layer, missing start IDs and a sentence review reopened without its local start can leave incomplete cohorts or ratios above 1. Do not clamp these rates or interpret them as production conversion/retention or device qualification.

Checks: focused web/Dart metrics and real request-boundary tests; reporter arithmetic/privacy tests; existing full web/Flutter suites and analysis results are recorded in the task report. Backend API/schema/auth/toolchain are unchanged.
