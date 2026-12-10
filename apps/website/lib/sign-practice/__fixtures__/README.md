# Matcher contract and golden fixtures

`python-golden.json` contains the first two 32 x 134 real float32 reference
vectors from `camera-proto/reference-features.f32`, with distances calculated
by the original `probe.py:dtw_many` (NumPy). The normalization case uses eight
synthetic, fully observed frames stored as float64 little-endian landmarks;
the expected float32 vector comes from `probe.py:features`. Data is base64 to
keep the fixture small. No runtime Python, model, detector or network is needed.

`d1-packed.json` was produced by `scripts/extract-sign-templates.py` functions
`normalize`, `pack_features` and `pack_mask` on those same synthetic landmarks.
These functions were loaded with Python AST, without running extraction or
reading media. Both fixtures use the installed AI venv's NumPy.

## D1 adapter

The feature order is unchanged: 126 hand-shape coordinates (weight .15), four
shoulder-relative wrist coordinates (.65), two nose coordinates (.2), two hand
presence flags (.4). Schema: `signvoice-hands-pose-134-v1`, envelope version 1.

D1 stores only mask-valid int16 coordinates, gzip/base64 little-endian, with
`scale=1000` meaning **divide by 1000**. Its masks are packed LSB-first bitsets.
`adaptD1Template` expands this format to the synchronous matcher's arrays and
uses `scale=1/1000` meaning **multiply**. It uses `observedMask`, preserving the
absence of measurements that D1 filled across short gaps. Review supplies
anatomical dominant hand, static/dynamic classification and explicit approval;
extraction success alone remains unusable. Saturation and other QC flags block
use. Gzip decoding uses standard worker-compatible streams and bounded output.

Normalize the live clip with `{ frames: template.frames }` before matching:
D1 currently emits 32 frames; the standalone normalizer defaults to 48 and
supports up to 128. Raw slots must be anatomical left/right; missing hands are
`null`, nonfinite observations invalidate the clip. Mirror preview is CSS only.
Pixel-reflected input needs `correctMirror: true`; changing dominant hand also
needs `adaptDominantHand`, `targetDominantHand`, and the reviewed `allowMirror`.

Live resampling uses timestamps and preserves missing masks without filling
gaps or extrapolating. D1 crops its active span and interpolates short gaps;
the caller should capture/segment the active attempt before normalization.
Parity is exact within tolerance for fully observed, uniformly sampled inputs;
missing-data behavior deliberately differs from the spike's zero-filled data.

`dtwDistance` without `maxRun` is the bounded Python parity kernel. `matchSign`
always imposes a finite repetition limit and additional quality/phase gates.
Pass requires `.passed(threshold)`: there is no default pass threshold. Quality
defaults are named pilot settings, not calibrated product thresholds. Score
`exp(-distance / scoreScale)` is similarity, not a probability. Static signs
allow natural hold jitter; perfectly repeated feature frames are rejected.
No landmark-only check proves camera liveness or defeats replay.

Verification: website `npx tsc --noEmit`, `npx biome lint lib/sign-practice
app/sign-practice.test.ts`, `npm test`. No Next build is required.


## V51 real pixel replay

`reference-pixel-replay.json` contains anatomical landmarks obtained with the
shipped MediaPipe 0.10.32 GPU models from continuous playback of the same public
reference video as `ban-khoe-khong.json` (media ID in the fixture). Inference was
warmed with two real preview frames before playback; bitmaps used a 640-pixel
longest edge. Coordinates are rounded to six decimals. No learner recording is
included and no missing observations were invented.

The recording has detector misses at different indices from the CPU reference.
It reproduces a 75.6% similarity incorrectly rejected by exact-index quality
coverage (58.8%). Coverage now compares each required hand's observed amount
with the reference's observable amount (82.4% for this capture), while DTW still
penalizes missing evidence and motion/phase, FPS and long-gap gates remain active.
The test also removes every hand to verify that absent hands cannot be scored.


## V139 forgiving camera feedback (web / Flutter parity)

