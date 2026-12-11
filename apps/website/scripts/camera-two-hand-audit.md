# Z1 — two-hand frozen-pose audit and palm .5 follow-up

Offline evidence for owner review, based on `gitlab/dev` `025744e1`.
No runtime adoption. Independent learner recall: **BLOCKED_DATA** (learner n=0).

## Protocol

The v2 baseline already contains CAMSF's whole-template static shape floor `.80`
(pose-proven height, at least 600 ms; `.90` otherwise). Thus the Y2 palm `.5`
candidate and “palm `.5` + static `.80`” are the **same combination**, not two
independent improvements. No additional `.80` benefit is claimed here.

Manifest SHA-256: `289322f48c68bd0f6171ad6580a14b672e8ae6bdddc98bbbdaa957b032ccde7c`.
Fixed 45-template panel SHA-256: `2271079a124406b42d56e757dbe0eeeb3a8303eb74ba17f09c25d7597c94eb47`.
Inputs are read only. Raw results include source hashes, all sample IDs, accepted
pair identities, scores, missing evidence and all three descriptors' Y2 sweeps.

The historical REV-CAMHAND2/CAMSF probe freezes capture frame 12, holds its pose,
and offsets each observed hand's XY by `a*sin(i)` and `a*cos(1.7*i)` (Z unchanged).
The old “sigma” label means sinusoidal **amplitude**, not Gaussian noise. This
reproduction does not estimate real detector-noise probabilities. All 785
two-hand/unclear templates in the historical every-third-ID subset are tested;
they are not the entire dictionary's 2,365 two-hand/unclear templates.

Acceptance requires baseline `passed(.5)` and
`baseline.score * exp(-.5 * palmDistance) >= .5`; missing palm evidence is neutral.
Palm distance is RMS of full-clip mean palm normals with the smaller original/
mirrored-query distance, as in Y2. It need not use the matcher's winning window
or orientation. No face coordinates, runtime imports or new package are added.

## Fixed-baseline replay

| Probe | Baseline v2 + static .80 | Palm .5 + static .80 | Change |
| --- | --- | --- | --- |
| Fixed-panel impostors | 107/1,978 | 74/1,978 | -33/1,978 |
| Synthetic diagonal | 21/45 | 21/45 | 0/45 |
| Selected-300 chào lookalikes | 34/300 | 28/300 | -6/300 |
| Selected-300 bạn khỏe không lookalikes | 16/300 | 11/300 | -5/300 |
| Full chào lookalikes | 322/3,591 | 259/3,591 | -63/3,591 |
| Full bạn khỏe không lookalikes | 203/3,591 | 136/3,591 | -67/3,591 |
| Original owner recordings | 2/2 | 2/2 | 0/2 |
| Owner chào noise .06 | 40/40 | 40/40 | 0/40 |
| Owner bạn khỏe không noise .06 | 40/40 | 40/40 | 0/40 |
| One-hand rest/frozen controls | 0/4,908 | 0/4,908 | 0/4,908 |

All requested Y2 baseline and palm `.5` counts were freshly reproduced and
asserted. Palm has no missing comparison on any baseline pass in these groups.
The 4,908 controls are four attempts per 1,227 one-hand templates; they do not
include the two-hand frozen-pose sweep below. Owner .06 noise uses Y2's seeded
Gaussian feature perturbation; it is distinct from the sinusoidal frozen probe.

Wrist `.5` is **not retained**: the original bạn khỏe không clip lacks sufficient
joint wrist evidence (1/1), as do its 40/40 noisy variants. Their unchanged
acceptance is neutral fallback, not evidence of a robust wrist descriptor.

## Frozen-pose results

| Sinusoidal amplitude | Baseline v2 + static .80 | Palm .5 + static .80 | Change |
| --- | --- | --- | --- |
| .002 | 3/785 | 3/785 | 0/785 |
| .005 | 30/785 | 22/785 | -8/785 |
| .01 | 46/785 | 37/785 | -9/785 |

