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
