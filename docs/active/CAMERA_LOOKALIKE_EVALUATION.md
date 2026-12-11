# Offline camera lookalike evaluation (X2, Phase S)

This harness measures the current web matcher without changing it. It uses Node
24, standard library APIs and committed landmarks; it starts no server and calls
no database or external service. The public pass threshold stays at 0.5.

From the repository root:

```powershell
node --test apps/website/scripts/camera-lookalike.test.mjs
node apps/website/scripts/camera-lookalike.mjs --output lookalike.json
```

The test is also included by the website's existing `scripts/*.test.mjs` glob.
The fixed report reruns V115 (224 genuine replays, 672 impostor pairs), V139
(99 genuine variants, 110 impostor pairs), X1/X2, two owner recordings, and 40
feature-noise variants per owner recording at sigma .06 (seed 7 per sign).
V115/V139 retain their existing capture-span gates via `evaluate`; the matrix
and owner comparisons use the matcher directly, as the parity exporter does.
These denominators and protocols must accompany any before/after comparison.

Owner inputs are generated fresh by `test/camera_practice/export_camscore_vectors.mjs`.
Its expected results are not used as measured outcomes. The report records the
current scorer commit, panel digest, accepted counts, denominators, rates and
`BLOCKED_DATA` status. Missing values in exported unobserved features are restored
to NaN, with observation masks preserved. No pixels or new recordings are saved.

## Matrix format and full dictionary

`matrix.targets` defines the column order. Each row identifies a source template
and replay variant, contains the scores against every target, and lists accepted
column indexes from `.passed(.5)` (a score alone is insufficient). `topK` lists
five candidates by descending score, breaking ties by id. `rank` is the first
same-id or same-word target's rank. The ranking includes rejected candidates;
`top1`/`top5` are retrieval metrics, separate from pass/accept rates. Many scores
are capped at .69, so a tie broken by id has no semantic significance.

Different media with a shared word are counted as `alias`, outside the impostor
denominator. Identical-template diagonal accepts are `genuineReplay`, not human
recall. Owner lookalike comparisons exclude the corresponding word and identical
reference templates. Unrelated word pairs are candidate impostors, not expert
judgments that two VSL forms must differ.

For a locally available D1 manifest directory (read only):

```powershell
# Reproduce the 300-template owner sweep without the quadratic matrix.
node apps/website/scripts/camera-lookalike.mjs --manifest PATH_TO_TEMPLATE_DIRECTORY --count 300 --owner-only --output owner300.json
# Full dictionary: all READY media, all target columns, first 25 source rows.
node apps/website/scripts/camera-lookalike.mjs --manifest PATH_TO_TEMPLATE_DIRECTORY --row-start 0 --row-count 25 --variants normal,slow,fast,dropped --output shard-0.json
```

Selection reuses V115 `loadCorpus`: READY media sorted by id with `localeCompare`,
then evenly spaced when `--count` is specified. Omit `--count` for all READY media
(3,592 at the task baseline). Manifest SHA-256 and selected ids/words are recorded.
Do not compare the 300 sweep to an older differently selected 300-template set.
For every matrix shard use the same manifest bytes, count, scorer commit and
variant list; concatenate rows in source order and sum accepted/total counts
before dividing. `--row-start`/`--row-count` count source templates, before
expanding variants. Supported variants are the existing V139 case names.
Without row bounds, the CLI computes the entire selected matrix. Its work is
quadratic; use shards for the full dictionary and retain the JSON artifacts
outside git. No full-dictionary ceiling is claimed by the small CI panel.

## Data limit and next feature experiments (proposals only)

**Genuine recall: BLOCKED_DATA.** Two recordings by one owner and synthetic
template replays/noise cannot establish recall across signers, camera conditions,
static signs or signing styles. Before accepting any feature, collect consenting
real learners: at least five learners signing five static one-handed signs (the
CAMSF review requirement), plus moving one-handed and two-handed confusable pairs,
both signing hands, repeated trials and partial shoulder visibility. Keep signer
identities disjoint between calibration and evaluation; retain landmarks only.

Candidate experiments for a separate scoring task:

1. Palm orientation from wrist/index-MCP/pinky-MCP geometry, with observed-mask
   validity and handedness/mirror checks. Measure flat-palm lookalikes separately;
   missing or degenerate landmarks must not manufacture orientation evidence.
2. Finger extension and joint bend angles, normalized by hand size, to distinguish
   letters/numbers and nearby static shapes. Evaluate the genuine static-sign
   tradeoff on real recordings before selecting weights or acceptance rules.
3. Wrist trajectory relative to shoulders and hand scale, with direction and
   curvature over the active window. Test dropped pose evidence and cyclic signs;
   anchor switches must not masquerade as motion (CAMHANDB).

Measure each candidate independently on these fixed sets and on signer-held-out
real clips; compare accept rates, top-k retrieval and genuine recall, then port
only a retained candidate to Dart with regenerated parity vectors. Do not tune
the public 50% threshold to this panel. Face-relative location is excluded by
V104/V141 and requires an owner contract decision before any experiment ships.
Static hold calibration remains unqualified for real learners. No candidate
feature, matcher weight, threshold, scorer version or Dart code changes here.
