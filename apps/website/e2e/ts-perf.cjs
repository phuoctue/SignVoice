// Local production baseline. Browser cache stays enabled: fixtures run on HTTP, not page.route().
// node e2e/ts-perf.cjs builds HEAD, then runs 90 sequential 120-second samples (~3 hours).
// --reuse-build verifies the saved SHA/BUILD_ID; --smoke is a short diagnostic, never baseline evidence.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {spawn, execFileSync} = require('node:child_process');
const {measureBuild} = require('../scripts/X11-measure-build.cjs');
const website = path.resolve(__dirname, '..');
const root = path.resolve(website, '../..');
const id = n => n.toString(16).padStart(24, '0');
const collectionId = id(7000), code = 'a'.repeat(32), topicId = id(2000);
const media = `/sign-media/${'a'.repeat(64)}`;
const words = Array.from({length: 20}, (_, n) => ({_id: id(7100 + n), word: `Ký hiệu ${n + 1}`,
  definition: 'Dữ liệu giả để đo hiệu năng.', videoUrl: `${media}.mp4`, thumbnailUrl: `${media}-3.jpg`,
  categoryId: {_id: topicId, name: 'Gia đình'}, isPersonal: false, captionRegion: 'none'}));
const collection = n => ({_id: id(7000 + n), name: `Bộ dạy ${n + 1}`, wordCount: 20,
  libraryWordCount: 20, personalWordCount: 0, shareCode: code});
const screens = [
  ['home', '/app', '[data-testid="app-home"]'],
  ['learning', '/app/tu-dien', '[data-testid="hub-tree-child"]'],
  ['teacher', '/app/giao-vien', '.teacher-collection-card'],
  ['prepare', `/app/giao-vien/chuan-bi?collection=${collectionId}`, '.teacher-sign input[type=checkbox]', 'select'],
  ['slides', `/app/giao-vien/trinh-chieu?collection=${collectionId}&mode=intro&share=0`, '[data-testid="present-term"]', 'slide'],
  ['students', '/app/giao-vien/hoc-sinh', '.class-card'],
  ['my-classes', '/app/lop-cua-toi', '.class-panel h2'],
  ['shared', `/bo-suu-tap/chia-se/${code}`, '[data-testid="shared-public-words"]'],
  ['dictionary-slides', `/tu-dien/trinh-chieu?categoryId=${topicId}`, '[data-testid="present-term"]', 'slide'],
];
const network = {offline: false, latency: 150, downloadThroughput: 1_600_000 / 8,
  uploadThroughput: 750_000 / 8, connectionType: 'cellular4g'};
function selectScreens(argv = []) {
  const names = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--screen') {
      const value = argv[++i];
      assert.ok(value && !value.startsWith('--'), 'Missing value for --screen');
      names.push(...value.split(','));
    } else if (arg.startsWith('--screen=')) {
      const value = arg.slice('--screen='.length);
      assert.ok(value, 'Missing value for --screen');
      names.push(...value.split(','));
    }
  }
  if (!names.length) return screens;
  const valid = new Map(screens.map(screen => [screen[0], screen]));
  const wanted = [...new Set(names.map(name => name.trim()).filter(Boolean))];
  assert.ok(wanted.length, 'Missing value for --screen');
  for (const name of wanted) {
    assert.ok(valid.has(name), `Unknown --screen "${name}". Valid: ${[...valid.keys()].join(', ')}`);
  }
  return wanted.map(name => valid.get(name));
}
function percentile(values, fraction) {
  assert.ok(values.length && values.every(Number.isFinite));
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  return (fs.existsSync(cache) ? fs.readdirSync(cache) : [])
    .map(entry => path.join(cache, entry, 'node_modules', name)).find(file => fs.existsSync(file)) || name;
}
function git(...args) {return execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();}
function assertBuildInputs(repo, sha) {
  const run = (...args) => execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim();
  assert.equal(run('rev-parse', 'HEAD'), sha, 'HEAD changed during build');
  // Include config, public assets and workspace dependencies, including staged and new files.
  const inputs = ['apps/website', 'packages/api-client', 'package.json', 'package-lock.json', '.npmrc',
    ':(exclude)apps/website/e2e/perf-baseline'];
  assert.equal(run('status', '--porcelain', '--untracked-files=all', '--', ...inputs), '', 'Build inputs must match HEAD (staged, unstaged and untracked)');
  assert.equal(run('ls-files', '--others', '--ignored', '--exclude-standard', '--', 'apps/website/.env*'), '', 'Local Next environment files must be removed for an exact-SHA build');
}
function verifyBuild(repo, sha, build, buildId) {
  assertBuildInputs(repo, sha);
  assert.equal(build.cleanInputsVersion, 1, 'Rebuild required: clean build inputs were not verified');
  assert.equal(build.sha, sha, 'Build SHA differs from HEAD');
  assert.equal(build.buildId, buildId, 'Build ID differs from marker');
}
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const close = server => new Promise(resolve => {server.closeAllConnections(); server.close(resolve);});

