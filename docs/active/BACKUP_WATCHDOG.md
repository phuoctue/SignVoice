# Independent backup watchdog (N8)

The local checker and opt-in GitLab/webhook adapters are implemented; production activation and notification delivery are **not verified or enabled**. The original `backup-watchdog.cjs` uses Node built-ins, makes no network calls, loads no application environment and needs no database credentials. The separate adapter command below makes network calls only when explicitly run without `--dry-run`. Both leave the encrypted backup format and CI unchanged. Run on an owner-controlled scheduler independent of the backup pipeline; running only after `db-backup` cannot detect a dead schedule.

## Run and signals

Copy `backend/scripts/fixtures/backup-watchdog.config.example.json` to a private operational directory. Paths resolve relative to that config. Create its parent directories first; status, state and sink must be distinct files. Then run from any directory:

```powershell
node backend/scripts/backup-watchdog.cjs --config C:/private-ops/config.json
```

The JSON stdout report and JSONL fixture sink contain only version, configured watch ID, check time, status and a fixed reason code. Never use PII, URLs or secrets in `watchId`. Exit codes: `0` healthy, `1` failed/stale, `2` unknown (including I/O/config/lock errors). A failed checker process or missing stdout is also an operational failure, never healthy. `--now 2026-12-10T12:00:00Z` is for deterministic fixture tests only; omit it in operations.

| Observation | Result |
| --- | --- |
| Newest completed backup success, artifact downloadable/nonempty/unexpired, completed within 26h | `ok` |
| No completed job after more than 26h from fixed monitoring start | `stale / no_run` |
| Newest backup completed more than 26h ago, even if re-observed/restored now | `stale / backup_overdue` |
| Newest completed job failed/canceled, or successful job has absent/empty/expired upload | `failed` |
| Auth/provider error, missing/malformed input, future timestamp, observation older than 1h, no first backup yet within 26h | `unknown` |

Pending/running jobs do not refresh backup age. A later completed success clears an older failure. The checker does not prove the ciphertext can be decrypted/restored; retain the separate restore drill.

## Local adapter contract (no live adapter activated)

The status file is a sanitized observation, separate from the encrypted internal backup manifest. The test cases in `backend/scripts/fixtures/backup-watchdog.json` are complete examples. Shape:

```json
{
  "version": 1,
  "watchId": "qa-backup",
  "observedAt": "2026-12-10T12:00:00Z",
  "monitorSince": "2026-12-01T00:00:00Z",
  "sourceStatus": "ok",
  "jobs": [{
    "id": "101",
    "status": "success",
    "finishedAt": "2026-12-10T10:00:00Z",
    "artifact": {"available": true, "bytes": 1234, "expiresAt": "2027-01-09T10:00:00Z"}
  }]
}
```

Owner activation must supply an independently scheduled collector to atomically replace this file. Pin the GitLab project, protected branch and exact `db-backup` job in that collector; never mix test/restore/other-project jobs. Fetch the latest attempts **and latest completed backup**, including across pagination (up to 100 relevant jobs in the normalized file). Include the latest completed failure even when an older success exists. Query failure/401/403/rate limit/timeout must write `sourceStatus: auth_error` or `error`; never present a cached success as a new observation. Unknown or incomplete artifact checks must become source error rather than `available: true`.

`observedAt` is the actual collector observation time; `finishedAt` is immutable provider job completion time, never download/check/restore time. `monitorSince` is a fixed operator-recorded monitoring start, retained across restarts; resetting it daily would hide a schedule that never ran. All times are UTC ISO strings. Artifact `available` means independently verified authorized download/access after upload completion; positive `bytes` must reflect the uploaded ciphertext artifact, and expiry must be checked. `expiresAt: null` means provider explicitly reports no expiry. Success in the backup script log alone is insufficient. `jobs: []` is permitted only after a successful complete query establishes no backup runs. `running`/`pending` need only unique ID and status; completed jobs require `finishedAt`, successes also require artifact metadata. Strip credentials, raw API responses, archive content, URLs, email and database names before writing this file. Maximum input file is 1 MiB.

## Dedupe and fixture sink

