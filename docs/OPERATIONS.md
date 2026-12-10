# SignVoice production operations

## Camera lesson gate

`CAMERA_GATE_ENABLED` defaults to `false`; only the exact value `true` enables sequential
camera gating and camera prerequisites on new remembered words. Keep it off until owner-approved
template calibration and client rollout. Roll back with `false` and restart; recorded evidence stays.
`CAMERA_SCORE_THRESHOLD` (default `0.82`) and `CAMERA_QUALITY_THRESHOLD` (default `0.8`) are
finite numbers in `[0,1]`; missing/invalid settings use these defaults. These defaults are provisional,
not a measured accuracy guarantee. `CAMERA_SCORER_VERSION` defaults to `landmark-dtw-v2` (v1 = before the CAMHAND one-handed scorer; any env value pinned to v1 must be changed together with the clients)
and must match clients (1–64 ASCII letters, digits, `.`, `_`, `:`, `-`).
Read `GET /api/v1/learning/camera-policy` after restart to verify effective values; it requires auth.
The backend computes pass from both thresholds, without trusting the client's outcome.
Scores are still supplied by the client; this records on-device evidence, not attested video verification.
An explicit bypass unlocks the step without camera pass or automatic memory promotion; independent
practice remains required. Existing remembered/review words retain access. No camera images,
video or landmarks are accepted or logged. Reset, account deletion and guest discard remove camera
progress and receipts through the existing owner-scoped cleanup. Rate limit is 60 submissions/minute
per account per process; configure a shared store separately before scaling to multiple replicas.

For future deployments, see the cloud migration design in the Lead worktree at
`.agents/tasks/CLOUD-MIGRATION-DESIGN/design.md`.

### Explicit camera exemptions and unavailable templates

Dictionary and learning words expose additive `cameraExempt: boolean` while retaining nullable
`signTemplate`. Only the six owner-approved head/face/body gesture videos in
`backend/src/services/camera-exemption.ts` are exempt (bất động, cười nhếch mép, đứng nghiêm,
gật gù, hắt hơi, lắc đầu). Match the exact mediaId from `/sign-media/<mediaId>.mp4`, including
old origins; spelling and database IDs are not authority. Changing a video removes its exemption
unless the new mediaId is reviewed and added to the list. No environment switch or DB migration.
The same helper applies to full-topic lesson ordering, attempt access and every promotion guard.
Exemption satisfies only the camera prerequisite; it writes neither PASS nor BYPASS evidence and
independent practice still decides promotion. Clients show “Từ này không cần luyện bằng camera tay.”
without a camera or NO_TEMPLATE prompt. Non-exempt null templates retain the explicit bypass lane.
With the gate off, missing templates show neutral copy and require no bypass for Next/Practice.

PASS/FAIL scoring must reference an available server template from the same registry/status/file/hash
check used for the DTO (`signTemplateForVideo`), and match its version exactly. Missing, FAILED,
corrupt or disallowed templates return `409 CAMERA_TEMPLATE_UNAVAILABLE`; a mismatched version
returns `409 CAMERA_TEMPLATE_MISMATCH`. Neither writes progress or a receipt. BYPASS (including
NO_TEMPLATE with version `none`) stays accepted under the existing lesson/access guards. Exact
idempotent replays still return their original receipt even if a template was later withdrawn.
`CAMERA_TEMPLATE_STATUSES` continues to default to READY: a package containing only NEEDS_REVIEW
is unavailable by default; no allowlist broadening is part of this change.

## Guest v1 environment additions

The production environment adds these keys by name: `SESSION_CHAIN_MODE`,
`SESSION_CHAIN_CONTROL_DB`, `SESSION_CHAIN_CONTROL_COLLECTION`,
`GUEST_LEDGER_DIRECTORY`, `GUEST_LEDGER_HMAC_KEY` and `GUEST_CLEANUP_ENABLED`.
Keep the ledger and owner key outside the repository and backup directory with owner-only ACLs.
Reuse the saved owner key across restarts; never print it or pass it in command arguments.
Cleanup, legacy-retention activation and strict session-chain transitions require separate owner approval.

## Refresh grace window and TRUST_PROXY

