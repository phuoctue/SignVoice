# Sign template extraction (D1, schema v1)

Implementation: preserve camera-proto's 32×134 feature order with missing masks,
write atomic hash checkpoints, verify 30 actual clips, then start the full run.
Only scripts/tests/docs belong in Git; generated data stays outside source.
No package installation, media writes, database access, commit or push is needed.
Models are pinned by SHA-256; MediaPipe must be 0.10.32.

## Run and resume (PowerShell)

```powershell
Set-Location E:\WorkSpace\SignVoice\SignVoice-learning
$python = 'E:\WorkSpace\SignVoice\SignVoice\ai_service\.venv\Scripts\python.exe'
& $python -I scripts/extract-sign-templates.py --workers 2
# Monitoring:
Get-Content E:\WorkSpace\SignVoice\camera-templates.log -Tail 3
Get-Content E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-templates\progress.json | ConvertFrom-Json
# Resume after the old process tree exits: repeat the extraction command above.
```

First run reads **public GET only** `/api/v1/dictionary` at localhost:3002 with
pagination/total-count checks and saves stripped `input.json`. Resume uses this
snapshot without needing a running API. Optional `--input path.json` accepts an
array of `{entryId,word,categoryName,mediaId,source,sourceNotes?}`; prototype rows
`{id,word,category,video,notes}` also work. Duplicate entry IDs are rejected;
multiple entries may share a video. `mediaId` is exactly 64 lowercase hex
characters. Only `<media-root>/<mediaId>.mp4` is opened, never downloaded.

Output defaults to `E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-templates`.
`--output` selects a separate smoke directory. Use `--limit 30` only with a new
smoke output. `--refresh-input` explicitly replaces the snapshot from the API or
`--input`; `--retry-failed` retries unchanged failures. Models/paths default to
the installed Hand task and camera-proto Pose Lite. Run from the repository with
`python -I`, never from the data directory.

### Isolated confidence retry

`--hand-confidence 0.2` explicitly sets hand detection, hand presence and tracking
confidence together; the default remains **0.5**. The value is stored in
`extractor.handConfidence` and participates in the extractor fingerprint, so
resume never reuses results from another confidence setting. Sampling, pose and
normalization remain unchanged. Lower confidence can produce false landmarks;
normalization success is not manual QC or calibration approval.

Use `--media-ids <id> [<id> ...]` with a saved local `--input` snapshot and a **new**
`--output` directory. IDs must be 64 lowercase hex characters and all must exist
in the input; aliases for selected videos are retained. Filtering occurs before
`--limit` and before the output snapshot is saved. No API is contacted with
`--input`. An existing output with a different input hash is rejected unless
`--refresh-input` is explicitly requested; do not refresh the original batch.

```powershell
# One extraction child; never run alongside another extraction batch.
& $python -I scripts/extract-sign-templates.py `
  --input E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-templates\input.json `
  --media-ids a1d5876442ddd0ddfd187df685270dfd3f5b969a518592be5d47000773972840 `
  --hand-confidence 0.2 --workers 1 `
  --output E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-templates-retry02
```

This writes only the selected snapshot, manifest, raw data and templates into the
new output. Keep all retry artifacts out of `deploy/sign-templates`; manually
inspect hand identity, landmarks and coverage before considering further review.

Detach with `Start-Process -WindowStyle Hidden`, absolute script path and
`-WorkingDirectory` set to the repository. Redirect stdout to
`E:\WorkSpace\SignVoice\camera-templates.log` and stderr to
`E:\WorkSpace\SignVoice\camera-templates.stderr.log`. Coordinator/workers set
BelowNormal priority, thread environment limits and OpenCV single threading.
`--workers 2` means at most **4 Python processes on Windows**: venv redirector,
coordinator, two extraction workers. Never start a concurrent second extraction.

```powershell
$run = Start-Process -FilePath $python -ArgumentList @('-I',
  'E:\WorkSpace\SignVoice\SignVoice-learning\scripts\extract-sign-templates.py',
  '--workers','2') -WorkingDirectory 'E:\WorkSpace\SignVoice\SignVoice-learning' `
  -WindowStyle Hidden -RedirectStandardOutput 'E:\WorkSpace\SignVoice\camera-templates.log' `
  -RedirectStandardError 'E:\WorkSpace\SignVoice\camera-templates.stderr.log' -PassThru
$run.PriorityClass = 'BelowNormal'
```