Palm does not close the two-hand frozen-pose hole. Keep it as an offline
candidate; do not ship or choose a frozen-pass target without owner approval.

## Editorial and raise-then-hold groups

The 3,592 READY templates contain 1,227 classified one-hand templates. The
historical classifier flags **721/1,227** with no frame containing both other-wrist
XY masks. [Editor CSV](camera-two-hand-editorial.csv) lists one row per template,
all word aliases, media ID, signing hand, source and an empty expert-decision
field. Every row is `DRAFT_OWNER_REVIEW`; no classification is changed.
This reproduces the existing classifier, not proof that absolutely no other-hand
landmark exists: a shape-only observation does not satisfy its wrist criterion.

Self-replay gives **65/1,227** window-static templates, **56/1,227** whole-static
templates and **9/65** raise-then-hold templates. The nine retain the `.90` still
shape floor; a still window does not qualify their moving whole template for `.80`.
They need editorial review and genuine held-sign attempts before changing that rule.

## Limits and owner decision

The two owner recordings and their seeded noise variants are correlated probes,
not independent learner recall or a calibration set. Shared dictionary templates
and synthetic replays do not support population accuracy or significance claims.
Temporal averaging can conceal palm rotations; detector Z and foreshortening are
not physical orientation ground truth. No new real wrist data was collected.

Keep palm `.5` for offline qualification only. Defer wrist retention until both
owner signs and independent learners have sufficient wrist evidence. Owner must
review Phase 1, decide the 721-template queue (Q4), choose a frozen-pass target and
authorize Phase 2. Any adoption requires a separate web/Dart/vector/version/env
task and owner approval. Genuine human conclusions remain **BLOCKED_DATA**.

## Reproduce and checks

From the worktree root (Node 24; root dependencies installed in this worktree):

```powershell
node apps/website/scripts/camera-two-hand-audit.mjs --manifest E:/WorkSpace/SignVoice/SignVoice/.runtime/sign-templates --output E:/WorkSpace/SignVoice/Z1-results.json --csv apps/website/scripts/camera-two-hand-editorial.csv
node --test apps/website/scripts/camera-two-hand-audit.test.mjs
npm test --workspace @signvoice/website
npm run typecheck --workspace @signvoice/website
npm run lint --workspace @signvoice/website
```

New focused tests: 2/2 PASS after a missing-module red run and a failing
shape-only-observation regression. Full website suite, once at final code:
750/750 PASS (67.91 s). Website typecheck PASS; lint exit 0 with existing
66 warnings/12 infos; the two new scripts have zero lint diagnostics.
The existing classifier independently reports 721, with zero unreadable templates;
its exact media-ID set matches the generated CSV. Audit exit 0; pinned manifest
hash verified again after the run. Raw JSON: `E:/WorkSpace/SignVoice/Z1-results.json`,
SHA-256 `89536a042e75f4a14184115c4a0b77195c0fb62689beae936553f56c50b77161`.

No matcher TS/Dart, parity vector, threshold, scorer version, environment, API,
schema, authentication, package/lockfile, budget hook or build hook change.
No backend junction was needed. No push, merge, database, Render or DNS operation.
No production build, backend/Flutter suite or device QA: runtime was untouched.
Clean-session review remains for Lead. Token telemetry: UNKNOWN, not supplied.

## Raise-then-hold identities (9/65)