| Setting | Before | V139 | Why |
| --- | --- | --- | --- |
| Hand evidence for numeric feedback | 80%, both required hands, exact-index feature checks | >=50% of reference-observable evidence on at least one required hand | Independent detector misses should not suppress all feedback; an unrelated hand cannot satisfy it. |
| Short-gap repair | Missing observation penalty only | Linear interpolation / edge hold up to max(600 ms, 25% active duration); score remaining visible coordinates | Brief occlusion is recoverable; original masks still decide quality. |
| HAND_GAP diagnostic limit | 250 ms, FPS/reference-relative | Same diagnostic limit; soft confidence cap instead of veto | Preserve evidence for pass safety while giving a numeric score. |
| Missing phase / reversed endpoints | Hard reject at phase projection <0.6 / direction cosine <-0.2 | Same diagnostics; numeric feedback capped at 49/100 | Endpoint tests reject valid clipped / cyclic signs; retain conservative progression. |
| Missing second hand / incomplete feature evidence | UNSCORABLE | Score visible geometry, max 49/100 | No automatic pass on an unverified second hand. |
| Original-geometry confidence certificate | None | Original-mask calibrated similarity >=0.70 required for uncapped score; otherwise max49 | Initial soft-only candidates raised wrong-sign acceptance; this conservative certificate removed the extra false passes. Product pass bar remains unchanged. |
| Coverage confidence factor | None | 0.95 + 0.05 * coverage | At most 5% penalty; observed evidence is separate from filled coordinates. |
| Minimum samples | 6 | 4 (250 ms minimum unchanged) | Short natural signs / 8 FPS can have four useful observations; <6 remains capped at49. |
| End pause timeout | 600 ms | 900 ms | Avoid ending during a 0.6s tracking gap. |
| Effective window auto / short / long padding | 1000 / 0 / 2000 ms | 1500 / 500 / 2500 ms | Extra onset/ending margin. |
| Effective noncustom window maximum | 6000 ms | 7000 ms | Preserve longer signs; custom remains 2–8s. |
| DTW band / maxRun / score scale / speed calibration / FPS floor / motion floor | Existing V120 values | Unchanged | Preserve tempo tolerance and empty/idle protection. |

The numeric score is similarity, not recognition accuracy. Conservative caps can keep an incomplete attempt below the pass bar even though it now receives feedback. Use `node scripts/V139-evaluate.mjs <output.json>` and `V139-vectors.mjs` for the deterministic fixture replay. V139-additional-templates.json snapshots three deployed READY templates, so tests require no external manifest.

## G1 permanent-anatomy safety exception

V139 whole-hand detector gaps remain numeric feedback capped at 49/100. A hand
with observed palm evidence but a required finger coordinate absent for the entire
clip remains `HAND_COVERAGE` / unusable on both platforms; interpolation cannot
certify permanently missing anatomy. V141 pose coverage is optional by default;
an explicit `minPoseCoverage` override still enforces the absolute gate.

The historical V51 GPU pixel replay now scores 49/100 under the original-mask
confidence certificate, even with usable numeric feedback; the old 75.6% score
predates the V139/V141 matcher. Shared vector references execute the current web
implementation directly rather than using frozen pre-V139 scores.

## One-handed signs (CAMHAND)

`chao.json` is the packed D1 template of the one-handed "chào" (standing signer: right hand salutes at the forehead, left hand
hangs at the hip). `owner-chao-landmarks.json` holds anatomical MediaPipe landmarks (no pixels) of the project owner signing it
seated with the **left** hand while the right hand rests in view, extracted from a 2026-12-11 screen recording and cut by
`ActiveSpan`. `matcher.activeHandSlot` classifies templates from their data: a hand that never (at most one frame of 32) enters
signing space is incidental and ignored, in the template and in the attempt, and either hand may perform the sign
(`mirrorClip`). `scripts/report-one-hand-templates.mjs` lists the classification of a template store. Flutter parity vectors
(`test/camera_practice/fixtures/camscore-vectors.json`) are regenerated with `test/camera_practice/export_camscore_vectors.mjs`.