`progress.json.pid` is the actual coordinator, possibly different from the venv
launcher's PID. A heartbeat advances every 10 seconds while workers are busy.
`pendingMedia` includes in-flight work. `processedMedia` includes failures.
COMPLETED means batch ended, not QC passed. Exit 2 means recorded clip failures,
1 fatal setup/input error, 130 foreground interruption. A stale RUNNING heartbeat
does not prove liveness. A forced Windows stop must terminate the entire tree
(e.g. `taskkill /PID <coordinator-pid> /T /F`) and confirm exit before resume;
never stop by generic process name. Keep `.extract.lock`: OS locking releases on
exit, and the file's presence alone does not mean it is locked.

Every completion atomically checkpoints manifest/progress. Resume requires matching
source SHA-256, extractor fingerprint, template hash and raw hash. Missing/corrupt
artifacts or changed video/model/script/normalization/SDK invalidate the cache.
Unchanged FAILED results are remembered unless `--retry-failed` is supplied.
Orphaned artifacts after interruption are ignored/regenerated.

## Exact template wire format

One compact UTF-8 `<mediaId>.json`:

| Field | Contract |
|---|---|
| `version`, `featureSchema` | `1`, `"signvoice-hands-pose-134-v1"`. |
| `mediaId`, `sourceVideoSha256` | Filename stem; SHA-256 of actual MP4 bytes (different identities). |
| `frames`, `dimensions` | `32`, `134`, frame-major order. |
| `sourceFps` | Positive finite source container FPS. |
| `fps` | Effective resampled FPS: `31*1000/(activeSpanMs[1]-activeSpanMs[0])`. |
| `sampling` | `{targetFps:8,maxFrames:80,sampledFrames:N}`; uniform full-clip sampling before trimming. |
| `timestampsMs` | 32 finite source-relative timestamps interpolated on the selected sample-index grid. |
| `activeSpanMs` | Inclusive first/last samples with either hand after short-gap fill. |
| `features` | `{encoding:"gzip-base64-int16-le",scale:1000,count:K,data:"..."}`. |
| `mask` | `{encoding:"base64-bitset-lsb0",count:4288,data:"..."}`; 1 = usable, including short-gap interpolation. |
| `observedMask` | Same bitset format; 1 = dependencies directly detected; subset of `mask`. |
| `quality` | Fields and diagnostic flags below, no acceptance threshold. |
| `extractor` | Version/fingerprint/script SHA, SDK versions/model SHAs, CPU delegate, sampling/normalization constants. |
| `createdAt` | UTC ISO-8601 timestamp. |
| `allowMirror`, `calibrated` | Both false; later review/policy tasks own these decisions. |

**Decode:** Base64-decode mask; bit i is `(bytes[i>>3]>>(i&7))&1`. Base64-decode
and gunzip features, then read signed int16 little-endian. There are exactly
**K=popcount(mask)** integers, not 4288. Walk all 4288 positions and consume an
integer only for a set bit, dividing by **1000**. Missing positions consume no
integer and must remain missing/NaN in matcher memory, never zero. Each mask is
536 raw bytes; features are 2K bytes before gzip. Quantization uses NumPy nearest
ties-to-even rounding and int16 saturation; saturation adds a QC flag. Maximum
non-saturated quantization error is 0.0005. Python↔JS floating parity is checked
before quantization at 1e-5, not promised at 1e-5 after int16 quantization.

| Dimensions (zero-based) | Feature, weighted before quantization |
|---|---|
| 0..62 | Anatomical left hand, 21 points × XYZ in MediaPipe order. |
| 63..125 | Anatomical right hand, same order. |
| 126..129 | Left wrist XY then right wrist XY relative to shoulders. |
| 130..131 | Nose XY relative to shoulders. |
| 132..133 | Left/right hand presence ×0.4. Genuine absent detection is a known zero flag; resampling transitions can be fractional. |

Hand X/Z multiply by aspect; pose X multiplies by aspect. Shoulder anchor is
`(pose[11].xy+pose[12].xy)/2`, width is XY shoulder distance. Shoulders require
visibility >0.4 and width >0.08 after aspect correction; at least three good
shoulder samples and six hand samples after gap fill are required. Hand-local
XYZ subtract wrist, divide by `max(norm(point9-wrist),0.015)`, multiply by 0.15.
Wrist XY subtract anchor, divide by width, multiply by 0.65. Nose XY uses the
same body transform ×0.2 and visibility >0.4. No rotation/reflection/implicit hand
swap. Slots use closest visible pose wrist (15/16, visibility >0.4), SDK Left/Right
fallback; manual QC still needs to check slot identity.

