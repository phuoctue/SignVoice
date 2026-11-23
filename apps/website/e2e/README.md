# Public website checks

From the repository root, install the workspace and backend dependencies, build both apps, and run the browser checks.

```sh
npm ci
npm --prefix backend ci
npm run build
npm --prefix backend run build
npm run test:e2e --workspace @signvoice/website
```

- Install Playwright with Chromium in your test environment. If the workspace cannot resolve Playwright, set `W3_PLAYWRIGHT` to its local module path. `W3_CHROME` can point to an installed Chrome binary.
- Provide MongoDB 7.0.24 for `mongodb-memory-server-core` through its local cache or `MONGOMS_SYSTEM_BINARY`. The test starts a disposable database on loopback.
- Set `W3_FLUTTER_WEB` to a Flutter release directory, or use the repository's `build/web`. Build it with `--dart-define=API_BASE_URL=http://[::1]:3001/api/v1`. To reuse a build with a different API URL, set `W3_FLUTTER_API_ORIGIN` to the URL compiled into it, including `/api/v1`. The runner rewrites its temporary copy to match the Express test port.
- Free ports `[::1]:3001` for Express and `127.0.0.1:3002` for Next, or set `W3_API_PORT` and `W3_NEXT_PORT`. `W3_OUTPUT_DIR` enables screenshots. `W3_LIGHTHOUSE` may point to the local Lighthouse CLI entry for audits.

The MP4 and JPEG fixtures are solid-color frames generated locally for the managed media and byte-range checks.
The dictionary latency checks use 3,501 public fixtures and a loopback TCP proxy that adds 150 ms in each direction. The runner logs MongoDB execution plans, API timings, and the Express response timings for the streamed shell and completed page.

To check the local launcher, follow [Chạy local](../../../docs/LOCAL_DEVELOPMENT.md) and load either the seed or the real dictionary. Then run:

```powershell
$env:W3_LOCAL_ORIGIN = 'http://127.0.0.1:3002'
$env:W3_OUTPUT_DIR = Join-Path (Get-Location) 'output/playwright'
npm run test:e2e --workspace @signvoice/website
```

Set `W3_REAL_DICTIONARY=1` for the restored-data checks, including sample thumbnails, search, filtering and HTTP 206 video playback. Set `W3_LOCAL_SKIP_AI=1` when the launcher was started with `-SkipAi`. The local run opens guest sessions to verify logout and Back across Next and Flutter. It also checks persisted themes, keyboard navigation and both motion preferences. With `W3_OUTPUT_DIR` it writes `polish9-*.png` at widths 1440, 768 and 390, plus scroll and reduced-motion frames.

Default `/tu-dien` ordering (when `search` and `sort` are unset) presents a curated set of everyday starter words first (such as `xin chào`, `cảm ơn`, `tạm biệt`, `xin lỗi`), followed by alphabetical (`word_asc`) entries, without changing backend API contracts.

Run `node apps/website/e2e/next-port-3.cjs` against a running Next.js listener to check collections, favorites, inbox, profile, account actions and learning placeholders with intercepted API fixtures. Set `W3_LOCAL_ORIGIN` for the listener (default `http://127.0.0.1:45124`). Set `NEXT_PORT_3_SCREENSHOTS` to capture both themes. The account mutations run on browser fixtures.
