// Uses existing website/backend production builds and a disposable replica set; never reads the developer's .env.
// Run: node apps/website/e2e/session-stability.cjs (W3_PLAYWRIGHT may point to an existing installation).
// Add --http-only to exercise the real session client/API/database without a browser or Next process.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { createServer } = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../../..');
const backend = createRequire(path.join(root, 'backend/package.json'));

async function serve() {
  const { connectDatabase, disconnectDatabase } = backend('./dist/config/database.js');
  const { createApp } = backend('./dist/app.js');
  await connectDatabase();
  const app = await createApp();
  const server = app.listen(Number(process.env.PORT), '127.0.0.1');
  await once(server, 'listening');
  process.send('ready');
  process.once('message', async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await disconnectDatabase();
    process.exit(0);
  });
}

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function run() {
  const chromium = process.argv.includes('--http-only') ? undefined : require(process.env.W3_PLAYWRIGHT || 'playwright').chromium;
  const system = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|MONGOMS_SYSTEM_BINARY)$/i.test(key)));
  // The memory-server must not inherit database credentials or settings either.
  const chrome = process.env.W3_CHROME;
  process.env = { ...system, MONGOMS_RUNTIME_DOWNLOAD: 'false' };
  const { MongoMemoryReplSet } = backend('mongodb-memory-server-core');
  const { MongoClient } = backend('mongodb');
  const { startWebsite, nextOrigin } = backend('./scripts/test-website.cjs');
  const scratchRoot = path.join(os.tmpdir(), 'signvoice-tauth-fix3');
  fs.mkdirSync(scratchRoot, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(scratchRoot, 'session-'));
  fs.writeFileSync(path.join(scratch, 'empty.env'), '');
  let db, browser, server, stopWebsite, debugPage;
  const authFailures = [];
  const stopBackend = async () => {
    if (!server || server.exitCode !== null) return;
    const exit = once(server, 'exit');
    server.send('stop');
    const timer = setTimeout(() => server.kill(), 15000);
    try { await exit; } finally { clearTimeout(timer); }
  };
  try {
    db = await MongoMemoryReplSet.create({ instanceOpts: [{ ip: '127.0.0.1', launchTimeout: 30000, args: ['--wiredTigerCacheSizeGB', '0.25'] }],
      replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' }, binary: { version: '7.0.24' } });
    const apiPort = await freePort(), nextPort = await freePort();
    const origin = nextOrigin(apiPort);
    const environment = { ...system, NODE_ENV: 'test', SIGNVOICE_ENV_FILE: path.join(scratch, 'empty.env'),
      MONGODB_URI: db.getUri('signvoice_test_tauth'), PORT: String(apiPort),
      JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
      SESSION_CHAIN_MODE: 'compat', SESSION_CHAIN_CONTROL_DB: 'signvoice_test_control_tauth', SESSION_CHAIN_CONTROL_COLLECTION: 'transitions',
      NEXT_PROXY_ENABLED: 'true', NEXT_PROXY_ORIGIN: nextOrigin(nextPort), WEB_ORIGIN: origin, CORS_ALLOWED_ORIGINS: origin };
    const startBackend = async () => {
      server = fork(__filename, ['--backend'], { cwd: root, env: environment, windowsHide: true,
        execArgv: [], stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
      // Error bodies contain no credentials, but keep startup noise out of the test result.
      let diagnostic = '';
      server.stderr.on('data', value => { diagnostic = (diagnostic + value).slice(-4000); });
      const [message] = await Promise.race([once(server, 'message'), once(server, 'exit').then(() => { throw new Error(diagnostic || 'Backend exited'); })]);
      if (message !== 'ready') throw new Error(message.error || diagnostic);
    };
    await startBackend();
    console.log('Fixture: disposable backend ready');
    if (process.argv.includes('--http-only')) {
      const { createAppSession } = await import(pathToFileURL(path.join(root, 'apps/website/lib/app-session.ts')).href);
      const registered = await fetch(origin + '/api/v1/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'http-session@example.invalid', password: 'SessionStability123!', displayName: 'HTTP session fixture' }) });
      assert.equal(registered.status, 201);
      let cookie = registered.headers.get('set-cookie').split(';')[0];
      let refreshes = 0;
      let expiredReads = 0;
      const trace = [];
      let logoutCookie;
      let overlap = false, arrivals = 0, release;
      let refreshReplies = [];
      const both = new Promise(resolve => { release = resolve; });
      const expiredToken = backend('jsonwebtoken').sign({ userId: (await registered.json()).data.user.id, sessionType: 'ACCESS', role: 'USER', sid: 'expired-fixture',
        exp: Math.floor(Date.now() / 1000) - 1 }, environment.JWT_ACCESS_SECRET, { issuer: 'signvoice-api', audience: 'signvoice-app', algorithm: 'HS256' });
      const transport = async (url, init) => {
        trace.push(url.split('/').at(-1));
        if (url.endsWith('/logout')) logoutCookie = cookie;
        const headers = new Headers(init.headers);
        headers.set('Cookie', cookie);
        headers.set('Origin', origin);
        headers.set('User-Agent', 'TAUTH HTTP fixture');
        if (expiredReads > 0 && headers.has('Authorization')) { expiredReads--; headers.set('Authorization', `Bearer ${expiredToken}`); }
        if (url.endsWith('/refresh')) {
          refreshes++;
          if (overlap) { if (++arrivals === 2) release(); await both; }
        }
        const response = await fetch(origin + url, { ...init, headers });
        if (overlap && url.endsWith('/refresh')) refreshReplies.push((await response.clone().json()).data);
        if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        return response;
      };
      const a = createAppSession(() => assert.fail('unexpected logout'), transport);
      const b = createAppSession(() => assert.fail('unexpected logout'), transport);
      try {
        assert.equal((await a.restore(true)).status, 'ready');
        assert.equal((await b.restore(true)).status, 'ready');
        refreshes = 0;
        const me = () => a.request('/api/v1/auth/me', value => value);
        await Promise.all([me(), me(), me()]);
        assert.equal(refreshes, 1);
        console.log('PASS HTTP: two sessions sharing one cookie; three revoked-access reads recover with one refresh');
        refreshes = 0;
        expiredReads = 2;
        await Promise.all([me(), me()]);
        assert.equal(refreshes, 1);
        console.log('PASS HTTP: two expired-JWT reads recover with one refresh');
        await stopBackend();
        assert.equal((await a.restore(true)).status, 'unavailable');
        await startBackend();
        assert.equal((await a.restore(true)).status, 'ready');
        const restored = createAppSession(() => assert.fail('unexpected logout after restart'), transport);
        assert.equal((await restored.restore(true)).status, 'ready');
        restored.close();
        overlap = true; refreshes = 0;
        const c = createAppSession(() => assert.fail('overlapping tab expired'), transport, { channel: { addEventListener() {}, postMessage() {}, close() {} } });
        const d = createAppSession(() => assert.fail('overlapping tab expired'), transport, { channel: { addEventListener() {}, postMessage() {}, close() {} } });
        try {
          const results = await Promise.all([c.restore(true), d.restore(true)]);
          assert.deepEqual(results.map(result => result.status), ['ready', 'ready']);
          assert.equal(refreshes, 2, 'globally one refresh per tab');
          assert.equal(refreshReplies.length, 2);
          assert.equal(refreshReplies[0].accessToken, refreshReplies[1].accessToken);
          assert.equal(refreshReplies[0].refreshToken, refreshReplies[1].refreshToken);
          overlap = false;
          await Promise.all([c.request('/api/v1/auth/me', value => value), d.request('/api/v1/auth/me', value => value)]);
          assert.equal(refreshes, 2, 'both successor access tokens remain usable');
          console.log('PASS HTTP: overlapping clients with dropped broadcasts share one usable successor pair');
        } finally { c.close(); d.close(); }
        console.log('PASS HTTP: temporary network failure and backend process restart preserve the shared cookie/session');
        let receive;
        const loggingOut = createAppSession(() => assert.fail('unexpected logout notice'), transport, {
          channel: { addEventListener(_type, listener) { receive = listener; }, postMessage() {}, close() {} },
        });
        try {
          assert.equal((await loggingOut.restore(true)).status, 'ready');
          const expired = await fetch(origin + '/api/v1/auth/me', { headers: { Authorization: `Bearer ${expiredToken}` } });
          assert.equal(expired.status, 401);
          assert.equal((await expired.json()).error.code, 'AUTH_TOKEN_EXPIRED');
          receive({ data: { accessToken: expiredToken } });
          const oldCookie = cookie;
          trace.length = 0;
          await loggingOut.logout();
          assert.deepEqual(trace, ['refresh', 'logout'], 'one fresh bearer, one logout POST, no mutation replay');
          assert.equal(cookie, 'signvoice_refresh=', 'server expires the refresh cookie');
          for (const retained of [oldCookie, logoutCookie]) {
            const response = await fetch(origin + '/api/v1/auth/refresh', { method: 'POST',
              headers: { Cookie: retained, Origin: origin, 'User-Agent': 'TAUTH HTTP fixture', 'Content-Type': 'application/json' }, body: '{}' });
            assert.equal(response.status, 401, 'retained predecessor and successor cookies are both revoked');
          }
          console.log('PASS HTTP: expired-JWT explicit logout refreshes once, logs out once, clears cookie and revokes retained cookies');
        } finally { loggingOut.close(); }
        for (const status of [429, 503]) {
          for (const expiredAccess of [false, true]) {
            const login = await fetch(origin + '/api/v1/auth/login', { method: 'POST',
              headers: { 'Content-Type': 'application/json', Origin: origin, 'User-Agent': 'TAUTH HTTP fixture' },
              body: JSON.stringify({ email: 'http-session@example.invalid', password: 'SessionStability123!' }) });
            assert.equal(login.status, 200);
            cookie = login.headers.get('set-cookie').split(';')[0];
            let denyRefresh = false, denials = 0, posts = 0, receiveToken;
            const client = createAppSession(() => assert.fail('unexpected expiry notice'), async (url, init) => {
              if (url.endsWith('/refresh') && denyRefresh) {
                denials++;
                return Response.json({ success: false, error: { code: 'TEMPORARY' } }, { status });
              }
              if (url.endsWith('/logout')) posts++;
              return transport(url, init);
            }, { channel: { addEventListener(_type, listener) { receiveToken = listener; }, postMessage() {}, close() {} } });
            try {
              assert.equal((await client.restore(true)).status, 'ready');
              if (expiredAccess) receiveToken({ data: { accessToken: expiredToken } });
              const retainedCookie = cookie;
              denyRefresh = true;
              assert.equal(await client.logout(), !expiredAccess);
              assert.equal(denials, expiredAccess ? 3 : 0);
              assert.equal(posts, expiredAccess ? 0 : 1);
              if (expiredAccess) {
                assert.equal(cookie, retainedCookie, 'failed refresh leaves server session explicitly unconfirmed');
                denyRefresh = false;
                assert.equal(await client.logout(), true);
                assert.equal(posts, 1);
              }
              assert.equal(cookie, 'signvoice_refresh=');
              const replay = await fetch(origin + '/api/v1/auth/refresh', { method: 'POST',
                headers: { Cookie: retainedCookie, Origin: origin, 'User-Agent': 'TAUTH HTTP fixture', 'Content-Type': 'application/json' }, body: '{}' });
              assert.equal(replay.status, 401);
              console.log(`PASS HTTP: refresh ${status}, ${expiredAccess ? 'expired' : 'valid'} access, bounded attempts and confirmed cookie revocation`);
            } finally { client.close(); }
          }
        }
      } finally { a.close(); b.close(); }
      return;
    }
    stopWebsite = await startWebsite(root, nextPort, apiPort, origin);
    browser = await chromium.launch({ executablePath: chrome });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    context.setDefaultTimeout(60000);
    context.on('response', async response => {
      if (response.status() === 401) authFailures.push({path: new URL(response.url()).pathname,
        code: (await response.json().catch(() => null))?.error?.code});
    });
    context.setDefaultNavigationTimeout(90000);
    const email = 'session-stability@example.invalid', password = 'SessionStability123!';
    const registered = await context.request.post(origin + '/api/v1/auth/register', { data: { email, password, displayName: 'Session fixture' } });
    assert.equal(registered.status(), 201);
    const data = (await registered.json()).data;
    await context.addInitScript(({ id }) => {
      localStorage.setItem('flutter.user_id', JSON.stringify(id));
      localStorage.setItem('flutter.user_role', JSON.stringify('USER'));
    }, { id: data.user.id });
    const a = await context.newPage(), b = await context.newPage();
    debugPage = a;
    // Both tabs deliberately miss broadcasts, including the refresh announcements.
    for (const page of [a, b]) await page.addInitScript(() => {
      const Channel = window.BroadcastChannel;
      window.BroadcastChannel = class extends Channel {
        addEventListener(type, ...args) { if (type !== 'message') super.addEventListener(type, ...args); }
      };
    });
    let globalRefreshes = 0, initialArrivals = 0;
    let releaseInitial;
    const initialBoth = new Promise(resolve => { releaseInitial = resolve; });
    const initialReplies = [];
    context.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/auth/refresh') globalRefreshes++; });
    await context.route('**/api/v1/auth/refresh', async route => {
      if (++initialArrivals === 2) releaseInitial();
      await initialBoth;
      // Both held browser requests carry the original shared cookie.
      const response = await route.fetch();
      initialReplies.push((await response.json()).data);
      await route.fulfill({response});
    });
    const ready = page => page.getByTestId('app-account-menu').waitFor({ timeout: 30000 });
    await Promise.all([
      a.goto(origin + '/app/giao-vien/hoc-sinh?class=' + 'a'.repeat(24), { waitUntil: 'domcontentloaded' }),
      b.goto(origin + '/app', { waitUntil: 'domcontentloaded' }),
    ]);
    await Promise.all([ready(a), ready(b)]);
    assert.equal(globalRefreshes, 2);
    assert.equal(initialReplies.length, 2);
    assert.equal(initialReplies[0].accessToken, initialReplies[1].accessToken);
    assert.equal(initialReplies[0].refreshToken, initialReplies[1].refreshToken);
    await context.unroute('**/api/v1/auth/refresh');
    assert.ok(!a.url().includes('dang-nhap') && !b.url().includes('dang-nhap'));
    console.log('PASS: overlapping browser tabs with dropped broadcasts use one successor pair; two global refresh calls');
    // Rotate once outside the clients so A now has revoked access.
    await context.request.post(origin + '/api/v1/auth/refresh', { headers: { Origin: origin }, data: {} });
    let refreshes = 0;
    a.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/auth/refresh') refreshes++; });
    // A still holds its revoked access token. Trigger several protected reads from the profile.
    await a.getByTestId('app-account-menu').click();
    await a.locator('a[href="/app/ho-so"]').last().click();
    await a.waitForURL('**/app/ho-so');
    await a.getByRole('heading', { name: 'Session fixture', exact: true }).waitFor();
    assert.equal(refreshes, 1, 'parallel expired/revoked reads share a single refresh');
    assert.ok(!a.url().includes('dang-nhap'));
    console.log('PASS: two tabs with missed broadcasts recover revoked access with one refresh');

    // Direct simultaneous cookie requests exercise the existing short, context-bound backend grace.
    const refresh = () => context.request.post(origin + '/api/v1/auth/refresh', { headers: { Origin: origin }, data: {} });
    const [first, second] = await Promise.all([refresh(), refresh()]);
    assert.deepEqual([first.status(), second.status()], [200, 200]);
    assert.equal((await first.json()).data.refreshToken, (await second.json()).data.refreshToken);
    const cookie = (await context.cookies()).find(row => row.name === 'signvoice_refresh');
    assert.ok(cookie.httpOnly && cookie.sameSite === 'Strict' && cookie.path === '/api/v1/auth');
    console.log('PASS: parallel real HTTP refreshes return one successor pair; HttpOnly/Strict/path retained');

    await b.close();
    await stopBackend();
    await startBackend();
    let verifications = 0;
    await a.route('**/api/v1/auth/refresh', async route => {
      if (++verifications === 1) return route.fulfill({ status: 503, contentType: 'application/json',
        body: JSON.stringify({ success: false, error: { code: 'UNAVAILABLE' } }) });
      await route.continue();
    });
    await a.reload({ waitUntil: 'domcontentloaded' });
    await ready(a);
    assert.ok(verifications >= 2 && !a.url().includes('dang-nhap'));
    await a.unroute('**/api/v1/auth/refresh');
    console.log('PASS: backend process restart preserves cookie/session and automatic recovery');

    let checks = 0;
    await a.route('**/api/v1/auth/me', route => { checks++; return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'UNAVAILABLE' } }) }); });
    await a.reload({ waitUntil: 'domcontentloaded' });
    await a.getByTestId('app-session-error').waitFor();
    await a.waitForTimeout(2200);
    assert.equal(checks, 2, 'one automatic retry, no reload loop');
    const panel = a.getByTestId('app-session-error');
    assert.equal(await panel.evaluate(node => getComputedStyle(node).display), 'grid');
    await a.keyboard.press('Tab');
    assert.equal(await a.getByRole('button', { name: 'Thử lại', exact: true }).evaluate(node => node === document.activeElement), true);
    await a.unroute('**/api/v1/auth/me');
    await a.keyboard.press('Enter');
    await ready(a);
    assert.ok(!a.url().includes('dang-nhap'));
    assert.equal(await a.evaluate(() => Object.keys(localStorage).some(key => /(?:access|refresh)[_-]?token/i.test(key))), false);
    console.log('PASS: persistent 503 shows styled keyboard retry; automatic retry bounded; credentials absent from localStorage');
    // A current bearer must log out even while refresh is rate-limited.
    await a.route('**/api/v1/auth/refresh', route => route.fulfill({ status: 429, contentType: 'application/json',
      body: JSON.stringify({ success: false, error: { code: 'RATE_LIMITED' } }) }));
    const retained = (await context.cookies()).find(row => row.name === 'signvoice_refresh');
    const userAgent = await a.evaluate(() => navigator.userAgent);
    refreshes = 0;
    let logoutPosts = 0;
    a.on('request', req => { if (new URL(req.url()).pathname === '/api/v1/auth/logout') logoutPosts++; });
    await a.getByTestId('app-account-menu').click();
    const loggedOut = a.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/auth/logout' && response.status() === 200);
    await a.getByTestId('app-logout').click();
    assert.equal((await loggedOut).status(), 200);
    await a.waitForURL(origin + '/');
    assert.equal(refreshes, 0);
    assert.equal(logoutPosts, 1);
    await a.unroute("**/api/v1/auth/refresh");
    assert.equal((await context.cookies()).some(row => row.name === 'signvoice_refresh'), false);
    const replay = await context.request.post(origin + '/api/v1/auth/refresh', { data: {}, headers: {
      Origin: origin, Cookie: `${retained.name}=${retained.value}`, 'User-Agent': userAgent,
    } });
    assert.equal(replay.status(), 401);
    console.log('PASS: valid-access browser logout bypasses denied refresh, confirms one POST, clears cookie and rejects retained refresh');
    const login = await context.request.post(origin + '/api/v1/auth/login', { data: { email, password } });
    assert.equal(login.status(), 200);
    await a.goto(origin + '/app', { waitUntil: 'domcontentloaded' });
    await ready(a);
    let refreshDenials = 0, logoutDenials = 0;
    const warningLogs = [];
    a.on('console', message => { if (message.type() === 'warning') warningLogs.push(message.text()); });
    await a.route('**/api/v1/auth/refresh', route => {
      refreshDenials++;
      return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'RATE_LIMITED' } }) });
    });
    await a.route('**/api/v1/auth/logout', route => {
      logoutDenials++;
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'UNAVAILABLE' } }) });
    });
    await a.getByTestId('app-account-menu').click();
    await a.getByTestId('app-logout').click();
    await a.getByRole('heading', { name: 'Chưa xác nhận được đăng xuất trên máy chủ' }).waitFor();
    assert.equal(refreshDenials, 0, 'valid access sends logout immediately');
    assert.equal(logoutDenials, 3, 'logout transient retries are bounded');
    assert.ok((await context.cookies()).some(row => row.name === 'signvoice_refresh'), 'failure does not claim cookie removal');
    assert.equal(await a.getByTestId('app-account-menu').count(), 0, 'protected shell removed');
    assert.equal(await a.evaluate(() => localStorage.getItem('flutter.user_id')), null);
    await a.getByRole('button', { name: 'Thử lại', exact: true }).focus();
    await a.keyboard.press('Enter');
    await a.getByRole('heading', { name: 'Chưa xác nhận được đăng xuất trên máy chủ' }).waitFor();
    assert.equal(refreshDenials, 3, 'explicit retry without access has bounded refresh attempts');
    assert.equal(logoutDenials, 3);
    assert.ok(warningLogs.some(line => line.includes('Server logout could not be confirmed')));
    await a.unroute('**/api/v1/auth/refresh');
    await a.unroute('**/api/v1/auth/logout');
    await a.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await a.waitForURL(origin + '/');
    assert.equal((await context.cookies()).some(row => row.name === 'signvoice_refresh'), false);
    console.log('PASS: logout 503/refresh 429 show visible failure, clear local session, log, bound retries and allow keyboard retry to confirmed server logout');
  } catch (error) {
    process.exitCode = 1;
    console.error('E2E failed before cleanup:', error.message, authFailures);
    if (debugPage && !debugPage.isClosed()) console.error('Fixture page:', debugPage.url(),
      await debugPage.locator('body').innerText({ timeout: 1000 }).then(value => value.slice(0, 700)).catch(() => 'Body unavailable'));
    throw error;
  } finally {
    await browser?.close();
    stopWebsite?.();
    await stopBackend();
    if (db) {
      // Let Windows finish WiredTiger shutdown before memory-server removes its disposable folder.
      const exits = db.servers.map(item => once(item.instanceInfo.instance.mongodProcess, 'exit'));
      const client = new MongoClient(db.getUri('admin'), { serverSelectionTimeoutMS: 5000 });
      try { await client.db('admin').command({ shutdown: 1, force: true }); } catch (error) { if (!/closed|ECONNRESET/.test(error.message)) throw error; }
      finally { await client.close(); }
      await Promise.all(exits);
      await db.stop();
    }
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

(process.argv.includes('--backend') ? serve() : run()).catch(error => {
  if (process.send) { process.send({ error: error.message }); process.exit(1); }
  console.error(error); process.exitCode = 1;
});