| Media ID | Words | Window motion | Whole motion |
| --- | --- | --- | --- |
| 446023b2720d3d5ced4b39cf2fdf25dda89bf1f296aba521aa744f99ab3bb84b | đói không? | 0.055464 | 0.102094 |
| 47b8517cba22abf8257fdb3062e6e3c9b674efda9275308bc24245ef74015c31 | điếc | 0.065835 | 0.080050 |
| 481c89fdcbe10039dd6383c40a1f783089b28341b58c4cda2d5858068d810a46 | pê-ru (nước pê-ru) | 0.073225 | 0.125589 |
| 558af24511f961fb8d16c44ded2b31083670ac2fbc43b38b1bf1abe592096faa | tính chất bằng nhau | 0.065520 | 0.109522 |
| 67d9419965bb8ce0a828d2101c5fe7021a2d8e3c2c90ea8ced1013277b5c512b | thần kinh | 0.075588 | 0.116317 |
| 8cfe01df724fc483d478e8ef5838ae86d1148e5f1106b8bffbc34b67b1d8b9a4 | tiến bộ | 0.043272 | 0.094658 |
| 90c856c6b90b4e613009e68ec90255a7dd6b62516fb545bb263faed64a60c6c2 | thích | 0.065410 | 0.094832 |
| d1026d1121dd1adea1f042d1d2ca0848d6b553ac587a1199d2e82161c164ecbe | tối | 0.067100 | 0.084051 |
| d21aba2b323723910275b29ceebec42c8f37d641e535404149912b279993591a | quần âu | 0.072415 | 0.087894 |

## Every accepted frozen template (79 probe/template accepts)

Full media IDs preserve alias and template identity; a template may appear at several amplitudes.

