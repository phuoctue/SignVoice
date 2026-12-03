# Browser checks

## Run everything

From the repository root, with the workspace and backend dependencies installed (`npm ci`, `npm --prefix backend ci`):

```sh
node apps/website/e2e/run-all.cjs
```

The runner copies the workspace to the system temp folder, builds the backend and the website there, runs every suite with the installed Chrome, prints a table and deletes the copy. It takes about 20 minutes and 1.5 GB of temporary space. It never touches the shared `.next`, `backend/dist`, `.runtime`, `.env*` files or a real database: suites use intercepted APIs or a loopback `mongodb-memory-server`, and children inherit only operating-system variables. The first line prints a fingerprint of the tested source; use it to match a result to a diff.

- Run some suites: `node apps/website/e2e/run-all.cjs library auth-ui`.
- While editing tests, keep one copy and skip the builds: `--workspace=<folder> --skip-build` (tests are copied again on each run; remove the folder yourself). `--keep` keeps a temporary copy and its `logs`.
- Chrome, Playwright and MongoDB 7.0.24 are found in their usual places. Override them with `W3_CHROME`, `W3_PLAYWRIGHT` and `MONGOMS_SYSTEM_BINARY`; nothing is downloaded.
- No suite opens a Flutter screen or needs a Flutter build. Express still needs a web folder to start, so suites give it a stub page.

| Suite | Covers | Runs against |
| --- | --- | --- |
| `dictionary-metadata` | Meta description inside the initial head | Next with a stub dictionary API |
| `next-port-3`, `next-port-8`, `next-port-10-collections-staff`, `port7-quan-tri-stage2`, `port9-lich-hoc-thong-tin` | Collections, account, reset password, speech, admin, study reminder | Next with intercepted APIs |
| `next-port-13-guest` | Guest area, including the camera and stream stopping with the trial | Next with intercepted APIs |
| `cam-web-1` | Camera, ticket handshake and permissions policy through the proxy source | Next with intercepted APIs |
| `port4-hoi-thoai-giao-tiep`, `port5-quan-tri` | Conversations, communicate, staff area | Own Express, MongoDB and Next |
| `library` | Dictionary screens and `learning-hub.cjs` | Own Express, MongoDB and Next |
| `app-shell`, `auth` | Session guard, logout, Back, OAuth, guest login | `stack.cjs`: Express, replica set and Next behind the real proxy |
| `next-port-16-shared` | Public page of a shared collection, old share links, sign-in return | `stack.cjs` |
| `auth-ui` | Sign-in layout matrix, landing and dictionary pages | Own Express, MongoDB and Next |
| `e2e` | Public site without JavaScript, ingress, slow database, sitemap | Own Express, MongoDB and Next |
| `e2e-local` | `e2e.cjs` in launcher mode: header, motion, old Flutter links, `browser-history.cjs` | `stack.cjs` |

Layout shifts, contrast and slow-page failures are reported at the end of their suite, so one of them does not hide the checks that follow.

## Notes

The MP4 and JPEG fixtures are solid-color frames generated locally for the managed media and byte-range checks.
The dictionary latency checks use 3,501 public fixtures and a loopback TCP proxy that adds 150 ms in each direction. The suite logs MongoDB execution plans, API timings, and the Express response timings for the streamed shell and completed page. `W3_OUTPUT_DIR` enables screenshots in a direct run of `e2e.cjs` or `auth-ui.cjs`, and `W3_LIGHTHOUSE` may point to a local Lighthouse CLI.

To check a running local launcher instead, follow [Chạy local](../../../docs/LOCAL_DEVELOPMENT.md), load the seed or the real dictionary, then run:

```powershell
$env:W3_LOCAL_ORIGIN = 'http://127.0.0.1:3002'
$env:W3_OUTPUT_DIR = Join-Path (Get-Location) 'output/playwright'
npm run test:e2e --workspace @signvoice/website
```

Set `W3_REAL_DICTIONARY=1` for the restored-data checks, including sample thumbnails, search, filtering and HTTP 206 video playback. Set `W3_LOCAL_SKIP_AI=1` when the launcher was started with `-SkipAi`. The local run opens guest sessions, so use it only with a database you can discard.

Default `/tu-dien` ordering (when `search` and `sort` are unset) presents a curated set of everyday starter words first (such as `xin chào`, `cảm ơn`, `tạm biệt`, `xin lỗi`), followed by alphabetical (`word_asc`) entries, without changing backend API contracts.


## Production learning performance and accessibility

The fixture-only learning suites are part of `run-all.cjs`: `topic-study`, `camera-practice`, `topic-word-list`, `review-quiz`, and `home-review-card`. Camera tests enter the camera step after the watch step and retain pass/fail, retry, locking, cleanup and permission-recovery checks.

For a running **production** Next listener on loopback, audit 14 learning states with 308 topic fixtures and 73 sentence fixtures:

```powershell
$env:W3_LOCAL_ORIGIN = 'http://127.0.0.1:3477'
node apps/website/e2e/web-performance.cjs baseline
node apps/website/e2e/web-performance.cjs candidate --matrix
```

The matrix covers 390px/1440px, light/dark, reduced motion, horizontal overflow, CLS below 0.1 (0.02 for explore), WCAG 2.1 AA axe checks, and bounded topic-search rendering with incremental reveal. All API/media requests use local fixtures; the origin is restricted to loopback. It never contacts a database. Use the same production builds, Chrome version, machine load and fixture settings for comparisons.

Results default to `output/playwright/performance/`. Set `PERF_OUTPUT_DIR`, `PERF_SCREENSHOT_DIR`, and `PERF_PREFIX` to choose artifact destinations; `PERF_ROUTES=explore,parent` selects states. `W3_PLAYWRIGHT`, `W3_AXE`, and `W3_CHROME` reuse installed tools without downloads. Each state gets a fresh context, 4x CPU throttle, and a four-second idle window after its ready marker. LCP and CLS come from browser observers; `tbt` is lab long-task blocking time over that window, **not Lighthouse TBT or field INP**. JS KB comes from CDP transferred script bytes, and requests count CDP responses. Matrix failures set a nonzero exit code and retain diagnostics/screenshots.

For the fixture-only V82-C accessibility regression against a loopback Next listener:

```powershell
$env:W3_LOCAL_ORIGIN = 'http://127.0.0.1:3483'
node apps/website/e2e/v82c-accessibility.cjs
```

This scans 22 learner states at 1440/390px in light/dark using installed axe WCAG 2.2 AA rules, walks the tab sequence (including visible/unobscured focus, skip controls and onboarding Escape/focus return), checks effective 24px targets, reduced motion, 200% root text and the 720px viewport equivalent of 200% desktop zoom. It checks available lesson text descriptions without revealing quiz answers. `V82C_ROUTES=lesson,review-quiz` selects states; `V82C_OUTPUT` selects screenshots and `results.json` (default: system temp `v82c-browser`). No database or real camera is contacted. Pair it with `topic-study`, `camera-practice`, `review-quiz`, and `v82b-onboarding` for interactive state changes; real screen-reader/device checks remain manual.
