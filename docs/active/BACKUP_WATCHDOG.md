# Independent backup watchdog (N8)

This local checker is implemented; production activation and notification delivery are **not verified or enabled**. It uses Node built-ins, makes no network calls, loads no application environment and needs no database credentials. It leaves the encrypted backup format and CI unchanged. Run it on an owner-controlled scheduler independent of the backup pipeline; running it only after `db-backup` cannot detect a dead schedule.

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

## Local adapter contract (no live adapter enabled)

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