`/auth/refresh` replays a just-rotated token for 10 s, at most twice, only to the same User-Agent and the same
IPv4 /24 (IPv6 /64) as `req.ip`. `TRUST_PROXY` must equal the real number of proxy hops (or the exact proxy
addresses): a larger value lets a client choose its own `X-Forwarded-For` address and widens that network check,
and the auth rate limits depend on the same value. Re-check it whenever the proxy chain changes.

## Health and acceptance

```powershell
Invoke-RestMethod https://signvoice.id.vn/health/ready
Invoke-RestMethod https://signvoice.id.vn/sign-ai/health
```

Require HTTP 200 and successful readiness/AI responses; open the public UI too.
Anonymous `/api/v1/auth/me` should return 401, not a cached authenticated response.
For a release, use dedicated QA identities for HTTPS login/refresh/logout-all:
revoked access and refresh credentials must fail with 401; check OAuth redirects
use `https://signvoice.id.vn`. Observe for 30 minutes after reopening.
Inspect API and AI logs. Share only sanitized status, hashes and timestamps.

## Backup, freshness and restore

- Scripts: `C:/Users/Phuoc Tue/SignVoice-ops/backup-scripts`.
- Scheduled task **SignVoice Daily DB Backup**: daily at **03:00 local**,
  Interactive/current user, no stored password; the owner must be logged on.
  Catch-up is enabled, but execution and failures still need operator checks.
- Encrypted daily dumps: `C:/Users/Phuoc Tue/SignVoice-ops/backups/daily`.
  Retention keeps the union of 7 daily, 4 Sunday and 3 first-of-month successful
  backups; unowned/failed directories are preserved and can increase disk use.
- Check task Last Run Result/history and `SignVoice-ops/evidence/daily-backup.log`,
  `LAST-FAILED` and `LAST-SUCCESS`. Run the read-only freshness check:

```powershell
powershell.exe -NoProfile -File 'C:/Users/Phuoc Tue/SignVoice-ops/backup-scripts/check-backup-freshness.ps1'
```

`FRESH`/exit 0 means the success marker is at most 26 hours old; `STALE`/exit 1
includes missing/invalid markers. This is **not** an automatic alert or proof of
restorability. Investigate stale/failure state; an owner can rerun the reviewed
`run-daily-backup.ps1 -NoPrune` manually and confirm success/freshness afterward.
Keep an encrypted off-machine copy and offline keys separately; these are owner
actions, not guaranteed by the scheduled task.

For a restore drill, use `drill-daily-backup.ps1`: it invokes `restore.ps1` against
a disposable mongod bound only to `127.0.0.1`, verifies archive SHA256/HMAC and
compares all collection counts with the manifest. Prior drill: 26 collections,
5,186 documents matched; independent source content/index equivalence was not
proved. Keep drills on loopback; do not pass `-AllowRemoteTarget` or `-ApproveDrop`
for routine drills. A real production restore needs a separate reviewed plan.

## Synthetic guests and cleanup

Each cleanup summary includes `runId`, `startedAt` and `endedAt` (UTC wall clock); candidate failures include only that run ID, user ID, error name and MongoDB error code, never error messages or stacks. A driver operation deadline or server `MaxTimeMSExpired` (code 50) reports `stopped` with an incomplete backlog census rather than a candidate failure; an interrupted candidate keeps the previous cursor for retry. Each stopped run emits `Guest cleanup ALERT: run stopped` with only `runId`, `considered` and `deleted`, so operators can monitor repeated stops. The 30-second budget and certified-drain requirement still apply.

`GUEST_SYNTHETIC_REGISTRY_FILE` is an absolute JSON file path, loaded into a new snapshot at each enabled cleanup run (unset means no exemptions). Production value: `C:/Users/Phuoc Tue/SignVoice-ops/kplus-s/registry.json`. The format is an array of `{ "alias": "G-QA", "kind": "guest", "userId": "0123456789abcdef01234567", "status": "active" }`, or the existing K+S envelope `{ "accounts": [ ... ] }`. All four fields are required strings; kind is `guest` or `permanent`, and userId is 24 hexadecimal characters. Extra fields/metadata are ignored and never logged. Only `guest` entries with status exactly `active` qualify.