Only gaps of at most two sampled frames between observations are linearly filled
for each complete hand and the shoulder transform. No extrapolation/long-gap fill.
Resampling uses 32 evenly spaced **sample indices** between first/last hand frames;
both bounding feature values must be finite or the output mask is 0. The observed
bit is 1 only when both bounding values and their normalization dependencies were
directly detected. Coordinates may be missing while presence flags are known.
Trimming is a hand-presence heuristic: visible resting hands may remain; this is
not a proven linguistic activity detector.

## Registry, raw data and QC

`manifest.json`: version/schema, timestamps, `inputSha256`, extractor, total entry/
media counts, `entries` array and `media` map keyed by media ID. Each entry retains
entry ID, word, category, source/attribution notes, media ID, status/reasons,
processed flag, source/template hashes and update time. Aliases remain distinct
entries sharing one media record. Successful media records add template/raw paths
and SHA-256s, fingerprint, quality, active span and wall time. Source comes from
explicit input/notes. Dataset.tgz→QIPEDC follows the 4362/4362 source-hash audit in
`E:\WorkSpace\SignVoice\DICT_AUDIT.md`; VieSign is explicit in notes. Remaining
sources are OTHER_OR_UNKNOWN, never implicitly QIPEDC.

`raw/<mediaId>.npz` (read `allow_pickle=False`): `hands` N×2×21×3, `pose` N×33×4
(XYZ+visibility), `timestamps` N, source `frame_ids` N, scalar `aspect`, boolean
`hand_mask` N×2×21 and `pose_mask` N×33. Missing raw coordinates remain NaN.
Raw data/registry are local batch files; backend publication must explicitly
whitelist PUBLISHED-linked template hashes. This task adds no HTTP route.

Statuses: READY | NEEDS_REVIEW | FAILED. The extractor **never grants READY**.
Success means NEEDS_REVIEW + MANUAL_QC_REQUIRED + UNCALIBRATED_POLICY. Pending
entries use NEEDS_REVIEW + PENDING_EXTRACTION with `processed:false`; consumers
must reject them. FAILED contains a reason (SOURCE_MISSING, INVALID_VIDEO,
NO_USABLE_HANDS, NO_USABLE_POSE, etc.) and no template link. Stale files cannot
make a FAILED record usable. Source bounds: 512 MiB, 0.1–60 s, FPS 1–240.

Quality fields: `handCoverage` = fraction of all sampled frames with any observed
hand; `poseCoverage` = usable shoulders; `activeFrames` = count of samples with
any observed hand before gap fill; `sampledFrames`, `validFeatureCoverage`,
`observedFeatureCoverage`, `quantizationClippedValues`, `qcFlags`. Extra flags:
LOW_HAND_COVERAGE (<0.6), LOW_POSE_COVERAGE (<0.8), MISSING_ACTIVE_HAND_SAMPLES,
MISSING_ACTIVE_POSE_SAMPLES, HAND_NEAR_FRAME_EDGE (any XY within 0.01 of an edge),
INCOMPLETE_VIDEO_DECODE, FEATURE_INT16_SATURATION. These are diagnostics, not
validated learner thresholds. Manual QC must check meaning/variant, identity,
multiple people, occlusion/subtitles, boundaries, facial requirements, static/
dynamic type, rights and attribution. One-pose extraction **does not detect two
signers**. Mandatory learning gates must reject unreviewed/uncalibrated templates.

## Checks

```powershell
& $python -I scripts/test_extract_sign_templates.py
node --check scripts/verify-sign-template-parity.mjs
$golden = 'E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-templates-golden30'
& $python -I scripts/verify-sign-templates.py prepare --prototype E:\WorkSpace\SignVoice\camera-proto --output $golden
& $python -I scripts/extract-sign-templates.py --output $golden --workers 2
& $python -I scripts/verify-sign-templates.py verify --prototype E:\WorkSpace\SignVoice\camera-proto --output $golden
# Repeat extraction: expect 30 skipped, zero completedThisRun, unchanged artifacts.
& $python -I scripts/extract-sign-templates.py --output $golden --workers 2
```

The 30 clips are the first 30 of the prototype's seeded selection, without
substitution. Verify compares newly extracted raw output with prototype raw,
valid feature dimensions, quantization error, an independent Node gzip/mask
decoder, and Python↔prototype-JS DTW. Reports: `golden-report.json` and
`golden-js-report.json` in smoke output. Same-clip regression is not independent
signer or semantic QC evidence; D0/D9 still own calibration.
