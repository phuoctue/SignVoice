// U4: responsive lesson navigation against intercepted account/learning data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
const installed = fs.existsSync(cache) ? fs.readdirSync(cache).map(name => path.join(cache, name, 'node_modules/playwright')).find(file => fs.existsSync(file)) : undefined;
const { chromium } = require(process.env.W3_PLAYWRIGHT || installed || 'playwright');
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(site).hostname));
const topic = '0123456789abcdef01234567';
const owner = '2123456789abcdef01234567';
const output = process.env.W3_OUTPUT_DIR || 'E:/WorkSpace/SignVoice/tmp-work/U4';

async function run() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
    await context.addInitScript(uid => {
      localStorage.setItem('flutter.user_id', JSON.stringify(uid));
      localStorage.setItem('flutter.user_role', JSON.stringify('USER'));
    }, owner);
    await context.route('**/api/v1/**', route => {
      const url = new URL(route.request().url());
      const reply = value => route.fulfill({ json: { success: true, data: value } });
      if (url.pathname.endsWith('/auth/refresh')) return reply({ accessToken: 'fixture' });
      if (url.pathname.endsWith('/auth/me') || url.pathname.endsWith('/users/profile')) return reply({ id: owner, _id: owner, displayName: 'Người học mẫu', email: 'fixture@example.invalid', role: 'USER', status: 'ACTIVE', isGuest: false, accountType: 'LOCAL' });
      if (url.pathname.endsWith('/users/settings')) return reply({ notificationsEnabled: false });
      if (url.pathname.endsWith('/users/notifications')) return reply({ items: [], unread: 0 });
      if (url.pathname.endsWith('/learning/camera-policy')) return reply({ enabled: true, requiredForProgress: true, thresholds: { score: 0.5, quality: 0.8 }, scorerVersion: 'landmark-dtw-v1', bypassReasons: ['NO_CAMERA', 'PERMISSION_DENIED', 'ACCESSIBILITY', 'NO_TEMPLATE'], allowedTemplateStatuses: ['READY'] });
      if (url.pathname.includes(`/learning/topics/${topic}`)) return reply({
        topic: { _id: topic, name: 'Giao tiếp: Chào hỏi và phép lịch sự', learnerCount: 5 }, enrolled: true,
        summary: { total: 20, learning: 20, remembered: 0, review: 0 },
        items: Array.from({ length: 20 }, (_, index) => ({
          _id: index.toString(16).padStart(24, 'a'), word: index ? `Ký hiệu ${index + 1}` : 'Xin chào',
          stage: 'LEARNING', cameraStatus: 'NONE', cameraExempt: false, unlocked: index === 0,
          signTemplate: { status: 'READY', url: `/sign-media/tpl/${'a'.repeat(64)}.json`, version: '1' },
          videoUrl: null, imageUrls: [], definition: 'Lời chào khi gặp nhau.',
        })), pagination: { pageSize: 20, page: 1, pages: 1, total: 20 }, resumePage: 1,
      });
      if (url.pathname.endsWith('/learning/progress')) return reply({ items: [], summary: { total: 0, learning: 0, remembered: 0, review: 0 }, pagination: { page: 1, pages: 1, total: 0 } });
      return reply({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topic}`);
    const toggle = page.getByTestId('study-list-toggle');
    const dialog = page.locator('#study-lesson-list');
    await toggle.waitFor();
    assert.equal(await page.getByTestId('app-dictionary-link').isVisible(), false);
    assert.equal(await dialog.isVisible(), false);
    await toggle.click();
    assert.equal(await dialog.evaluate(el => el.matches(':modal')), true);
    assert.equal(await dialog.getByRole('button', { name: /Ký hiệu 2$/, exact: false }).isDisabled(), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
    await toggle.click();
    await dialog.getByRole('button', { name: /Xin chào/ }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await page.getByTestId('study-next-lesson-btn').click();
    await page.getByTestId('study-camera-step').waitFor();
    await page.getByTestId('camera-practice-panel').waitFor();
    assert.equal(await page.getByTestId('study-next-lesson-btn').isDisabled(), true);
    assert.match(await page.getByTestId('study-next-lesson-note').innerText(), /50%/);
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({ path: path.join(output, 'U4-mobile.png') });
    for (const width of [839, 840, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      if (width < 840) {
        await toggle.click();
        assert.equal(await dialog.evaluate(el => el.matches(':modal')), true);
      } else {
        await dialog.waitFor();
        await page.waitForFunction(() => !document.querySelector('#study-lesson-list').matches(':modal'));
        assert.equal(await dialog.evaluate(el => el.matches(':modal')), false);
        assert.equal(await toggle.isVisible(), false);
        assert.equal(await dialog.evaluate(el => getComputedStyle(el).position), 'sticky');
        assert.equal(await dialog.evaluate(el => getComputedStyle(el).overflowY), 'auto');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.screenshot({ path: path.join(output, 'U4-desktop.png') });
    await page.goto(`${site}/app/tu-dien/dang-hoc`);
    await page.getByTestId('learn-studying').waitFor();
    assert.equal(await page.locator('.learn-mobile-links').count(), 0);
    assert.equal(await page.getByTestId('learning-assistant').getByRole('button', { expanded: false }).count(), 1);
    assert.deepEqual(errors, []);
    console.log('U4 desktop/mobile layout, Escape/focus, unlocked selection and 50% gate: PASS');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
