# Local video poster repair (POSTERS)

Base: TOPICAV `30e01389`. No database, network, publication status or import metadata is changed.

## Pipeline and result

`scripts/prepare-sign-library.py` produces the original `hash-1.jpg` through
`hash-5.jpg` assets. Its `clarity` function samples frame indices at 15%, 32.5%,
50%, 67.5% and 85%; the image writer caps the long edge at 640 pixels without
upscaling and encodes JPEG quality 88. `transcode` separately creates MP4s with
imageio-ffmpeg. `backend/scripts/import-sign-library.ts` references these files;
it does not generate them. TOPICAV selects the first available frame 1–5.

The repair reuses the sampling and image writer on **existing managed MP4s**.
Original imports sampled the source before H.264 transcoding, so regenerated
pixels need not equal a lost original JPEG. Existing JPEGs and MP4s are preserved.
Source admission limits (160px minimum dimension, 0.4–20 seconds) remain enforced
for imports. Repair accepts already imported clips outside those limits, checks
positive metadata and requires all five samples to decode. Low resolution images
are not enlarged. There is no semantic/expert approval implied by poster creation.

Local store: `E:\WorkSpace\SignVoice\SignVoice\.runtime\sign-library-media`
(outside Git). Before: 3,956 MP4s, 19,319 JPEGs, **135 frameless videos**.
After: 3,956 MP4s, 19,997 JPEGs, **0 frameless videos**. Created **678 JPEGs**
across 136 videos: five for each of 135 frameless videos and three missing images
in one partial set. Total **17,381,025 bytes**. The first run wrote five images
then stopped on an existing source admission limit; the resumed run wrote 673.
`missing-frames.json` combines those two runs and lists every new file with bytes
and SHA-256. All 678 decode, with maximum edge 640; 23 retain a short edge below 160.

## Reproduce locally

From the feature checkout, use the installed AI venv (OpenCV and NumPy):

```powershell
& E:/WorkSpace/SignVoice/SignVoice/ai_service/.venv/Scripts/python.exe -I scripts/prepare-sign-library.py --only-missing --media E:/WorkSpace/SignVoice/SignVoice/.runtime/sign-library-media
& E:/WorkSpace/SignVoice/SignVoice/ai_service/.venv/Scripts/python.exe -I scripts/test_prepare_sign_library.py
```

An optional `--output <new-report-directory>` writes a per-run
`missing-frames.json`; use a fresh directory to preserve previous evidence.
Rerunning against the repaired store writes zero frames/bytes. The repair does
not need imageio-ffmpeg; that dependency is loaded only by video transcoding.

From `backend`, with the store mounted at this checkout's
`.runtime/sign-library-media`, run:

```powershell
node --require tsx/cjs scripts/verify-video-posters.ts
node scripts/test-isolated.cjs tests/learning-topic-media.test.ts tests/topic-cover-budget.test.ts tests/sign-media.test.ts
```

The verifier validates the manifest and calls the actual TOPICAV
`availableTopicImage` on **every local MP4 as a video-only entry**: 3,956/3,956
have covers. Therefore any published word/subtopic whose video belongs to this
local set has an available cover, even if it has no explicit image metadata.
This is an exhaustive local-store invariant, not a live catalog count: no live
DB was queried, and a published video absent from this store is outside this
evidence. Existing isolated integration tests cover catalog → JPEG GET and
publication withdrawal.

## Lead deployment (not performed by worker)

1. Integrate this commit after review, retaining TOPICAV. JPEG binaries are outside
   Git; a code-only deploy will not include them.
2. Read `missing-frames.json`. For each listed basename, copy that file from the
   local store above into the target backend's persistent `.runtime/sign-library-media`
   directory. Use the existing media deployment channel when authorized. Copy
   these exact 678 JPEGs, with no directory replacement, deletion, MP4 upload,
   database import or URL change. Existing matching files may be skipped only
   after their byte counts and SHA-256 match the manifest; investigate mismatches.
3. Check all 678 destination hashes/sizes against the manifest and run the offline
   verifier against the destination store. Restart backend processes after the
   files are installed: TOPICAV's synchronous image inventory is process cached.
4. After deployment authorization, verify a published video-only catalog cover
   and its JPEG GET on the target. Live publication status still controls access;
   poster creation grants no new publication permission. No CDN/Render/DB action
   was performed in this task.