An invalid, unreadable, missing, relative-path or oversized (>64 KB) configured file aborts the entire run **before any deletion or media retry**, emits a sanitized ALERT and reports failure; it never falls back to an empty registry. An active registered guest is exempt from cleanup while durable `T_s` is absent or server time is strictly before `T_s+30m`; at and after that boundary it follows ordinary cleanup eligibility. Access/trial/deadline checks remain unchanged. Run summaries count `syntheticExempt`; dry-run reports use category `synthetic_exempt`, without a new lifecycle event.

An explicitly empty registry path is invalid. If the loaded registry contains any active guest, cleanup and dry-run validate and snapshot `T_s` before any writes; a failed control read aborts the whole run with zero deletions and sanitized reason `SYNTHETIC_TRANSITION_UNAVAILABLE` (registry failures use `SYNTHETIC_REGISTRY_INVALID`). Control errors never mean "not exempt".

The dry-run CLI accepts `--synthetic-registry '<absolute-path>'` (or the same environment variable) and uses the same loader/evaluator. Supply the existing nonsecret `SESSION_CHAIN_MODE` and `SESSION_CHAIN_CONTROL_*` settings for the target's control namespace (plus the accepted transition identity/policy settings in enforcement mode); for a DB copy, point only at its copied control namespace. No application `.env` is loaded by the operator script. Using the protected prompt helper below, from `backend/`:

```powershell
Invoke-GuestOp scripts/guest-cleanup-dry-run.ts @('--synthetic-registry','C:/Users/Phuoc Tue/SignVoice-ops/kplus-s/registry.json')
# A remote authenticated COPY also requires --allow-copy matching its copy_* database.
```

### Recover a stale guest cleanup lease

From `backend/`, use the protected `Invoke-GuestOp` helper below and inspect the
control row with the authenticated read in restore step 4.

1. Pause cleanup using the observed version. If it is already paused, use its
   current version. A held lease prevents drain certification, so omit
   `--wait-drain` for this pause.

   ```powershell
   Invoke-GuestOp scripts/guest-cleanup-control.ts @('pause','--expected-version','<version>','--reason','stale lease investigation','--operator','<alias>')
   ```

2. Certify that the recorded lease holder's process and transactions have exited.
   On the holder's machine, verify that no backend Node process from an older
   start is still running, including scheduled jobs, or verify
   that the machine restarted after that process started. Lease expiry alone
   cannot certify process exit. Keep cleanup paused if you cannot certify exit.
3. Read the control again. Use the observed paused version and exact lease holder.
   The command requires the lease to have expired more than five minutes ago by
   database server time. Record the process-exit evidence in the audit reason.

   ```powershell
   Invoke-GuestOp scripts/guest-cleanup-control.ts @('clear-stale-lease','--expected-version','<paused-version>','--holder','<certified-dead-holder>','--reason','<process-exit evidence>','--operator','<alias>')
   ```

4. After a successful clear, resume using its returned version. If the command
   refuses, keep cleanup paused and inspect the control and lease before retrying.

   ```powershell
   Invoke-GuestOp scripts/guest-cleanup-control.ts @('resume','--expected-version','<cleared-version>','--reason','stale lease cleared','--operator','<alias>')
   ```

## Guest data after a DB restore (manual, v1)

Recovery checklist for an owner-approved restore, **after this v1 code is released**; not permission to execute on production. Rehearse on a disposable loopback copy first. Use a protected operator terminal, outside transcripts, from `backend/`. No reconciliation tool is supplied. URI/HMAC secrets enter only a hidden prompt and the child's stdin:

```powershell
function Invoke-GuestOp([string]$Entry, [string[]]$CliArgs) {
  $secret = Read-Host 'Explicit operator DB URI (or ledger HMAC for verification)' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try {
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) | node node_modules/tsx/dist/cli.mjs $Entry @CliArgs
    if ($LASTEXITCODE -ne 0) { throw 'Operation incomplete; keep ingress closed' }
  } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
```

