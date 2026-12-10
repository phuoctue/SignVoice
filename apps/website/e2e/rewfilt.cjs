// Isolated UI evidence: API calls are fixtures and never reach a database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
const cached = fs.readdirSync(cache).map(name => path.join(cache, name, 'node_modules/playwright')).find(file => fs.existsSync(file));
const { chromium } = require(process.env.W3_PLAYWRIGHT || cached || 'playwright');
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3214';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(site).hostname));
const out = 'E:/WorkSpace/SignVoice/Image';
const id = n => n.toString(16).padStart(24, '0');
const user = { id: id(1), _id: id(1), role: 'ADMIN', displayName: 'Quản trị QA', isGuest: false, status: 'ACTIVE' };
const items = [
  ['Bước đầu tiên', 'BADGE', 'FIRST_LESSON', 1],
  ['Mười từ đầu tiên', 'BADGE', 'WORDS_REMEMBERED', 10],
  ['Nhịp học bền bỉ', 'TITLE', 'STREAK_DAYS', 7],
  ['Hào Quang Cầu Vồng', 'AVATAR_FRAME', 'WORDS_REMEMBERED', 100],
  ['Cáo Đỏ Bắc Cực Quang', 'AVATAR_PICTURE', 'TOPIC_COMPLETED', 1],
].map(([name, kind, type, threshold], index) => ({ _id: id(index + 10), name, kind, criteria: { type, threshold }, description: name, icon: 'badge-01', avatarKey: 'avatar-11', frameStyle: 'rainbow', tier: 'RARE', active: true, oncePerUser: true, grantedCount: 1 }));
function fixture(p, locale) {
  if (p.endsWith('/auth/refresh')) return { accessToken: 'fixture-only' };
  if (p.endsWith('/auth/me')) return user;
  if (p.endsWith('/users/settings')) return { language: locale };
  if (p.endsWith('/users/me/deletion-request')) return { pending: false, status: 'NONE' };
  if (p.endsWith('/rewards/stats')) return { grantedThisWeek: 5, byReward: [], distribution: [], evaluated: 1 };
  if (p.endsWith('/admin/rewards')) return { enabled: true, items };
  if (p.endsWith('/rewards/equipment')) return { equipment: {}, equipped: {} };
  if (/notifications|rewards|staff\/reports/.test(p)) return { items: [], unread: 0, pagination: { total: 0, page: 1, pages: 1 } };
  throw new Error(`Unhandled fixture: ${p}`);
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const results = [];
  try {
    for (const locale of ['vi', 'en']) for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, colorScheme: theme });
      await context.addInitScript(({ user, theme }) => {
        localStorage.setItem('flutter.user_id', JSON.stringify(user.id));
        localStorage.setItem('flutter.user_role', JSON.stringify(user.role));
        localStorage.setItem('signvoice.member', JSON.stringify(user.id));
        localStorage.setItem('signvoice-theme', theme);
      }, { user, theme });
      const errors = [];
      await context.route('**/api/v1/**', async route => {
        try { await route.fulfill({ json: { success: true, data: fixture(new URL(route.request().url()).pathname, locale) } }); }
        catch (error) { errors.push(error.message); await route.abort(); }
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (/MISSING_MESSAGE|FORMATTING_ERROR|IntlError/.test(message.text())) errors.push(message.text()); });
      await page.goto(`${site}${locale === 'en' ? '/en' : ''}/app/quan-tri/phan-thuong`);
      const picker = page.locator('.ra-multi-rewards').first();
      await picker.waitFor();
      await picker.locator('.ra-reward-check-row').first().waitFor();
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme; }, theme);
      await page.evaluate(() => document.fonts.ready);
      async function capture(suffix) {
        await picker.scrollIntoViewIfNeeded();
        if (width === 390) await picker.evaluate(node => {
          const header = document.querySelector('[data-testid=admin-header]').getBoundingClientRect();
          window.scrollBy(0, node.getBoundingClientRect().top - header.bottom - 16);
        });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'page overflow');
        const rows = await picker.locator('.ra-reward-check-row').evaluateAll(nodes => nodes.map(node => {
          const r = node.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, text: node.textContent };
        }));
        for (let i = 1; i < rows.length; i++) assert.ok(rows[i].top >= rows[i - 1].bottom, 'reward rows overlap');
        const file = `REWFILT-${locale.toUpperCase()}-${width}-${theme}${suffix}.png`;
        await page.screenshot({ path: path.join(out, file), animations: 'disabled' });
        results.push({ file, rows });
        console.log(file);
      }
      await capture('');
      await picker.locator('button[data-kind=BADGE]').click();
      assert.equal(await picker.locator('.ra-reward-check-row').count(), 2);
      await picker.getByRole('button', { name: locale === 'en' ? 'Select all filtered' : 'Chọn tất cả đang lọc' }).click();
      assert.equal(await picker.locator('input:checked').count(), 2);
      await capture('-filtered');
      if (width === 390) {
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        await capture('-filtered-text200');
        await picker.locator('.ra-reward-checklist').evaluate(node => { node.scrollTop = node.scrollHeight; });
        await page.screenshot({ path: path.join(out, `REWFILT-${locale.toUpperCase()}-${width}-${theme}-filtered-text200-bottom.png`), animations: 'disabled' });
      }
      await picker.locator('input[type=search]').fill(locale === 'en' ? '10 words' : '10 từ');
      assert.equal(await picker.locator('.ra-reward-check-row').count(), 1, 'search combines with type filter');
      await picker.getByRole('button', { name: locale === 'en' ? 'Clear selection' : 'Bỏ chọn', exact: true }).click();
      await picker.getByRole('button', { name: locale === 'en' ? 'Select all filtered' : 'Chọn tất cả đang lọc' }).click();
      assert.equal(await picker.locator('input:checked').count(), 1, 'select all respects search and type');
      assert.deepEqual(errors, []);
      await context.close();
    }
    fs.writeFileSync(path.join(out, 'REWFILT-evidence.json'), JSON.stringify({ capturedAt: new Date().toISOString(), site, fixtureOnly: true, results }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
