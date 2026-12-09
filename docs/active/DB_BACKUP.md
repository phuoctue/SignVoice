# Encrypted database backups (BAK1)

Owner: project maintainer / production operator. This implementation backs up MongoDB outside Render/Atlas into private GitLab job artifacts. It adds no application endpoint. Provisioning, the first real backup and a real-data restore drill require owner execution; local automated tests use disposable MongoDB only.

## 1. Prepare Atlas and shared runners

1. In Atlas **Database Access**, create a dedicated password user for backups. Grant built-in `read` on the exact production application database only. Do not reuse the application's write/admin principal. The URI must explicitly include that database after `/` and use the correct `authSource` (normally `admin`). URL-encode username/password locally; never paste a URI into logs, tickets or committed files.
2. If production uses a separate session-chain control database, grant this user `read` on that database too. Record its exact database/collection from the deployed `SESSION_CHAIN_CONTROL_DB` / `SESSION_CHAIN_CONTROL_COLLECTION` configuration; configure `BACKUP_CONTROL_DB` and `BACKUP_CONTROL_COLLECTION` below. Otherwise that database is **not** backed up. Decide this before enabling the schedule.
3. In project **Settings → CI/CD → Runners**, enable GitLab shared/instance runners for untagged Linux jobs; no self-hosted runner or `atlas-backup` tag is required. Per Lead's deployment configuration, Atlas Network Access already allows `0.0.0.0/0`, so shared runners can connect with the dedicated read-only user. This permits connections from any IP with valid credentials; this task does not change or inspect live network settings. Restricting Atlas to an IP allowlist later requires a runner with a fixed egress IP; shared runners do not supply that guarantee. Check the effective artifact-size limit and available runner resources for actual database size; no production-size/RTO claim has been measured yet.
4. Keep the project private, restrict Maintainer membership, review changes to CI/scripts before merge and protect the schedule's target branch. A compromised job can read CI secrets despite masking. Keep credentials protected and do not expose them to untrusted pipelines.

The job uses `GIT_STRATEGY: fetch`, `GIT_DEPTH: "1"` and `GIT_LFS_SKIP_SMUDGE: "1"` to limit checkout history and skip LFS downloads. Current regular git-tracked media still needs checkout; shallow fetch does not eliminate those bytes. Backup runtime needs only Node built-ins and the existing `mongodb` driver with its dependencies (already locked through Mongoose). `npm ci --ignore-scripts --no-audit --no-fund` installs the backend lockfile without native application build/postinstall scripts; no app startup, Argon2 binding, MongoDB tools or local database server is needed by the backup job.

## 2. Set CI variables and schedule

In GitLab project **Settings → CI/CD → Variables**, add **Variable** type entries with **Masked** (and hidden where available), **Protected**, expansion disabled. Use environment scope `*` because this job has no deployment environment:

| Variable | Value |
| --- | --- |
| `PROD_MONGODB_URI_READONLY` | Atlas connection URI for the read-only backup user, including the production DB name |
| `BACKUP_ENCRYPTION_KEY` | Cryptographically random 32-byte key, encoded as exactly 64 hexadecimal characters |
| `BACKUP_CONTROL_DB` | Optional separate control database name; protected, with masking where accepted |
| `BACKUP_CONTROL_COLLECTION` | Control collection name; defaults to `transitions`, set the deployed value explicitly |

Generate the key in a trusted local secret-management environment (for example `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`), save it directly in your password manager and CI variable, then clear the terminal/clipboard history. Never commit it or store it inside the artifact. Keep an independently accessible recovery copy outside GitLab and retain old key versions until every corresponding backup expires. Losing the key makes recovery impossible.

