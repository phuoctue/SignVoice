// Production UI; network/session data are isolated fixtures, never live accounts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.readdirSync(cache)) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.TEACHR2B_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const id = '1'.repeat(24), user = '2'.repeat(24), media = `/sign-media/${'a'.repeat(64)}-3.jpg`;
let teacher = true, status = null, empty = false, noticesEmpty = false, failed = false, retryAt, cooldownResetAt;
const notices = [
  {_id: '3'.repeat(24), title: 'Quyền giáo viên đã được duyệt', body: 'Bạn có thể bắt đầu chuẩn bị buổi dạy.', kind: 'TEACHER_APPROVED', route: '/app/giao-vien', read: false},
  {_id: '4'.repeat(24), title: 'Đã đến giờ ôn tập', body: 'Cùng ôn lại ký hiệu đã học.', kind: 'REVIEW', read: true},
].map(row => ({...row, createdAt: new Date(Date.now() - 180000).toISOString()}));
async function run() {
  fs.mkdirSync(images, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      teacher = true; status = null; empty = false; failed = false; noticesEmpty = false; retryAt = undefined; cooldownResetAt = undefined;
      const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: theme, reducedMotion: 'reduce'});
      await fixtures(context);
      await context.route('**/api/v1/**', route => {
        const p = new URL(route.request().url()).pathname;
        const ok = data => route.fulfill({json: {success: true, data}});
        if (p.endsWith('/auth/me')) return ok({id: user, displayName: 'Minh An', isGuest: false, role: 'USER', permissions: teacher ? ['teacher:use'] : []});
        if (p === '/api/v1/teachers/me') return failed ? route.fulfill({status: 503, json: {success: false}}) : ok(status && {id, userId: user, displayName: 'Minh An', organisation: 'Hoa Mai', role: 'TEACHER', message: '', status, version: 1, reviewReason: 'Cần xác minh lại nơi công tác.', reviewedAt: status === 'PENDING' ? null : '2026-12-11T12:00:00Z', createdAt: '2026-12-10T00:00:00Z', ...(retryAt !== undefined ? {retryAt} : {}), ...(cooldownResetAt ? {cooldownResetAt} : {})});
        if (p === '/api/v1/teachers/onboarding') return ok({understood: false});
        if (p === '/api/v1/users/notifications') return ok({items: noticesEmpty ? [] : notices, total: noticesEmpty ? 0 : 2, unread: noticesEmpty ? 0 : 1});
        if (p === '/api/v1/sign-collections' || p === '/api/v1/collection-teaching/owned') return ok({items: empty ? [] : [{_id: id, name: 'Gia đình thân yêu', wordCount: 8, libraryWordCount: 8, personalWordCount: 0, shared: true, thumbnailUrl: media}], pagination: {page: 1, pages: 1, total: empty ? 0 : 1}});
        if (p === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
        if (p === `/api/v1/sign-collections/${id}`) return ok({collection: {_id: id, name: 'Gia đình thân yêu', wordCount: 8, shareCode: 'b'.repeat(32)}, items: [{_id: '5'.repeat(24), word: 'Mẹ', thumbnailUrl: media, definition: 'Người mẹ trong gia đình.'}], pagination: {page: 1, pages: 1, total: 1}});
        if (p === '/api/v1/realtime') return route.fulfill({status: 503, body: ''});
        return route.fallback();
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const shot = async name => {
        await page.evaluate(axe);
        const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(row => ({id: row.id, targets: row.nodes.map(node => node.target)})));
        assert.deepEqual(violations, [], `${name}: axe`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: overflow`);
        await page.screenshot({path: path.join(images, `TEACHR2B-VI-${width}-${theme}-${name}.png`), fullPage: true});
      };
      // Exercise the shared bell on multiple app routes; synthetic height isolates focus scrolling.
      for (const route of ['/app/giao-vien', '/app/tu-dien', '/app/ho-so']) {
        await page.goto(origin + route);
        await page.getByTestId('app-notifications').waitFor();
        await page.addStyleTag({content: 'main { min-height: 2500px !important; }'});
        await page.evaluate(() => {document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 650);});
        const before = await page.evaluate(() => window.scrollY);
        const triggerBox = await page.getByTestId('app-notifications').boundingBox();
        assert.ok(before > 400);
        // Click the visible sticky bell without Playwright's own scrollIntoViewIfNeeded.
        assert.ok(triggerBox && triggerBox.y >= 0 && triggerBox.y < 100);
        await page.mouse.click(triggerBox.x + triggerBox.width / 2, triggerBox.y + triggerBox.height / 2);
        await page.getByTestId('app-notifications-panel').waitFor();
        await page.waitForTimeout(200);
        const after = await page.evaluate(() => window.scrollY);
        assert.ok(Math.abs(after - before) <= 1, `${route}: opening bell preserves document scroll (before=${before}, after=${after}, triggerY=${triggerBox?.y})`);
        assert.equal(await page.getByTestId('app-notifications-panel').evaluate(panel => panel === document.activeElement), true);
        await page.keyboard.press('Escape');
        assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - before) <= 1, `${route}: Escape preserves document scroll`);
        assert.equal(await page.getByTestId('app-notifications').evaluate(button => button === document.activeElement), true);
      }
      if (process.env.TEACHR2B_SCROLL_ONLY) {await context.close(); continue;}
      await page.goto(origin + '/app/giao-vien');
      await page.getByRole('heading', {name: 'Bộ dạy học của tôi', exact: true}).waitFor();
      await page.locator('.teacher-thumbnail-strip img').first().waitFor();
      await shot('overview');
      await page.evaluate(() => {localStorage.setItem(`signvoice:teacher:last-session:${'2'.repeat(24)}`, JSON.stringify({id: '1'.repeat(24), at: Date.now() - 3600000}));});
      await page.reload();
      await page.locator('.teacher-steps li[data-complete=true]').nth(2).waitFor();
      await shot('overview-used');
      await page.getByTestId('app-notifications').click();
      await page.getByTestId('app-notifications-panel').waitFor();
      await page.getByTestId('app-notifications-panel').getByRole('heading', {name: /^Đã đọc/}).waitFor();
      assert.equal(await page.getByTestId('app-notifications-panel').getByRole('link', {name: /Quyền giáo viên đã được duyệt/}).getAttribute('href'), '/app/giao-vien');
      await shot('notifications');
      await page.keyboard.press('Escape');
      noticesEmpty = true;
      await page.getByTestId('app-notifications').click();
      await page.getByText('Chưa có thông báo.', {exact: true}).waitFor();
      await shot('notifications-empty');
      await page.keyboard.press('Escape');
      empty = true;
      await page.reload();
      const create = page.locator('.teacher-empty').getByRole('link', {name: 'Tạo bộ dạy học đầu tiên', exact: true});
      await create.waitFor(); await shot('overview-empty');
      await create.click();
      await page.locator('[role=dialog].collection-editor').waitFor();
      teacher = false;
      for (const [state, title] of [['REVOKED', 'Quyền giáo viên đã bị thu hồi'], ['REJECTED', 'Đơn chưa được duyệt'], ['PENDING', 'Đơn đang chờ duyệt'], [null, 'Tính năng dành cho giáo viên đã được duyệt']]) {
        status = state;
        await page.goto(origin + '/app/giao-vien');
        await page.getByRole('heading', {name: title, exact: true}).waitFor();
        if (state === 'REVOKED' || state === 'REJECTED') await page.getByText('Cần xác minh lại nơi công tác.', {exact: true}).waitFor();
        await shot(`gate-${state || 'new'}`);
        await page.evaluate(() => {document.documentElement.style.fontSize = '200%';});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
      status = 'REVOKED';
      for (const value of [null, '2026-01-01T00:00:00Z']) {
        retryAt = value;
        await page.reload();
        await page.getByText('Bạn có thể cập nhật và gửi lại đơn ngay bây giờ.', {exact: true}).waitFor();
      }
      retryAt = undefined; cooldownResetAt = '2026-12-11T13:00:00Z';
      await page.reload();
      await page.getByText('Bạn có thể cập nhật và gửi lại đơn ngay bây giờ.', {exact: true}).waitFor();
      await shot('gate-reset');
      failed = true;
      await page.reload();
      await page.getByRole('alert').waitFor();
      await shot('gate-error');
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS TEACHR2B ${width}/${theme}: shared-bell scroll, stateful overview, creation, gate states, axe, 200%`);
    }
  } finally {await browser.close();}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
