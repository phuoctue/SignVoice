# Website quality baselines

Captured on `gitlab/dev` at `17c15fa8`, with the committed lockfile, Node 24 and
Next 16.4.6 Turbopack on Windows. Regenerate measurements on the same toolchain
before reviewing any intentional budget update; the checks never rewrite baselines.

From the repository root:

```sh
npm ci
npm run build
npm run measure:js --workspace @signvoice/website
npm run check:budgets --workspace @signvoice/website
```

Budget checks are **opt-in**: CI or a developer explicitly runs `check:js-budget`,
`check:lint-baseline` or `check:budgets`. There are no `postbuild`/`postlint` hooks;
production builds and ordinary lint do not invoke budget checks. Unit coverage for
both checks is included in the existing website test command.

## JS measurement

`X11-measure-build.cjs` promotes the external X11 measurement script into the
repository. It reports **build proxies, not observed browser first-load transfer**:

- `entryJS`: the union of route/layout/not-found entry JS files in Next's client
  reference manifest, deduplicated within the route.
- `syncJS`: root main files plus chunks of synchronous client modules, deduplicated.
  This is broader than the entry proxy, not extra bytes to add to it.
- `gzip`: sum of Node's default gzip compression of each file, in bytes; shared
  chunks count once per route, rather than once across the entire site. Lazy chunks
  absent from these sets are excluded. No HTML, RSC, CSS, media or network timing.

Route keys and referenced chunk paths normalize to POSIX separators before
attribution and deduplication, including the optional `/_next/` prefix. The script
uses manifest chunk references, never hard-coded chunk hashes, module IDs, entry
key prefixes or build-directory paths. Renaming chunks with identical contents
does not change the result. This does not make compiler output bytes identical
across operating systems, Node/zlib versions or chunk partitioning.

Every emitted route, including English aliases, has a baseline for both gzip
proxies in `js-budget.json`. The explicit check permits **the larger of 5% or
4,096 bytes** above each baseline, to absorb bounded compiler/compression drift;
growth within that allowance warns, and growth beyond it fails. This tolerance
replaces the platform-fragile one-byte ceiling without recapturing baseline sizes.
Missing budgeted routes, new unbudgeted routes, missing build files or an empty
build still fail the explicit check. Raw byte counts remain visible in `measure:js`.

Windows/POSIX manifest fixtures use different build roots, separators, hashed
chunk names and module IDs and must produce equal measurements and pass the same
budget. Boundary tests verify both tolerance branches and reject one byte beyond
the allowance. These fixtures verify normalization; an actual Linux production
build is still required to establish the observed drift on that toolchain.

| Route (both locales) | Before entry gzip | After entry gzip | Before/after sync gzip |
| --- | ---: | ---: | ---: |
| `/app/tu-dien/chu-de/[id]` | 155,202 B | 155,202 B | 287,025 B |
| `/app/tu-dien/chu-de/[id]/cau` | 144,918 B | 144,918 B | 276,741 B |

No additional lazy seam is retained: topic study, camera panel and video practice
already use conditional dynamic imports at this base. The sentence exercise starts
as soon as its data is ready. Deferring the entire sentence screen would lower a
manifest entry proxy while still immediately downloading the same screen; that
would not establish a 10% first-load saving. No >=10% gzip saving is claimed, and
the optimization target remains open. No runtime source, media-error handling,
409 recovery, focus management or answer logic changed. Lighthouse was not run.

## Lint measurement

The authoritative baseline for this base is **66 warnings, 12 infos, 0 errors**
from the existing website Biome command with full JSON diagnostics, not the
historical 55 count from a different snapshot. `lint-baseline.json` records each
file/rule/severity/message and its count. Line positions are excluded so inserting
lines does not invalidate the baseline. Both path separators normalize to `/`.

The check rejects any new diagnostic or a higher count in an existing group even
if another group's warnings disappeared. Existing groups can decrease. Errors,
truncated reports and a failing Biome invocation always fail. No global rule,
suppression, severity or ignore list changes. Baseline changes need an explicit
review of the diagnostic diff; do not recapture to make an unrelated change pass.
