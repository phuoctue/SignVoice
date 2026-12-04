const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { createServer } = require('node:http');
const { createRequire } = require('node:module');
const path = require('node:path');

const root = path.resolve(__dirname, '../../..');
const backend = createRequire(path.join(root, 'backend/package.json'));
const scratch = process.env.TEMP;
assert.ok(scratch && scratch.includes('V136'), 'Set TEMP/TMP to the V136 scratch directory');
fs.mkdirSync(scratch, { recursive: true });
const dummy = path.join(scratch, 'dummy-config');
fs.writeFileSync(dummy, '');
process.env.SIGNVOICE_ENV_FILE = dummy;
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/signvoice_test_v136';
backend('tsx/cjs');
const express = backend('express');
const { createNextPublicProxy } = backend('./src/next-public-proxy.ts');
const { chromium } = require(process.env.W3_PLAYWRIGHT || 'playwright');
const images = process.env.V136_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const user = { id: '0123456789abcdef01234567', role: 'ADMIN', displayName: 'Quản trị QA', email: 'qa@example.invalid', isGuest: false };
async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
async function run() {
  const reserved = createServer();
  const nextOrigin = process.env.V136_NEXT_ORIGIN || await listen(reserved);
  if (reserved.listening) await new Promise(resolve => reserved.close(resolve));
  // Disposable API fixtures exercise real Next pages through the real ingress; no database.
  const app = express();
  app.use('/api/v1', (req, res) => {
    const url = req.url.split('?')[0];
    console.log('fixture', req.method, url);
    let data = {};
    if (url === '/auth/refresh') data = { accessToken: 'v136-fixture-token' };
    else if (url === '/auth/me') data = user;
    else if (url === '/admin/stats') data = { users: { total: 24 }, content: { total: 3425, published: 3425 }, sessions: { active: 6 } };
    else if (url === '/admin/rewards') data = { enabled: true, items: [] };
    else if (url === '/admin/rewards/stats') data = { byReward: [], distribution: [], evaluated: 0 };
    else if (url === '/admin/rewards/grants' || url === '/scoring-reports/admin') data = { items: [], total: 0 };
    else if (url === '/admin/collections') data = { items: [], pagination: { total: 0 } };
    res.json({ success: true, data });
  });
  app.use(createNextPublicProxy(new URL(nextOrigin), [], true));
  const ingress = createServer(app);
  const sockets = new Set();
  ingress.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  const hmr = backend('http-proxy-middleware').createProxyMiddleware({ target: nextOrigin, ws: true,
    on: { open: socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); } },
  });
  ingress.on('upgrade', hmr.upgrade);
  const site = await listen(ingress);
  const next = process.env.V136_NEXT_ORIGIN ? null : spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', new URL(nextOrigin).port], {
    cwd: path.join(root, 'apps/website'), windowsHide: true, stdio: 'inherit',
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: 'false' },
  });
  let browser;
  try {
    for (let attempt = 0; ; attempt++) {
      try { if ((await fetch(nextOrigin + '/health', { signal: AbortSignal.timeout(1000) })).ok) break; } catch {}
      assert.ok(attempt < 60, 'Next dev startup exceeded budget');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    // Compile both dev routes before Chrome connects to HMR and starts hydration.
    for (const route of ['/app/quan-tri', '/app/quan-tri/phan-thuong']) {
      const response = await fetch(nextOrigin + route, { signal: AbortSignal.timeout(60000) });
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME });
    fs.mkdirSync(images, { recursive: true });
    for (const width of [1440, 390]) {
      // Next dev requires eval; production CSP is asserted by the proxy unit suites.
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce', bypassCSP: true });
      await context.addInitScript(({ id }) => {
        localStorage.setItem('flutter.user_id', JSON.stringify(id));
        localStorage.setItem('flutter.user_role', JSON.stringify('ADMIN'));
        localStorage.setItem('signvoice-theme', 'dark');
      }, user);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.log('pageerror:', error.message); });
      page.on('console', message => { if (message.type() === 'error') console.log('browser:', message.text()); });
      const response = await page.goto(site + '/app/quan-tri', { timeout: 90000, waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      await page.getByTestId('quan-tri-stats').waitFor({ timeout: 60000 }).catch(async error => {
        await page.screenshot({ path: path.join(images, 'V136-e2e-diagnostic.png'), fullPage: true });
        console.log('PAGE:', await page.locator('body').innerText());
        throw error;
      });
      const cards = page.locator('.qt-kpi-card');
      assert.equal(await cards.count(), 4);
      assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))), [
        '/app/quan-tri/tai-khoan', '/app/quan-tri/tu-dien', '/app/quan-tri/tu-dien?status=PUBLISHED', '/app/quan-tri/phien-dang-nhap',
      ]);
      const boxes = await cards.evaluateAll(nodes => nodes.map(node => { const { x, y, bottom } = node.getBoundingClientRect(); return { x, y, bottom }; }));
      const header = await page.locator('.qt-page-header').boundingBox();
      const scoring = await page.locator('.scoring-reports').boundingBox();
      assert.ok(boxes[0].y >= header.y + header.height && boxes[3].bottom <= scoring.y, 'Stats between header and scoring reports');
      if (width === 390) {
        assert.equal(boxes[0].y, boxes[1].y);
        assert.equal(boxes[2].y, boxes[3].y);
        assert.ok(boxes[2].y > boxes[0].y && boxes[1].x > boxes[0].x, 'Mobile stats form 2x2');
      } else assert.equal(boxes[0].y, boxes[3].y);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
      await page.screenshot({ path: path.join(images, `V136-overview-after-${width}-dark.png`), fullPage: true });
      await page.screenshot({ path: path.join(images, `V136-overview-after-${width}-dark-viewport.png`) });
      // Reproduce the original direct Render URL through ingress.
      const rewards = await page.goto(site + '/app/quan-tri/phan-thuong', { timeout: 90000, waitUntil: 'domcontentloaded' });
      assert.equal(rewards.status(), 200);
      assert.match(rewards.headers()['content-type'], /text\/html/);
      await page.locator('.rewards-admin').waitFor({ timeout: 30000 });
      await page.screenshot({ path: path.join(images, `V136-rewards-after-${width}-dark.png`), fullPage: true });
      await page.screenshot({ path: path.join(images, `V136-rewards-after-${width}-dark-viewport.png`) });
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS V136 admin ingress/rewards direct navigation, stat order/links, 1440 + 390 dark 2x2');
  } finally {
    // Close dev websocket pairs before waiting for Chrome's own shutdown.
    for (const socket of sockets) socket.destroy();
    await Promise.race([browser?.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
    if (next && process.platform === 'win32') spawnSync('taskkill', ['/PID', String(next.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else next?.kill();
    ingress.closeAllConnections();
    for (const socket of sockets) socket.destroy();
    await Promise.race([new Promise(resolve => ingress.close(resolve)), new Promise(resolve => setTimeout(resolve, 5000))]);
  }
}
// HMR's development-only agent can keep an idle socket alive after all fixture servers close.
run().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