// Adapt the existing learning fixtures to a real loopback server; keep their init scripts unchanged.
async function fixtureServer(fixtures) {
  const handlers = [], init = [];
  await fixtures({addInitScript: async (...args) => init.push(args),
    route: async (pattern, handler) => handlers.push({pattern, handler})});
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname;
      const ok = data => {res.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'}); res.end(JSON.stringify({success: true, data}));};
      if (p === '/api/v1/realtime') {
        res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store'});
        res.write(': connected\n\n');
        const timer = setInterval(() => res.write(': heartbeat\n\n'), 15000);
        res.on('close', () => clearInterval(timer)); return;
      }
      if (p === '/api/v1/auth/me') return ok({id: id(9999), displayName: 'Giáo viên mẫu',
        isGuest: false, role: 'USER', permissions: ['teacher:use']});
      if (p === '/api/v1/teachers/onboarding') return ok({understood: true});
      if (p === '/api/v1/users/navigation-counts') return ok({});
      if (p === '/api/v1/collection-teaching/owned') return ok({items: Array.from({length: 10}, (_, n) => collection(n)), pagination: {total: 10, pages: 1, page: 1}});
      if (p === '/api/v1/collection-teaching/granted') return ok({items: [], pages: 1, page: 1});
      if (/^\/api\/v1\/(collection-teaching|sign-collections)\/[a-f0-9]{24}(\/lesson)?$/.test(p) || p === `/api/v1/shared-collections/${code}`) {
        const page = Number(url.searchParams.get('page') || 1);
        const paged = p.includes('collection-teaching');
        return ok({collection: collection(0), items: paged ? words.slice((page - 1) * 10, page * 10) : words,
          pagination: {total: 20, pages: paged ? 2 : 1, page}, readOnly: false, attribution: '', shareCode: code});
      }
      if (p === '/api/v1/dictionary') {res.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'}); return res.end(JSON.stringify({success: true, data: words, pagination: {total: 20}}));}
      if (p === '/api/v1/classes') return ok({items: [{id: id(8000), name: 'Lớp mẫu', description: 'Dữ liệu giả', joinMode: 'OPEN', status: 'ACTIVE', studentCount: 5, pendingCount: 0, joinCodeActive: true}], nextCursor: null});
      if (p === '/api/v1/me/classes') return ok({items: [{classId: id(8000), name: 'Lớp mẫu', teacherName: 'Cô Mai', teacherVerified: true,
        role: 'STUDENT', state: 'ACTIVE', classAlias: 'Hoa', archived: false, suspended: false, consentCurrent: true, consentVersion: '2026-12-11'}], invitations: []});
      const match = handlers.find(({pattern}) => pattern === '**/sign-media/**' ? p.startsWith('/sign-media/') : p.startsWith('/api/v1/'));
      if (!match) {res.writeHead(404); return res.end();}
      await match.handler({request: () => ({url: () => url.href, method: () => req.method}),
        fulfill: async value => {
          const body = value.json === undefined ? value.body : JSON.stringify(value.json);
          res.writeHead(value.status || 200, {'content-type': value.contentType || 'application/json',
            'cache-control': p.startsWith('/sign-media/') ? 'public, max-age=31536000, immutable' : 'no-store'});
          res.end(body);
        }});
    } catch (error) {res.writeHead(500); res.end(String(error));}
  });
  return {server, init, port: await listen(server)};
}