After owner approval and merge, protect the selected target branch (normally production's approved branch) containing `.gitlab-ci.yml`. Open **Build → Pipeline schedules → New schedule**:

- Description: `Production encrypted DB backup`.
- Cron: `0 3 * * *`; timezone: **Asia/Ho_Chi_Minh** (daily 03:00 local / 20:00 UTC on the previous day).
- Target: that protected branch. Use a durable owner account permitted to merge to it; keep the schedule Active. Do not duplicate secret values as schedule variables.
- Save, then use the schedule's **Run** action for the first run. Top-level `workflow:rules` prevents creation of normal push, tag-push, MR, API and web pipelines; only schedules on protected refs create a pipeline. The job's matching rules also restrict `db-backup` to that case. See [GitLab workflow rules](https://docs.gitlab.com/ci/yaml/workflow/).

Confirm `db-backup` succeeds, its artifact contains exactly an `.enc` file, and the artifact downloads under a Maintainer account. Do not mark backup healthy based only on the script's log: verify the upload and run the drill below. Enable GitLab failed-pipeline email notifications and have an operator check daily for a successful downloadable artifact in the previous 26 hours. Scheduling can be late or unavailable; an independent overdue-backup alert remains an owner ops follow-up. GitLab schedule execution uses the owner's permissions; review ownership if the account changes. See [scheduled pipelines](https://docs.gitlab.com/ci/pipelines/schedules/) and [protected/masked variables](https://docs.gitlab.com/ci/variables/).

## 3. Format, coverage and retention

`backend/scripts/backup-db.cjs` streams each document through canonical EJSON → NDJSON → gzip → AES-256-GCM. Only ciphertext reaches disk. The versioned binary envelope is `SVBAK001` (8 bytes), random IV (12), ciphertext, GCM tag (16); the first 20 bytes are authenticated additional data. The encrypted final manifest records source database names, backup ID/times/CI commit, consistency mode, collection counts and SHA-256 of each collection's document records plus all metadata/document records. No URI, key or document is printed. Failed partial files are removed; existing output files cannot be replaced.

The reviewed allowlist lives in `db-backup-common.cjs`: accounts/settings/roles, sessions/guest lifecycle, conversations/history/favorites, dictionary/categories, learning/progress/practice/events, admin learning snapshots, rewards and notification registrations. An unknown non-system collection, view, capped or time-series collection causes failure rather than a silently incomplete backup. When adding a collection, review/update the allowlist and drill before relying on the schedule. Collection options (including validators) and indexes are included; optional control DB export is limited to its configured collection. Empty existing collections are preserved.

This is a live cursor export, **not an atomic cross-collection or cross-database snapshot**. For a recovery-grade checkpoint, owner must pause every writer (application, admin scripts, notification/reward jobs) for the entire export; do not claim `--oplog` consistency. Normal daily backups can have cross-collection inconsistencies and need relationship checks in the drill. Target RPO 24h / RTO 2h must be measured with real data.

Artifacts are encrypted and restricted to Maintainers, retained with `expire_in: 30 days`. In **Settings → CI/CD → Artifacts**, clear **Keep artifacts from most recent successful jobs** so latest artifacts also expire. Do not manually select Keep. GitLab expires asynchronously; the owner must review actual deletion/storage usage and any legal/purge retention requirements. This task uses a rolling 30-day policy, replacing PLAN's draft 7-daily/4-weekly proposal. See [GitLab artifact retention/access](https://docs.gitlab.com/ci/jobs/job_artifacts/).

Budget before enabling the daily job: GitLab.com Free namespaces currently receive **400 compute minutes/month**, shared across namespace projects. Default small Linux runners have cost factor 1; budget `runs × job duration in minutes × runner cost factor`, including checkout/install/export/upload and retries. A 31-day month at 2–5 minutes per run would use **62–155 minutes**, while a daily 15-minute run would use 465 and exceed the Free allocation even before other jobs. These are planning examples, not measurements. Check **Settings → Usage quotas → Pipelines** and record the first real runs; quota exhaustion can stop daily backups. See [compute-minute quotas and cost factors](https://docs.gitlab.com/ci/pipelines/compute_minutes/).

For artifact capacity, estimate `30 × measured encrypted file size`, plus deletion-delay, retries and archive overhead: for example 50 MiB/day is about **1.46 GiB**, and 100 MiB/day about **2.93 GiB**, before headroom. Encryption follows compression, so DB size alone does not predict file size; measure the first artifact and check the effective per-job upload limit. GitLab's documented Free 10 GiB repository/LFS allowance does **not** include build artifacts; inspect actual artifact usage and applicable limits rather than treating that allowance as a backup quota. See [GitLab storage accounting](https://docs.gitlab.com/user/storage_usage_quotas/).

Not included: media/video files (maintained in git), filesystem avatars/uploads, templates/assets outside MongoDB, source code, secrets/environment/provider settings, Atlas users/roles/network settings, database-level grants, Mongo system collections, or any separate database not explicitly configured. Keep the matching source/media commit and required runtime configuration separately. Sensitive `learning_admin_backups`, password hashes, tokens and personal data are included when present: apply the same retention/access discipline as production. GitLab artifacts are independent of Render/Atlas, but not independent of GitLab account compromise; an additional offline copy remains an owner decision.

## 4. Local restore drill into an isolated scratch database

Use a separate QA cluster or local MongoDB, with mail/AI/notifications/jobs disabled and no production clients connected. Provision an isolated restore user with write and collection/index-creation privileges only on the planned scratch databases; do not use production credentials. Download one specific job's artifact, extract the `.enc` file locally, and get the matching key from your password manager. Do not paste keys or URIs into shell command arguments/history.

Install existing backend dependencies in your own checkout with `npm ci --ignore-scripts` if needed. Inject `BACKUP_ENCRYPTION_KEY` and `TARGET_MONGODB_URI` through a trusted secret manager/environment. Scripts do not load `.env` or fall back to application `MONGODB_URI`. For an automatic unique scratch name, target URI must omit the database path. To choose a name explicitly, from `backend/`:

```powershell
node scripts/restore-db.cjs --input C:/private-backups/db-JOB.enc --database signvoice_restore_drill_20261209
```

The name must start `signvoice_restore_`. Control data, when included, maps to `signvoice_restore_drill_20261209_control`. Both targets must be empty. The script copies only ciphertext into a private temporary directory, then authenticates/decompresses the whole file and verifies manifest hashes/counts **before opening a MongoDB connection**. A second streaming pass restores the same private copy in bounded batches, recreates indexes/options and checks counts. Wrong key/tampering/truncation fails before writes. The script never drops collections, deletes documents or overwrites an occupied target. A DB/network/index failure can leave a partial scratch restore: inspect it and rerun into a new name; owner performs any scratch cleanup separately. No plaintext backup temp file is created.

Record backup ID/CI commit/job ID, key version (never the key), target namespace, operator/time, elapsed download/restore time, counts/index/options/BSON-type comparison, and expected relationships (user ownership, learning/reward totals, conversation references). Run application login/learning smoke checks against that isolated DB with outbound services disabled. TTL indexes are preserved and can expire old records after restore, including admin snapshot records; record comparison timing and this effect. A green local round trip does not prove production relationships, provider permissions, schedule health or target RPO/RTO.

Non-scratch restores are refused before any connection unless **both** `--force-production --confirm signvoice` are supplied. This escape hatch still requires empty targets and does not drop/replace production. Never use it for drills. A production restore is a separately owner-approved incident procedure: stop writers, select recovery point, reconcile writes/purge tombstones since that point, preserve session policy, verify permissions and only then cut over. This worker never connects to live DBs.

## 5. Focused automated verification

From `backend/`: `node --test scripts/db-backup.test.cjs`. Uses only `mongodb-memory-server-core` with loopback MongoDB 7.0.24, no app config or live DB credentials. Tests cover BSON round trip, options/index/control data, wrong key, tampering/truncation, manifest rejection, production guard and occupied-target/artifact preservation. Lead runs the full backend suite separately.

Owner sign-off is still required for shared-runner availability, the read-only Atlas principal, protected CI variables, compute/storage budget, schedule activation, artifact retention settings and an actual isolated restore drill. Do not treat these instructions as evidence that production backup is enabled.

## 6. Independent overdue/failure signal

The [local backup watchdog](BACKUP_WATCHDOG.md) checks sanitized job/artifact observations, reports stale backups after 26h, failed uploads and unknown collector health, and dedupes alerts through a local fixture sink. Run its scheduler independently of the backup pipeline so a schedule that never runs can be detected. Its local tests do not establish live collector/notification delivery; owner activation remains pending. Keep the daily manual artifact check above until independent collection, notification delivery and watchdog heartbeat monitoring are demonstrated.