Each transition between `stale`, `failed`, `unknown` and `ok` writes one event to `sinkFile`; initial healthy checks are silent. Repeated same-status checks remain nonzero while unhealthy but do not append alerts. A recovery writes `ok`; a later recurrence alerts again. Persist the state across invocations, and use one config/state per watched backup. A local exclusive `.lock` prevents overlapping runs. After a hard kill, verify no checker process remains before manually removing its orphaned lock. Corrupt state becomes unknown. Do not delete state to reset daily.

Sink append precedes atomic state replacement: failed delivery does not acknowledge the alert. A crash between append and state replacement can repeat an alert (at least once); a future delivery adapter should dedupe by watch ID/status/check time. The supplied sink is a **local file proof**, not external notification delivery. The owner must connect and test an independent delivery channel, monitor its forwarding failures and the watchdog scheduler's own heartbeat, and retain/rotate local operational logs. No app mail is required. Do not place this inside the backup's CI job or ping Render 24/7.

## Offline verification and activation checklist

From `backend/`, run `node --test scripts/backup-watchdog.test.cjs`. Fixtures cover no-run >26h, failure/upload missing, fresh success, stale restored job, auth/error, expiry, running jobs, invalid observations, dedupe, recovery and failed sink writes. No network or DB is used.

For a manual fixture demonstration, copy the example config into a disposable directory, save one fixture's `snapshot` as `status.json`, then invoke the checker twice using `--now 2026-12-10T12:00:00Z`. For `stale`, both exit 1 but `alerts.jsonl` has one line. Replace with `fresh`, invoke again: exit 0 and one recovery line. Return to `stale`: another alert. Never use the dated fixture file to certify real backups.

Owner must approve collector least-privilege credentials outside repo/logs, pinned source/schedule, independent host/clock, durable state, delivery and retention; demonstrate dead schedule, upload failure, revoked collector permission and watchdog heartbeat loss in staging, then activate. No real API call, mail, schedule provisioning, Render/DNS change or DB/restore action was performed for N8.

## Owner-run GitLab and email-independent delivery adapters (W10)

`backend/scripts/backup-watchdog-adapters.cjs` reuses the evaluator above. No application environment file is loaded. Copy `backend/scripts/fixtures/backup-watchdog-adapters.config.example.json` outside the repository, replace the nonfunctional source placeholders, record a fixed monitoring start and create the private output directory. Use **separate state/sink paths from the original checker** and never schedule both against the same observation/state. Relative output paths resolve against the config file. A shared exclusive state lock covers collection, atomic observation replacement, evaluation and delivery. Retain the state across runs; after a hard kill, remove an orphan lock only after confirming the process is gone.

Review configuration without credentials, network calls or output/state/lock writes:

```powershell
node backend/scripts/backup-watchdog-adapters.cjs --config C:/private-ops/watchdog.json --dry-run
```

Only the owner may activate the following command, after staging acceptance and approval of the independent scheduler/host, source pins, credential scope, retention, sink and heartbeat monitor:

```powershell
node backend/scripts/backup-watchdog-adapters.cjs --config C:/private-ops/watchdog.json
```

Supply `BACKUP_WATCHDOG_GITLAB_TOKEN` through the host's private secret store/environment, with the least privileges that can list the pinned project's pipelines/jobs and read its Maintainer-restricted artifacts. No app/DB credentials are required. Set `BACKUP_WATCHDOG_WEBHOOK_URL` privately to enable generic JSON POST delivery to an owner-controlled webhook; otherwise `sinkFile` is a local JSONL proof/forwarder input. A secret webhook URL is supported; no app email/Brevo is used. A local file alone does not establish an external notification channel. Do not commit tokens, webhook URLs, real operational config, state or logs. Keep config/output directories accessible only to the operator; newly created files use mode `0600` where supported, and Windows ACLs require owner setup.

Configuration can also come entirely from environment, omitting `--config`. `BACKUP_WATCHDOG_` variables override file fields: `GITLAB_URL`, `PROJECT_ID`, `REF`, `JOB_NAME`, `WATCH_ID`, `MONITOR_SINCE`, `STATUS_FILE`, `STATE_FILE`, `SINK_FILE`, `TIMEOUT_MS`. With environment-only configuration, relative paths use the working directory. The GitLab URL must be an HTTPS origin without credentials/path/query; numeric project ID, exact protected branch and exact job name are pinned. Protect the branch and schedule in GitLab separately: the collector does not change or certify those settings. HTTP is allowed only for literal loopback addresses in local fake-server tests. No secret appears in the example config.

