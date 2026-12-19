// Fixture-only V82-B regression: no database, account or real camera is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const output = process.env.V82B_OUTPUT || path.join(process.env.TEMP, 'V82B-browser');
process.env.PERF_OUTPUT_DIR = output;
const { fixtures } = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(require('node:os').homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const root = path.resolve(__dirname, '../../..');
const origin = 'http://127.0.0.1:3482';
const results = [];

async function check(browser, width, theme) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme, reducedMotion: 'reduce' });
  await fixtures(context);
  await context.route('**/api/v1/users/profile', route => route.fulfill({ json: { success: true, data: { id: (9999).toString(16).padStart(24, '0'), displayName: 'Người học', email: 'fixture@example.invalid', role: 'USER', accountType: 'LOCAL' } } }));
  await context.addInitScript(theme => {
    localStorage.setItem('signvoice-theme', theme);
    window.cameraCalls = 0; window.stoppedTracks = 0; window.shifts = 0; window.shiftEntries = [];
    new PerformanceObserver(list => { for (const item of list.getEntries()) if (!item.hadRecentInput) { window.shifts += item.value; window.shiftEntries.push({value:item.value,sources:item.sources.map(s=>s.node?.className)}); } }).observe({type:'layout-shift',buffered:true});
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      window.cameraCalls++;
      if (window.cameraMode === 'late') return new Promise(resolve => { window.grantCamera = () => resolve({ getTracks: () => [{ stop: () => { window.stoppedTracks++; } }] }); });
      if (window.cameraMode === 'allow') return { getTracks: () => [{ stop: () => { window.stoppedTracks++; } }] };
      throw new DOMException('Fixture denied', 'NotAllowedError');
    }});
  }, theme);
  let goalCalls = 0, goalFail = true;
  await context.route('**/api/v1/learning/goals', route => {
    goalCalls++;
    assert.deepEqual(route.request().postDataJSON(), { newWords: 5, reviewWords: 10 });
    return route.fulfill({ status: goalFail ? 503 : 200, json: goalFail ? { success: false, error: { code: 'FIXTURE_OFFLINE' } } : { success: true, data: {} } });
  });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/app/ho-so');
  await page.getByRole('button', { name: 'Xem lại hướng dẫn bắt đầu' }).waitFor();
  assert.equal(await page.locator('dialog.first-run[open]').count(), 0, 'returning account must stay untouched');
  await page.getByRole('button', { name: 'Xem lại hướng dẫn bắt đầu' }).click();
  const dialog = page.getByRole('dialog', { name: 'Chọn mục tiêu mỗi ngày' });
  await dialog.waitFor();
  assert.equal(await page.evaluate(() => window.cameraCalls), 0);
  assert.equal(await page.locator(':focus').getAttribute('id'), 'first-run-title');
  await page.addScriptTag({ content: axe });
  assert.deepEqual(await page.evaluate(async () => (await window.axe.run('dialog.first-run')).violations.map(item => item.id)), []);
  await page.screenshot({ path: path.join(output, `V82B-web-goal-${width}-${theme}.png`) });
  await dialog.getByRole('button', { name: 'Lưu và tiếp tục' }).click();
  await page.getByRole('alert').filter({ hasText: 'Chưa lưu được mục tiêu' }).waitFor();
  assert.equal(await dialog.isVisible(), true);
  goalFail = false;
  await dialog.getByRole('button', { name: 'Lưu và tiếp tục' }).click();
  await page.getByRole('heading', { name: 'Làm quen với camera' }).waitFor();
  assert.equal(goalCalls, 2);
  assert.equal(await page.evaluate(() => window.cameraCalls), 0);
  await page.getByRole('button', { name: 'Cho phép camera', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Chưa mở được camera' }).waitFor();
  await page.screenshot({ path: path.join(output, `V82B-web-camera-denied-${width}-${theme}.png`) });
  await page.evaluate(() => { window.cameraMode = 'allow'; });
  await page.getByRole('button', { name: 'Cho phép camera', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Camera đã sẵn sàng' }).waitFor();
  assert.equal(await page.evaluate(() => window.stoppedTracks), 1);
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('heading', { name: 'Nhận diện ký hiệu' }).waitFor();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('heading', { name: 'Lộ trình học của bạn' }).waitFor();
  const sizes = await page.locator('dialog.first-run button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height));
  assert.ok(sizes.every(height => height >= 44));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false);
  await page.screenshot({ path: path.join(output, `V82B-web-tour-${width}-${theme}.png`) });
  assert.ok(await page.evaluate(() => window.shifts < .1), 'onboarding CLS below .1');
  if (width === 390) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    assert.equal(await page.locator('dialog.first-run').evaluate(dialog => dialog.scrollWidth > dialog.clientWidth), false, 'dialog must fit 200% text');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole('button', { name: 'Bỏ qua hướng dẫn' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `V82B-web-tour-200pct-${theme}.png`) });
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  await page.getByRole('button', { name: 'Bắt đầu học' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Xem lại hướng dẫn bắt đầu' }).waitFor();
  assert.equal(await page.locator('dialog.first-run[open]').count(), 0, 'completion must survive reload');
  // A confirmed registration marker is account scoped and resumes automatically.
  await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem('flutter.user_id'));
    localStorage.setItem(`signvoice.first-run.v1:${id}`, 'pending');
  });
  await page.reload();
  await page.getByRole('dialog', { name: 'Chọn mục tiêu mỗi ngày' }).waitFor();
  await page.getByRole('button', { name: 'Bỏ qua bước này' }).click();
  await page.evaluate(() => { window.cameraMode = 'late'; });
  await page.getByRole('button', { name: 'Cho phép camera', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.grantCamera());
  await page.waitForFunction(() => window.stoppedTracks === 1);
  assert.equal(await page.locator('dialog.first-run[open]').count(), 0, 'late permission must not reopen onboarding');
  await page.reload();
  await page.getByRole('button', { name: 'Xem lại hướng dẫn bắt đầu' }).waitFor();
  assert.equal(await page.locator('dialog.first-run[open]').count(), 0, 'skip persists');
  const shifts = await page.evaluate(() => ({value:window.shifts,entries:window.shiftEntries}));
  console.log('V82B CLS', width, theme, JSON.stringify(shifts));
  assert.ok(shifts.value < .1, 'CLS below .1');
  assert.deepEqual(errors, []);
  results.push({ width, theme, pass: true });
  await context.close();
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const log = fs.openSync(path.join(output, 'V82B-next.log'), 'w');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA)$/i.test(key)));
  const server = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3482'], { cwd: path.join(root, 'apps/website'), env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', log, log], windowsHide: true });
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(origin + '/health')).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(ready, 'fixture server ready');
    browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
  } finally {
    await browser?.close(); server.kill(); fs.closeSync(log);
    fs.writeFileSync(path.join(output, 'V82B-results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
