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

`port9b-flutter-shots.cjs` only captures Flutter reference screenshots and is not part of the run.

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