The collector enumerates project pipelines filtered by ref, then each matching pipeline's jobs with retried attempts excluded; both lists follow numeric pagination, including across running/pending pipelines. It independently filters exact ref/job name. Manual/skipped jobs are not completed backups. Created/waiting/preparing/scheduled jobs count as pending. The most recently **finished** completed job wins, with higher job ID breaking equal completion times; a failed/canceled latest job cannot be hidden by an older success or a running job. All listing pages must succeed. Default bounds are 20 pages per list (maximum 100), 1 MiB per JSON response, 99 inflight jobs plus the latest completion, 15 seconds per request (including response body), and 60 seconds for the whole collection (maximum 300 seconds). Hitting a bound is `unknown`, never a truncated green result. Tune file fields `maxPages`, `timeoutMs` and `collectionTimeoutMs` to the project's history/size; a complete empty query alone can establish no runs. Auth 401/403 becomes `auth_error`; 429, timeout, bad JSON, unexpected statuses, duplicate IDs or incomplete pagination become `error`. These replace any previous healthy snapshot with fresh `unknown` evidence, never refresh cached success.

Only the newest completed success needs an artifact access check. Missing/empty/expired artifact metadata, or download 404/410, fails the backup. The collector streams the authorized job artifact archive without saving its contents, requires HTTP 200 and a nonempty byte count equal to GitLab's archive-size metadata, and enforces `maxArtifactBytes` (default 1 GiB, maximum 10 GiB). Snapshot `artifact.bytes` is the uploaded **archive** size; this verifies access to the backup CI artifact, not the contents, ciphertext checksum, decryption or restoration. Keep the separate isolated restore drill. Unknown expiry, access failure, truncation/size mismatch and transport errors are `unknown`. Optional `artifactOrigins` explicitly allowlist HTTPS object-storage origins for at most three artifact redirects; do not list broad/untrusted destinations. GitLab credentials are sent only to the configured GitLab origin, never to cross-origin signed artifact URLs. Webhook redirects are rejected. Redirect locations, API payloads, tokens, URLs and archive content are never copied into observations, alerts, stdout or error messages.

The normalized snapshot contains only the latest completed job and inflight jobs and atomically replaces `statusFile` via a same-directory temporary file. Failure to replace it exits 2; the operator must monitor process exit/heartbeat as well as state. Snapshot times retain provider completion time; collection/check time cannot make an old backup fresh. Exit codes remain 0 healthy, 1 failed/stale, 2 unknown/config/I/O/delivery error. Dry-run exits 0 with an explicit `unknown / dry_run_no_collection_or_delivery` report; it does **not** certify backup health or provider connectivity.

Each status transition persists a pending event with a random `eventId` before sending it. JSON POST includes `Idempotency-Key: <eventId>` and the sanitized event body; the receiving webhook must persistently dedupe this key. Initial healthy is silent, repeated unhealthy status does not resend, recovery emits `ok`, and a later recurrence gets a new event ID. Transport errors/429/5xx retry at most three attempts per run, with a default 1 second delay (file `retryDelayMs`, maximum 5 seconds) and bounded Retry-After seconds/date handling (0–5 seconds). Other non-2xx statuses fail immediately. Failed delivery exits 2 and retains the pending event; the next invocation retries that same ID before reporting any newer transition. State only acknowledges accepted delivery. A crash after acceptance before state write can redeliver the same ID: delivery is at least once, not exactly once. JSONL consumers should dedupe `eventId` too. Alert transitions compare status, not reason changes within a status. Corrupt state becomes unknown; never reset state daily.

Offline checks from `backend/`: `node --test scripts/backup-watchdog.test.cjs scripts/backup-watchdog-adapters.test.cjs`. Adapter tests use only disposable loopback HTTP servers and temporary files, covering pipeline/job pagination, newest completed failure/success, expiry/missing artifact, auth/429/request and body timeout, malformed/truncated responses, scan bounds, redirect credential isolation, atomic replacement, lock/corrupt state, webhook retry/dedupe/recovery and no-network dry-run. No real GitLab, webhook, email, CI secret, scheduler, Render/DNS or DB action was performed for W10. Owner still needs actual staging delivery/heartbeat loss and restore evidence before activation; these local checks do not prove production permissions, capacity or operational reliability.