| Amplitude | Media ID | Words | Baseline score | Palm score | Palm still passes |
| --- | --- | --- | --- | --- | --- |
| 0.002 | 6ceae203f70284d40ca1e0bf0915fc82a4c15d129f1171453fcb799019dde2c5 | nhà kho | 0.69 | 0.551987 | yes |
| 0.002 | 75fe44cf4ac298c5dcf968dca5bcadb36ed5dbe6afc01a526272cf4b4fd617a4 | kẹp | 0.69 | 0.528670 | yes |
| 0.002 | b6a45dc978da4eadfca213ef635653283508b28971a0c704d35e7b8b31dfa18c | nhà xe | 0.69 | 0.582528 | yes |
| 0.005 | 0f890347d8c3667247dec0e461c86d9f9022ebd31f00003a20f7c54a306568ad | chuyện trò | 0.69 | 0.497580 | no |
| 0.005 | 1a35473aa6efded831e1d827d54c82ceb8efef470114e9f58e0289c72defe879 | rửa chân | 0.69 | 0.486194 | no |
| 0.005 | 1cece25db26151d41ce17d11bce478fa8090128cc49d13675d8bf80f521e77b0 | nhà thờ | 0.69 | 0.608429 | yes |
| 0.005 | 25abc8f6e8353f81aa02a5356bea47f71ff53bad34b56d9e81d9eb817e2afbeb | yên tâm | 0.69 | 0.542566 | yes |
| 0.005 | 2a5b1ccd85569fc47e72d6b8e37542476347a209899a205d8c63d312f15e59e4 | chia ba | 0.69 | 0.540708 | yes |
| 0.005 | 2ad7658f68bae7ad5df260fdaff548506db5a2d8ae36817f221e3197bca8ffa7 | đoạn văn | 0.69 | 0.584890 | yes |
| 0.005 | 2cd815362770fc69fe623f74a417ae9e03bf2818954e40da82e8f4b2357487dd | sapa | 0.69 | 0.544361 | yes |
| 0.005 | 31a02a75200326d0bfec5bcb2f1ba9d10e3bc9115b8f03dfe8d9cbd3a41cd03b | đàn bướm | 0.664153 | 0.537912 | yes |
| 0.005 | 32e946ce8ecaa31b8f74d641ed53ec49498b59e8507dedda7e5fb7817cdc0d3e | gần | 0.69 | 0.505954 | yes |
| 0.005 | 4ce88c436b806cd811fed25b518af5d359f73ae4900f9a6200c75e4cf9f3a54a | ngón tay | 0.69 | 0.482490 | no |
| 0.005 | 4f0d78c5d981ea5d9c236d1e09287043f6801fb80960b8ddf66f3c157a6c900d | cầu thủ | 0.69 | 0.498882 | no |
| 0.005 | 56b807cfa94cdca87c9f9847ec6610c77430f7a02ccbe1123ebbd3f9f879cf83 | tóm lược | 0.69 | 0.487742 | no |
| 0.005 | 583678beb9288d3cbc667d8ee4ebfd9589eea04ab4a3e32462e67279633f0981 | rễ cọc | 0.69 | 0.508994 | yes |
| 0.005 | 5a9447c6a1ab490e32e4937fad13fc1c557f13c6b0b4a9f6fedcaa982456e5fe | môn ngoại ngữ | 0.69 | 0.584663 | yes |
| 0.005 | 6ceae203f70284d40ca1e0bf0915fc82a4c15d129f1171453fcb799019dde2c5 | nhà kho | 0.69 | 0.551987 | yes |
| 0.005 | 75fe44cf4ac298c5dcf968dca5bcadb36ed5dbe6afc01a526272cf4b4fd617a4 | kẹp | 0.69 | 0.528670 | yes |
| 0.005 | 768a58c37a5866be945f4e741af9e66cc309dd10c6289350c49b2b02206d653c | chia | 0.672348 | 0.482185 | no |
| 0.005 | 9293a01e8f0664e5453041b45fbfa6e4ddd23fafb32510bfb05c7be166814ef1 | điêu khắc | 0.69 | 0.570219 | yes |
| 0.005 | 9370ea00128aa817f2f3b5fab0fd83bdf081b9050eec651b0d559201d54832b1 | bỏ phiếu | 0.69 | 0.507013 | yes |
| 0.005 | 9499f38c5c131659705a932f9f7b240833ebc30d94c40a587dbee72fa26dd45f | con cừu | 0.665599 | 0.575779 | yes |
| 0.005 | 964712a635cd12d483b534ccb2e12c05037c07acfb3765894f2b87fadbbc7f25 | thế hệ | 0.69 | 0.559460 | yes |
| 0.005 | a12d90d17230c02474f2386fcdd3a0d26fa9c23e2dbba582afc53754b6b34965 | Hà Nội | 0.69 | 0.496037 | no |
| 0.005 | ab61c7259154dc1b3ff38b6ec0e3b096e0b6a9005cd3349c6a7090fbb962d6fd | nhắm mắt | 0.69 | 0.521997 | yes |
| 0.005 | b6a45dc978da4eadfca213ef635653283508b28971a0c704d35e7b8b31dfa18c | nhà xe | 0.69 | 0.582528 | yes |
| 0.005 | bc9ac46b65c52b361230451a6dbaf91a25a635838885b0b811079d846f533e50 | cổng trường | 0.69 | 0.551938 | yes |
| 0.005 | c601e9013db674f2a92e675df6c9bccaa56658b97fb53bc9ec64bb015f0fd46e | cái neo | 0.69 | 0.496780 | no |
| 0.005 | ca02857f63d7efdf2b3b071a3d00afce5b81357f32033bf60d990dc264c164c5 | tiếng việt | 0.69 | 0.536148 | yes |
| 0.005 | d255b12cf2b28d4603105a41b90e8e2a787e5e28332ff0d2dd544ebd8f75b342 | lông gà | 0.69 | 0.570114 | yes |
| 0.005 | df2aba40b916a865a8d9a2616d717fdb95c7021a1bdb10a67c6ef18fa5406ed9 | ung thư | 0.69 | 0.559677 | yes |
| 0.005 | f9d4780f2c2d083f93134c0e1be58a1ec698748661a3927e64f177693fe9b7d7 | kết hợp | 0.69 | 0.558636 | yes |
| 0.01 | 0f890347d8c3667247dec0e461c86d9f9022ebd31f00003a20f7c54a306568ad | chuyện trò | 0.69 | 0.497580 | no |
| 0.01 | 123400840c8cf163d16786b6fa5cc3a5f334b91ad02dd762a35a46d6277bc252 | con hổ | 0.69 | 0.528104 | yes |
| 0.01 | 167eaee047e83fd93330ecfc1dd027a6fdbbc91ce4a9331f2a7da9b531771a68 | cây cổ thụ | 0.69 | 0.502523 | yes |
| 0.01 | 19e9bda7cfb8b3fd6462296a095a27fa07649b243c07c58396350089d61a5ca3 | niềm vui | 0.69 | 0.519017 | yes |
| 0.01 | 1a35473aa6efded831e1d827d54c82ceb8efef470114e9f58e0289c72defe879 | rửa chân | 0.69 | 0.486194 | no |
| 0.01 | 1cece25db26151d41ce17d11bce478fa8090128cc49d13675d8bf80f521e77b0 | nhà thờ | 0.69 | 0.608429 | yes |
| 0.01 | 25abc8f6e8353f81aa02a5356bea47f71ff53bad34b56d9e81d9eb817e2afbeb | yên tâm | 0.69 | 0.542566 | yes |
| 0.01 | 2a5b1ccd85569fc47e72d6b8e37542476347a209899a205d8c63d312f15e59e4 | chia ba | 0.69 | 0.540708 | yes |
| 0.01 | 2ad7658f68bae7ad5df260fdaff548506db5a2d8ae36817f221e3197bca8ffa7 | đoạn văn | 0.69 | 0.584890 | yes |
| 0.01 | 2cd815362770fc69fe623f74a417ae9e03bf2818954e40da82e8f4b2357487dd | sapa | 0.69 | 0.544361 | yes |
| 0.01 | 31a02a75200326d0bfec5bcb2f1ba9d10e3bc9115b8f03dfe8d9cbd3a41cd03b | đàn bướm | 0.664162 | 0.537920 | yes |
| 0.01 | 32e946ce8ecaa31b8f74d641ed53ec49498b59e8507dedda7e5fb7817cdc0d3e | gần | 0.69 | 0.505954 | yes |
| 0.01 | 4128bc5e7e42c3b653895a800e1365a28fd988618d8a09cf66416dfe85e388cf | giấy A4 | 0.681163 | 0.498488 | no |
| 0.01 | 45636950e998ada1f6c1f60180e2376f8136ad8d1b8184e9898de9e28b803ecf | tết dương | 0.69 | 0.504577 | yes |
| 0.01 | 47fd0fe61c67142861a4f8eb7c3af13a9380c28915d28f6b0d078b7a5233d25c | đua ngựa | 0.69 | 0.529343 | yes |
| 0.01 | 4ce88c436b806cd811fed25b518af5d359f73ae4900f9a6200c75e4cf9f3a54a | ngón tay | 0.69 | 0.482490 | no |
| 0.01 | 4f0d78c5d981ea5d9c236d1e09287043f6801fb80960b8ddf66f3c157a6c900d | cầu thủ | 0.69 | 0.498882 | no |
| 0.01 | 566afd817e92c7a6aac9d25d7ec3a93096a569d15d14d4b9ac20f55c19dd180d | phấn (viết bảng) | 0.69 | 0.543171 | yes |
| 0.01 | 56b807cfa94cdca87c9f9847ec6610c77430f7a02ccbe1123ebbd3f9f879cf83 | tóm lược | 0.69 | 0.487742 | no |
| 0.01 | 583678beb9288d3cbc667d8ee4ebfd9589eea04ab4a3e32462e67279633f0981 | rễ cọc | 0.69 | 0.508994 | yes |
| 0.01 | 5a9447c6a1ab490e32e4937fad13fc1c557f13c6b0b4a9f6fedcaa982456e5fe | môn ngoại ngữ | 0.69 | 0.584663 | yes |
| 0.01 | 5fb15aca525779890dc45d84cb4bd19d6f7bae66c7704fcf1361c1af185ca3ab | từ đồng âm | 0.69 | 0.500269 | yes |
| 0.01 | 6ceae203f70284d40ca1e0bf0915fc82a4c15d129f1171453fcb799019dde2c5 | nhà kho | 0.69 | 0.551987 | yes |
| 0.01 | 75fe44cf4ac298c5dcf968dca5bcadb36ed5dbe6afc01a526272cf4b4fd617a4 | kẹp | 0.69 | 0.528670 | yes |
| 0.01 | 768a58c37a5866be945f4e741af9e66cc309dd10c6289350c49b2b02206d653c | chia | 0.672311 | 0.482159 | no |
| 0.01 | 7d7e7c05a423dd6afa9c5778342fd43e1062561d38f0e88f134d46495e22089a | dải phân cách | 0.631160 | 0.511482 | yes |
| 0.01 | 9293a01e8f0664e5453041b45fbfa6e4ddd23fafb32510bfb05c7be166814ef1 | điêu khắc | 0.69 | 0.570219 | yes |
| 0.01 | 931f745ac3d22b676cf58449641255b36047922ec71d154fd456fdeea533caac | vun đắp | 0.660392 | 0.504950 | yes |
| 0.01 | 9370ea00128aa817f2f3b5fab0fd83bdf081b9050eec651b0d559201d54832b1 | bỏ phiếu | 0.69 | 0.507013 | yes |
| 0.01 | 9499f38c5c131659705a932f9f7b240833ebc30d94c40a587dbee72fa26dd45f | con cừu | 0.665572 | 0.575755 | yes |
| 0.01 | 964712a635cd12d483b534ccb2e12c05037c07acfb3765894f2b87fadbbc7f25 | thế hệ | 0.69 | 0.559460 | yes |
| 0.01 | 97406b4f251eb7407f200b15d822917709ab96ecd4bdc7c4b855c1efae7f0fdc | cờ vua | 0.69 | 0.504008 | yes |
| 0.01 | 9773b7bbb458828df8b139b8f43901d34a71914703928a50898732b8a75aae52 | chấm điểm | 0.69 | 0.574915 | yes |
| 0.01 | a12d90d17230c02474f2386fcdd3a0d26fa9c23e2dbba582afc53754b6b34965 | Hà Nội | 0.69 | 0.496037 | no |
| 0.01 | ab61c7259154dc1b3ff38b6ec0e3b096e0b6a9005cd3349c6a7090fbb962d6fd | nhắm mắt | 0.69 | 0.521997 | yes |
| 0.01 | b6a45dc978da4eadfca213ef635653283508b28971a0c704d35e7b8b31dfa18c | nhà xe | 0.69 | 0.582528 | yes |
| 0.01 | bc9ac46b65c52b361230451a6dbaf91a25a635838885b0b811079d846f533e50 | cổng trường | 0.69 | 0.551938 | yes |
| 0.01 | c601e9013db674f2a92e675df6c9bccaa56658b97fb53bc9ec64bb015f0fd46e | cái neo | 0.69 | 0.496780 | no |
| 0.01 | c9d4728bc085f686e40a382b79d521d7f6a7283db5c5d7e30fd49d3d20a69d06 | khối lập phương | 0.69 | 0.537826 | yes |
| 0.01 | ca02857f63d7efdf2b3b071a3d00afce5b81357f32033bf60d990dc264c164c5 | tiếng việt | 0.69 | 0.536148 | yes |
| 0.01 | d255b12cf2b28d4603105a41b90e8e2a787e5e28332ff0d2dd544ebd8f75b342 | lông gà | 0.69 | 0.570114 | yes |
| 0.01 | df2aba40b916a865a8d9a2616d717fdb95c7021a1bdb10a67c6ef18fa5406ed9 | ung thư | 0.69 | 0.559677 | yes |
| 0.01 | f347eedf39398bdffd8fecf73261b9a7768f010fd769c11163c6d518e1e55bda | che phủ | 0.665401 | 0.505396 | yes |
| 0.01 | f53a1ebd0a35a1aeeb8bb85e29efab70c4423c365e9da0010124faae5a29f32b | hành vi | 0.684114 | 0.511203 | yes |
| 0.01 | f98ba70b700e0478af8c6784d8655562278742dfca244803e2188e6ec42696cf | em họ | 0.69 | 0.603136 | yes |
| 0.01 | f9d4780f2c2d083f93134c0e1be58a1ec698748661a3927e64f177693fe9b7d7 | kết hợp | 0.69 | 0.558636 | yes |