function observers() {
  window.__tsPerf = {lcp: null, events: []};
  new PerformanceObserver(list => {for (const entry of list.getEntries()) window.__tsPerf.lcp = entry.startTime;})
    .observe({type: 'largest-contentful-paint', buffered: true});
  new PerformanceObserver(list => {for (const entry of list.getEntries()) if (entry.interactionId)
    window.__tsPerf.events.push({name: entry.name, start: entry.startTime, duration: entry.duration, interactionId: entry.interactionId});})
    .observe({type: 'event', buffered: true, durationThreshold: 16});
}
async function interaction(page, action) {
  if (!action) return {status: 'not-applicable', latencyMs: null};
  const from = await page.evaluate(() => performance.now());
  if (action === 'select') {
    const checkbox = page.locator('.teacher-sign input[type=checkbox]').first();
    assert.equal(await checkbox.isChecked(), true); await checkbox.click();
    assert.equal(await checkbox.isChecked(), false);
  } else {
    const term = page.getByTestId('present-term'), before = await term.innerText();
    await page.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).click();
    await page.waitForFunction(value => document.querySelector('[data-testid="present-term"]')?.textContent !== value, before);
    assert.notEqual(await term.innerText(), before);
  }
  await page.waitForTimeout(250);
  const entries = await page.evaluate(from => window.__tsPerf.events.filter(event => event.start >= from), from);
  // Event Timing suppresses durations below 16 ms; absence is censored, never invented as zero.
  return {status: entries.length ? 'measured' : 'below-16ms', latencyMs: entries.length ? Math.max(...entries.map(entry => entry.duration)) : null, entries};
}
async function sample(browser, origin, init, screen, cache, run, durationMs) {
  const [name, route, ready, action] = screen;
  const context = await browser.newContext({viewport: {width: 360, height: 800}, locale: 'vi-VN', serviceWorkers: 'block'});
  try {
    for (const args of init) await context.addInitScript(...args);
    await context.addInitScript(observers);
    const page = await context.newPage(), errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', {urls: ['https://*', 'http://localhost:*']});
    await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
    await cdp.send('Network.emulateNetworkConditions', network);
    await cdp.send('Network.setCacheDisabled', {cacheDisabled: false});
    if (cache === 'warm') {
      await page.goto(origin + route, {waitUntil: 'domcontentloaded'});
      await page.locator(ready).first().waitFor({timeout: 60000});
      await page.waitForTimeout(5000);
      await page.goto(origin + '/health');
    }
    const requests = new Map(), gets = {}, apiGets = {};
    let jsBytes = 0, videoBytes = 0, cachedScripts = 0;
    cdp.on('Network.requestWillBeSent', event => {
      requests.set(event.requestId, {url: event.request.url, type: event.type, cached: false});
      if (!event.request.url.startsWith(origin + '/')) {if (/^https?:/.test(event.request.url)) external.push(event.request.url); return;}
      if (event.request.method === 'GET') {
        const p = new URL(event.request.url).pathname;
        gets[p] = (gets[p] || 0) + 1;
        if (p.startsWith('/api/')) apiGets[p] = (apiGets[p] || 0) + 1;
      }
    });
    cdp.on('Network.requestServedFromCache', event => {const item = requests.get(event.requestId); if (item) item.cached = true;});
    cdp.on('Network.responseReceived', event => {
      const item = requests.get(event.requestId);
      if (item) {item.type = event.type; item.mime = event.response.mimeType; item.cached ||= event.response.fromDiskCache || event.response.fromPrefetchCache;}
    });
    cdp.on('Network.loadingFinished', event => {
      const item = requests.get(event.requestId); if (!item) return;
      if (item.type === 'Script') {if (item.cached) cachedScripts++; else jsBytes += event.encodedDataLength;}
      if (item.mime?.startsWith('video/')) videoBytes += item.cached ? 0 : event.encodedDataLength;
    });
    const started = Date.now();
    const response = await page.goto(origin + route, {waitUntil: 'domcontentloaded'});
    assert.equal(response.status(), 200, `${name}: HTTP`);
    await page.locator(ready).first().waitFor({timeout: 60000});
    await page.waitForTimeout(5000);
    const eventTiming = await interaction(page, action);
    await page.waitForTimeout(Math.max(0, durationMs - (Date.now() - started)));
    const navigation = await page.evaluate(() => {
      const entry = performance.getEntriesByType('navigation')[0];
      return {ttfbMs: entry.responseStart - entry.requestStart, lcpMs: window.__tsPerf.lcp};
    });
    assert.ok(navigation.ttfbMs > 0 && navigation.lcpMs > 0, `${name}: missing navigation/LCP`);
    assert.deepEqual(errors, [], `${name}: runtime errors`);
    assert.deepEqual(external, [], `${name}: unexpected external requests`);
    if (cache === 'warm') assert.ok(cachedScripts > 0, `${name}: cache was not warmed`);
    return {name, route, cache, run, elapsedMs: Date.now() - started, ...navigation, eventTiming,
      getCount: Object.values(gets).reduce((a, b) => a + b, 0), apiGetCount: Object.values(apiGets).reduce((a, b) => a + b, 0),
      jsBytes, videoBytes, cachedScripts, gets, apiGets};
  } finally {await context.close();}
}
function summary(samples) {
  return screens.flatMap(([name, route]) => ['cold', 'warm'].flatMap(cache => {
    const rows = samples.filter(row => row.name === name && row.cache === cache); if (!rows.length) return [];
    const stats = key => ({median: percentile(rows.map(row => row[key]), .5), p75: percentile(rows.map(row => row[key]), .75)});
    const latencies = rows.map(row => row.eventTiming).filter(value => value.status !== 'not-applicable');
    const eventStats = fraction => ({
      lower: percentile(latencies.map(value => value.latencyMs ?? 0), fraction),
      upper: percentile(latencies.map(value => value.latencyMs ?? 16), fraction),
    });
    return [{name, route, cache, runs: rows.length, ttfbMs: stats('ttfbMs'), lcpMs: stats('lcpMs'),
      eventTimingMs: latencies.length ? {median: eventStats(.5), p75: eventStats(.75), censoredBelow16: latencies.filter(value => value.status === 'below-16ms').length} : null,
      eventTimingStatus: rows.map(row => row.eventTiming.status), getCount: stats('getCount'), apiGetCount: stats('apiGetCount'),
      jsBytes: stats('jsBytes'), videoBytes: stats('videoBytes')}];
  }));
}
async function main() {
  assert.equal(percentile([5, 1, 3, 2, 4], .5), 3);
  assert.equal(percentile([5, 1, 3, 2, 4], .75), 4);
  assert.throws(() => percentile([], .5));
  const checkRows = Array.from({length: 5}, (_, n) => ({name: 'home', cache: 'cold',
    ttfbMs: n + 1, lcpMs: n + 1, getCount: 1, apiGetCount: 1, jsBytes: 1, videoBytes: 0,
    eventTiming: {status: n < 3 ? 'below-16ms' : 'measured', latencyMs: n < 3 ? null : 32}}));
  const checked = summary(checkRows)[0];
  assert.deepEqual(checked.eventTimingMs.median, {lower: 0, upper: 16});
  assert.deepEqual(checked.eventTimingMs.p75, {lower: 32, upper: 32});
  assert.equal(checked.eventTimingMs.censoredBelow16, 3);
  assert.deepEqual(checked.ttfbMs, {median: 3, p75: 4});
  if (process.argv.includes('--self-test')) {console.log('PASS percentile, empty sample and censored Event Timing checks'); return;}
  const sha = git('rev-parse', 'HEAD');
  assertBuildInputs(root, sha);
  const smoke = process.argv.includes('--smoke');
  const selected = selectScreens(process.argv.slice(2));
  const filtered = selected.length !== screens.length;
  const output = path.join(__dirname, 'perf-baseline'); fs.mkdirSync(output, {recursive: true});
  // web-performance has import-time output-directory setup; keep that incidental output in TEMP.
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'signvoice-tsperf1-'));
  process.env.PERF_OUTPUT_DIR = temporary; process.env.PERF_SCREENSHOT_DIR = temporary;
  const {fixtures} = require('./web-performance.cjs');
  const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
  const fixture = await fixtureServer(fixtures);
  const nextPath = require.resolve('next/dist/bin/next');
  const nextEnv = {...process.env, API_INTERNAL_ORIGIN: `http://127.0.0.1:${fixture.port}`, NEXT_TELEMETRY_DISABLED: '1'};
  let child, proxy, browser;
  try {
    if (!process.argv.includes('--reuse-build')) {
      execFileSync(process.execPath, [path.join(path.dirname(require.resolve('typescript/package.json')), 'bin/tsc')], {cwd: path.join(root, 'packages/api-client'), stdio: 'inherit'});
      execFileSync(process.execPath, [path.join(website, 'scripts/asl-assets.mjs')], {cwd: website, stdio: 'inherit'});
      execFileSync(process.execPath, [nextPath, 'build'], {cwd: website, stdio: 'inherit', env: nextEnv});
      assertBuildInputs(root, sha);
      fs.writeFileSync(path.join(website, '.next/ts-perf-build.json'), JSON.stringify({sha, cleanInputsVersion: 1, buildId: fs.readFileSync(path.join(website, '.next/BUILD_ID'), 'utf8').trim()}));
    }
    const build = JSON.parse(fs.readFileSync(path.join(website, '.next/ts-perf-build.json')));
    verifyBuild(root, sha, build, fs.readFileSync(path.join(website, '.next/BUILD_ID'), 'utf8').trim());
    const reservation = http.createServer(); const nextPort = await listen(reservation); await close(reservation);
    child = spawn(process.execPath, [nextPath, 'start', '--hostname', '127.0.0.1', '--port', String(nextPort)], {cwd: website, stdio: 'inherit', env: nextEnv});
    for (let i = 0; ; i++) {
      try {await fetch(`http://127.0.0.1:${nextPort}/health`); break;} catch {assert.ok(i < 120 && child.exitCode === null, 'Next listener failed'); await new Promise(resolve => setTimeout(resolve, 500));}
    }
    proxy = http.createServer((req, res) => {
      const fixtureRequest = /^\/(api\/|sign-media\/)/.test(req.url);
      const upstream = http.request({hostname: '127.0.0.1', port: fixtureRequest ? fixture.port : nextPort, path: req.url, method: req.method,
        headers: {...req.headers, host: `127.0.0.1:${fixtureRequest ? fixture.port : nextPort}`}}, reply => {res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);});
      upstream.on('error', error => {res.writeHead(502); res.end(error.message);});
      res.on('close', () => upstream.destroy()); req.pipe(upstream);
    });
    const port = await listen(proxy), origin = `http://127.0.0.1:${port}`;
    browser = await chromium.launch({headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args: ['--disable-background-networking', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    const result = {sha, buildId: build.buildId, buildGuard: {...build, verifiedAt: new Date().toISOString()}, createdAt: new Date().toISOString(), complete: false,
      chrome: browser.version(), node: process.version, host: {platform: os.platform(), release: os.release(), cpu: os.cpus()[0]?.model, logicalCores: os.cpus().length},
      mode: smoke ? 'smoke-NOT-BASELINE' : filtered ? 'screen-subset' : 'baseline', ...(filtered ? {selectedScreens: selected.map(screen => screen[0])} : {}),
      viewport: {width: 360, height: 800}, cpuRate: 4, network,
      durationMs: smoke ? 8000 : 120000, runs: smoke ? 1 : 5, fixture: '10 owned collections; 20 signs / 2 lesson pages; 1 class; stable SSE heartbeat; local sign.mp4/sign.jpg',
      buildSizes: measureBuild(path.join(website, '.next')), machineLoad: [], samples: [], summary: []};
    const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
    const file = path.join(output, smoke ? 'smoke.json' : filtered ? `screen-${selected.map(screen => screen[0]).join('-')}-${stamp}.json` : `baseline-${stamp}.json`);
    for (const screen of selected) for (const cache of ['cold', 'warm']) for (let run = 1; run <= result.runs; run++) {
      if (cache === 'cold' && run === 1) {
        const before = os.cpus(), started = Date.now();
        await new Promise(resolve => setTimeout(resolve, 1000));
        const after = os.cpus();
        const total = cpus => cpus.reduce((sum, cpu) => sum + Object.values(cpu.times).reduce((a, b) => a + b, 0), 0);
        const idle = cpus => cpus.reduce((sum, cpu) => sum + cpu.times.idle, 0);
        const cpuBusyPercent = 100 * (1 - (idle(after) - idle(before)) / (total(after) - total(before)));
        assert.ok(Number.isFinite(cpuBusyPercent) && cpuBusyPercent >= 0 && cpuBusyPercent <= 100);
        result.machineLoad.push({screen: screen[0], recordedAt: new Date().toISOString(), elapsedMs: Date.now() - started,
          cpuBusyPercent, freeMemoryBytes: os.freemem(), totalMemoryBytes: os.totalmem()});
        console.log(`LOAD ${screen[0]}: ${cpuBusyPercent.toFixed(1)}% host CPU busy`);
      }
      const row = await sample(browser, origin, fixture.init, screen, cache, run, result.durationMs);
      result.samples.push(row); result.summary = summary(result.samples);
      fs.writeFileSync(file, JSON.stringify(result, null, 2));
      console.log(`PASS ${row.name}/${cache}/${run}: TTFB ${row.ttfbMs.toFixed(0)} LCP ${row.lcpMs.toFixed(0)} ms; ${row.apiGetCount} API GET; ${row.jsBytes} JS bytes`);
    }
    assert.equal(result.samples.length, selected.length * 2 * result.runs);
    verifyBuild(root, sha, build, fs.readFileSync(path.join(website, '.next/BUILD_ID'), 'utf8').trim());
    result.buildGuard.verifiedAfterSamplesAt = new Date().toISOString();
    result.complete = true; result.completedAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(result, null, 2));
    console.log(`PASS ${result.samples.length} samples: ${file}`);
  } finally {
    if (browser) await browser.close();
    if (proxy) await close(proxy);
    if (child) {child.kill(); await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));}
    await close(fixture.server);
    fs.rmdirSync(temporary);
  }
}
if (require.main === module) main().catch(error => {console.error(error); process.exitCode = 1;});
module.exports = {percentile, summary, screens, selectScreens, assertBuildInputs, verifyBuild};