1. **Close ingress, stop/fence every API/AI writer, job and ledger exporter, including old hosts.** Record backup UTC, its expiry, and certified last possible write time R. Once the DB is reachable, read the control version with the authenticated shell below and pause/drain (use `0` only for a missing control):

   ```powershell
   Invoke-GuestOp scripts/guest-cleanup-control.ts @('pause','--expected-version','<version>','--reason','restore','--operator','<alias>','--wait-drain')
   ```

   If a stale holder blocks certification, follow steps 2 and 3 in [Recover a stale guest cleanup lease](#recover-a-stale-guest-cleanup-lease) while all writers remain fenced. Repeat pause/drain using the version returned by `clear-stale-lease` and keep cleanup paused until step 5 authorizes resume. Re-pause the restored control after loading the backup because its state and lease can roll back.

2. **Invalidate ALL restored session authority before reopening**, preserving session rows, epochs and chain tombstones. Require `revoked` output and zero remaining ACTIVE rows; repeat after any subsequent restore:

   ```powershell
   Invoke-GuestOp scripts/guest-restore-invalidate-sessions.ts @('--confirm','--writers-stopped')
   $env:GUEST_GRANTS_PAUSED = 'true'
   ```

   Set `GUEST_GRANTS_PAUSED=true` in **every instance's authoritative launch configuration** before starting it. Keep it set for at least 24 hours after the **actual** reopening UTC, even if the process restarts. It blocks all fresh identities and replacements; known per-device cooldowns still apply later. No automatic timer clears it. Only after that recorded UTC+24h may the owner clear it (`$env:GUEST_GRANTS_PAUSED='false'`, update the same launch configuration, restart all instances through the approved release procedure). A shell variable does not change an already running process.

3. **Verify the external ledger outside the restored DB/dumps.** Fence old exporters and retain originals/checkpoints/locks as evidence. Use protected working copies; substitute the copy directory and stream UUID below. This existing verifier checks sequence, hash chain and HMAC and rebuilds the working checkpoint; enter the HMAC at the hidden prompt:

   ```powershell
   $verify = @'
   (async () => {
     const {readOperatorUri} = require('./scripts/guest-cleanup-operator');
     const {verifyGuestLedger} = require('./src/services/guest-ledger-file.service');
     console.log(JSON.stringify(await verifyGuestLedger('C:/approved-ledger-audit', await readOperatorUri(), '<stream-uuid>')));
   })().catch(() => { console.error('Ledger verification failed; stay closed'); process.exitCode=1; });
   '@
   Invoke-GuestOp '-e' @($verify)
   ```

   Record verified coverage watermark W, sequence/hash and file SHA256. Verify every relevant stream; highest event timestamp is not coverage. Events after W may be lost. If there is a gap, hold every guest granted within seven days before the backup UTC, plus unknown-date and synthetic guests, until resolved. If verified lifecycle coverage starts after the backup, or no W is verified, hold **all** restored guests. Also include any broader cohort required by W−7d (use the earlier of backup UTC and W as the seven-day anchor). Do not infer a lost conversion from guest content.

4. **Replay the verified post-backup evidence manually, in sequence.** Use the existing Node/tsx dependencies and authenticated connection helper. This wrapper initially reads the control version; replace that one statement with **one reviewed operation** below per invocation, supplying the URI at the hidden prompt:

   ```powershell
   $manual = @'
   (async () => {
     const {operatorDatabase,readOperatorUri}=require('./scripts/guest-cleanup-operator');
     const {ObjectId}=require('mongoose').mongo;
     const {client,db}=await operatorDatabase(await readOperatorUri());
     try { console.log(JSON.stringify(await db.collection('guest_cleanup_control').findOne({_id:'guest-cleanup'}))); }
     finally { await client.close(); }
   })().catch(() => { console.error('Manual operation incomplete; stay closed'); process.exitCode=1; });
   '@
   Invoke-GuestOp '-e' @($manual)
   ```

   ```javascript
   // If absent after restore, reinsert the ORIGINAL activation receipt; never restart its seven-day clock:
   await db.collection('guest_retention_activation').insertOne({_id:'legacy-retention',activatedAt:new Date('<original-official-activation>')},{writeConcern:{w:'majority',j:true}});
   // For each verified CONVERTED event whose sameUserId is restored as a guest:
   await db.collection('users').updateOne({_id:new ObjectId('<sameUserId>'),isGuest:true},{$set:{status:'SUSPENDED'}},{writeConcern:{w:'majority',j:true}});
   // Apply the same SUSPENDED hold to every uncertain ID from step 3; keep an external ID/reason/backup-expiry manifest.
   // For each verified GRANTED event (substitute its payload, never a device/install key):
   await db.collection('guest_trials').updateOne({deviceHash:'<deviceHash>'},{$max:{startedAt:new Date('<lastGrantedAt>')},$set:{legacyFallbackDisabledAt:new Date()},$setOnInsert:{lastGrantRequestHash:'<requestHash>'}},{upsert:true,writeConcern:{w:'majority',j:true}});
   // Fence sequence reuse: AFTER all old exporters are stopped, choose a fresh UUID for this recovery.
   await db.collection('guest_lifecycle_counter').updateOne({_id:'lifecycle'},{$set:{streamEpoch:'<new-stream-uuid>',sequence:0,activatedAt:new Date(),exportedSequence:0},$unset:{exportedHash:'',coveredAt:'',lastBarrierAt:'',lastBarrierSequence:''}},{writeConcern:{w:'majority',j:true}});
   ```

   Keep cleanup paused and ingress closed while **any** hold remains: SUSPENDED denies authentication but does not by itself exclude a row from cleanup. Missing original activation evidence also holds the unknown legacy cohort; do not run the activation command again to give it seven more days. Preserve actual permanent users; a restored guest with a known conversion needs manual enrollment recovery, not guest deletion. Resolve every held row before reopening, or delete only at the owner's explicit recovery decision, always before its containing backup expires (RS3). Record decisions externally; never keep an unresolved cohort indefinitely. Keep old stream outbox rows/evidence; never restart an old stream against a rolled-back counter.

   For a verified DISCARDED/EXPIRED_CLEANED ID still present as an unconverted guest (or an owner-approved terminal deletion), use the **same locked deletion primitive**, one reviewed ID at a time. Set an empty disposable configuration file to avoid loading application secrets; this command does not use production config defaults:

   ```powershell
   $recoveryConfig = New-TemporaryFile
   $priorEnvFile = $env:SIGNVOICE_ENV_FILE
   $env:SIGNVOICE_ENV_FILE = $recoveryConfig.FullName
   $deleteKnown = @'
   (async () => {
     const m=require('mongoose'); m.set('autoCreate',false); m.set('autoIndex',false);
     const {operatorDatabase,readOperatorUri}=require('./scripts/guest-cleanup-operator');
     const {client}=await operatorDatabase(await readOperatorUri()); m.connection.setClient(client);
     try {
       const {User}=require('./src/models/User.model');
       const {deleteGuestOwnedData,guestDataVersionFilter}=require('./src/services/guest-data.service');
       const {sessionEpoch,userEpochFilter}=require('./src/services/session-fence.service');
       const {ensureGuestOutbox,appendGuestEvent}=require('./src/services/guest-lifecycle-outbox.service');
       await ensureGuestOutbox();
       await m.connection.transaction(async s => {
         const u=await User.findById('<reviewed-guestUserId>').select('+dataVersion +sessionRevocationEpoch +guestTrialId +guestGrantedAt').session(s);
         if (!u) return; if (!u.isGuest || u.guestConvertedAt) throw new Error('Permanent/converted: stop');
         const v=u.dataVersion, epoch=sessionEpoch(u.sessionRevocationEpoch);
         if (!Number.isSafeInteger(v) || v<0 || v>=Number.MAX_SAFE_INTEGER) throw new Error('Invalid version');
         const locked=await User.updateOne({_id:u._id,isGuest:true,guestConvertedAt:{$exists:false},...guestDataVersionFilter(v),...userEpochFilter(epoch)},{$inc:{dataVersion:1}},{session:s});
         if (!locked.matchedCount) throw new Error('Changed: stop');
         await deleteGuestOwnedData(u,v,epoch,s);
         await appendGuestEvent('DISCARDED',{guestUserId:String(u._id),guestGrantedAt:u.guestGrantedAt?.toISOString()??null,dataVersion:v,committedAt:new Date().toISOString()},s);
       },{writeConcern:{w:'majority',j:true},timeoutMS:30000});
       await require('./src/services/guest-media-cleanup.service').retryGuestMediaCleanup('<reviewed-guestUserId>');
     } finally { await m.disconnect(); }
   })().catch(() => { console.error('Replay incomplete; stay closed'); process.exitCode=1; });
   '@
   try { Invoke-GuestOp '-e' @($deleteKnown) }
   finally { Remove-Item -LiteralPath $recoveryConfig.FullName; $env:SIGNVOICE_ENV_FILE = $priorEnvFile }
   ```

5. **Dry-run and record counts/list before resuming cleanup.** Resolve holds first; authenticate probes must show old access/refresh credentials rejected, unaffected permanent accounts able to log in afresh, expired/private data denied, and fresh guest grants returning 503. Require owner approval of the recovered cohort and list/counts, a new externally exported/verified stream, and a configured off-machine ledger sink before reopening. Resume with current CAS version only when those gates pass:

   ```powershell
   Invoke-GuestOp scripts/guest-cleanup-dry-run.ts @() # explicit loopback target; zero writes
   # For an explicitly named authenticated remote COPY only:
   Invoke-GuestOp scripts/guest-cleanup-dry-run.ts @('--allow-copy','copy_<approved-name>')
   Invoke-GuestOp scripts/guest-cleanup-control.ts @('resume','--expected-version','<version>','--reason','recovery-approved','--operator','<alias>')
   ```

6. **Torn ledger tail (R2-S2): never edit the signed prefix to make verification pass.** With exporters fenced, preserve the entire original JSONL, checkpoint and SHA256. In a new protected audit directory, copy the signed checkpoint and **exactly** its `checkpoint.offset` bytes into `<stream-uuid>.jsonl`; save all remaining bytes separately for audit. Verify that prefix using step 3 and require the returned sequence/hash to equal the copied signed checkpoint. Only after that succeeds and the owner approves may the operator truncate the original at that exact offset, flush it and re-run the verifier on the resulting copy; otherwise stay closed. Exact byte operations (Node REPL, paths/offset from the approved checkpoint; originals are backed up first):

   ```javascript
   const fs=require('node:fs'), file='C:/approved-ledger/<stream-uuid>.jsonl', audit='C:/approved-ledger-audit';
   const saved=JSON.parse(fs.readFileSync('C:/approved-ledger/<stream-uuid>.checkpoint.json','utf8')).checkpoint;
   const bytes=fs.readFileSync(file); // shortcut: copy must fit RAM; use a reviewed streaming copy for larger ledgers
   if (!Number.isSafeInteger(saved.offset)||saved.offset<0||saved.offset>bytes.length) throw new Error('Invalid offset');
   fs.writeFileSync(audit+'/<stream-uuid>.jsonl',bytes.subarray(0,saved.offset),{flag:'wx'});
   fs.writeFileSync(audit+'/removed-tail.bin',bytes.subarray(saved.offset),{flag:'wx'});
   fs.copyFileSync('C:/approved-ledger/<stream-uuid>.checkpoint.json',audit+'/<stream-uuid>.checkpoint.json',fs.constants.COPYFILE_EXCL);
   // STOP: run step 3 on this audit directory, compare its sequence/hash to saved, and obtain approval.
   // Only THEN, in the same fenced recovery, using the same verified saved.offset:
   const fd=fs.openSync(file,'r+'); try { fs.ftruncateSync(fd,saved.offset); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
   ```

Users without a valid credential cannot receive the legacy retention notice; do not claim universal notification. Live logical deletion and media retries do not erase backup copies. Events beyond the last verified watermark remain an honest recovery-loss limit; missing verification, unresolved holds, an unproved writer stop, or a failed session fence keeps the service closed.

## Guest ledger lock recovery

If a machine rename or container recreation changes the hostname, the backend treats the old lock as foreign-host, and the operator must verify that no backend Node process is running before archiving the lock as `.guest-ledger.lock.stale-<UTC>-<random>`.

The ledger automatically archives a parseable lock only when its hostname matches this machine and the OS reports its PID absent (`ESRCH`); live or reused PIDs, foreign hosts and unreadable/legacy locks fail closed. For an empty, unparsable or legacy `.guest-ledger.lock`, first verify that **no backend Node process is running from the checkout**, including scheduled jobs, then rename it to `.guest-ledger.lock.stale-<UTC>-<random>` in the same directory; never delete it. Preserve existing `.stale-*` evidence. A crash during takeover may leave an audit-path reservation and the original lock: after the same process check, archive the original under a fresh name before restarting. SIGINT/SIGTERM already stop the exporter and release its owned lock through the server shutdown path; a hard kill relies on dead-owner recovery.

## Incidents and rollback

1. Suspend public ingress for auth/revocation failures, 5xx spikes or
   `PROXY_CLIENT_IP_UNAVAILABLE`. Preserve sanitized evidence and notify the owner.
2. Check readiness, database connectivity, backup freshness and the expected
   release and configuration. Do not print secrets.
3. Verify recovery before reopening ingress, then repeat external smoke checks.
4. **Never revert to old database data after writes or revocations**, including
   smoke writes before reopening: this can resurrect sessions/epochs. Roll forward
   on the current cluster; any recovery from a verified current-cluster backup
   requires explicit handling of lost writes/revocations in the recovery plan.

## Secrets location map (paths only; never paste contents)

- `C:/Users/Phuoc Tue/SignVoice-ops/owner-keys/passphrase.key`
- `C:/Users/Phuoc Tue/SignVoice-ops/owner-keys/mac.key`

Source records: Lead task folders `SEC-CLOUDFLARE-TUNNEL/plan.md` (GO-LIVE), `SEC-DB-CLUSTER-MOVE/{plan,final-checklist}.md`, `SEC-DB-DAILY-BACKUP/report.md` and `SEC-LOGOUT-ALL-DEPLOY-PLAN/release-record.md`.
Earlier draft/paused states are superseded by go-live and the installed scheduler definition.

## Camera reference templates (D3)

`CAMERA_TEMPLATE_DIR` selects the local D1 output directory (default:
repository `.runtime/sign-templates`; image: `/app/.runtime/sign-templates`).
The extractor currently writes to the separate SignVoice runtime directory;
set an absolute path explicitly when using that output locally. The backend
only reads this directory; it must not be a static web root or contain learner data.
`CAMERA_TEMPLATE_STATUSES` defaults to `READY`. The owner may use
`READY,NEEDS_REVIEW` for a pilot; pending (`processed:false`) and `FAILED` are
always rejected. Unsupported nonempty values allow no templates. This does not
enable the camera gate or establish calibration; keep D4 rollout requirements.

Deploy `manifest.json` and `<mediaId>.json` together after extraction/QC. Optional
`<mediaId>.json.gz` must decode to the SHA-256 in the manifest. Raw `.npz`, input,
progress and checkpoint files are not public assets. Manifest cache invalidates
on file metadata changes; replace it atomically as D1 does. Template cache is
bounded to 128 entries and verifies SHA-256, schema version and media ID.

Learning topic items and public dictionary DTOs add nullable `signTemplate`:
`{status,url,version}`, where URL is `/sign-media/tpl/<mediaId>.json` and version
is the string schema version (`"1"`). Camera policy adds `allowedTemplateStatuses`.
Every template HTTP request checks a current PUBLISHED video reference, including
conditional requests. Responses are JSON, vary by Accept-Encoding and have a
version/representation ETag plus `public, max-age=86400, must-revalidate`.
Already downloaded/cached templates may remain usable for the one-day freshness
window after withdrawal; server requests return 404 immediately after withdrawal.
Docker packaging belongs on `deploy/render-test`, where the deployment Dockerfile
and deployment guide live; the D3 handoff report contains the asset COPY instructions.

## Runbook owner V68–V95 (bổ sung V97, 03/12/2026)

Hướng dẫn vận hành tiếng Việt, inventory tên env, Atlas indexes/rollback, LM Studio + Workers AI,
eval model thật, reviewer/promote, Render test/main, APK và smoke 10 phút nằm tại
[OWNER_RUNBOOK_V68.md](active/OWNER_RUNBOOK_V68.md). V97 chỉ cập nhật docs; các bước live chưa chạy.

**Đính chính cấu hình camera cho HEAD 3a503768:** phần “Camera lesson gate” phía trên là lịch sử.
Source hiện tại bật gate trừ literal `CAMERA_GATE_ENABLED=false`; ngưỡng đọc từ
`CAMERA_PASS_SCORE` (mặc định 0.5), quality mặc định 0.8; không còn đọc tên
`CAMERA_SCORE_THRESHOLD`. Sau deploy xác minh `/api/v1/learning/camera-policy` bằng tài khoản QA.
Không coi mặc định/ngưỡng là kết quả hiệu chuẩn thực tế.

Deployment Docker/launcher trên `deploy/render-test` chỉ nhận Atlas test; không đổi URI của image
này sang DB main. `/sign-ai/health` 503 là dự kiến khi Python proxy test bị tắt và không kiểm tra
chuỗi AI learning text. APK release hiện vẫn ký debug; cần task production signing riêng trước public release.
