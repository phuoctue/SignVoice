# Y2 palm orientation experiment — offline only

Retain weight **0.5 for further offline qualification**, pending real learner data;
no proposal to ship. Matrix impostors fall 33/107 (30.84%, 1.67 percentage points),
with both original owner clips and all 80 noise variants preserved.

| Weight | Impostors /1978 | Diagonal /45 | 300 chào /300 | 300 bạn khỏe không /300 | Full chào /3591 | Full bạn khỏe không /3591 | Noise chào /40 | Noise bạn khỏe không /40 | Originals /2 | Rest /4908 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | 107 | 21 | 34 | 16 | 322 | 203 | 40 | 40 | 2 | 0 |
| 0.25 | 107 | 21 | 34 | 16 | 322 | 203 | 40 | 40 | 2 | 0 |
| 0.5 | 74 | 21 | 28 | 11 | 259 | 136 | 40 | 40 | 2 | 0 |
| 1 | 37 | 21 | 4 | 3 | 45 | 14 | 15 | 20 | 0 | 0 |
| 2 | 11 | 21 | 1 | 0 | 6 | 0 | 0 | 0 | 0 | 0 |

At 0.5, full lookalikes fall by 63 chào and 67 bạn khỏe không (1.75 and
1.87 percentage points). Reject weights 1 and 2: owner regressions. Weight
0.25 has no effect. Rest/frozen delta is zero for every weight.

Descriptor: signed normalized cross product wrist→index MCP × wrist→pinky MCP,
averaged across observed frames per hand; RMS across jointly observed dimensions.
Degenerate triangles remain missing. No baseline accepted matrix pair lacked
enough palm evidence. Temporal averaging can hide rotations and phase differences;
normalized MediaPipe z and foreshortening are not physical palm orientation truth.

## Reproduction and interpretation

Run from repository root, Node 24, with the X2 manifest directory read only:

```powershell
node apps/website/scripts/camera-feature-experiments.mjs --manifest E:/WorkSpace/SignVoice/SignVoice/.runtime/sign-templates --output E:/WorkSpace/SignVoice/Y2-results.json
node --test apps/website/scripts/camera-feature-experiments.test.mjs
```

Script runs all three independent descriptors at predeclared weights .25/.5/1/2.
Acceptance is existing `.passed(.5)` AND `score * exp(-weight * distance) >= .5`;
this adds geometry, without changing the public threshold or shipped scorer.
Minimum distance over original/mirrored query supports either signing hand.
Insufficient joint evidence leaves baseline unchanged, and is counted explicitly.
Descriptors use full clip windows; no new temporal alignment or rest cropping.

Pinned manifest SHA-256:
`289322f48c68bd0f6171ad6580a14b672e8ae6bdddc98bbbdaa957b032ccde7c`.
Pinned fixed-panel SHA-256:
`2271079a124406b42d56e757dbe0eeeb3a8303eb74ba17f09c25d7597c94eb47`.
Measured scorer base: `17c15fa81a9c4ed6df30188c79464afd578eb431`.
The script uses X2 `confusionMatrix`, V139 replay, V115 manifest selection, and
the fresh parity exporter; asserts every requested X2 baseline before reporting.
JSON records selected 300/full ids, baseline accepted pair ids/scores/distances,
metrics and missing counts. Alias and identical-template exclusions match X2.

Reductions are meaningful descriptive effects on this fixed corpus, not estimates
of population accuracy or statistically independent trials. Multiple weights,
shared templates and two owner recordings do not support a significance claim.
Genuine learner recall: **BLOCKED_DATA** (Y1 has no independent learner recordings).
No feature is qualified for deployment; owner review, signer-held-out data,
aligned-window/mirror/missing-pose checks and a separate Dart/parity/scorer-version
task are required before any shipping decision. No face features were evaluated.
