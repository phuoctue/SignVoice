// Production UI regression with fixture API responses; backend authorization has separate integration tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.W3_PLAYWRIGHT || 'playwright');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3206';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.BADGEWEB_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const permissions = ['admin:access', 'staff:access', 'dictionary:read', 'dictionary:write', 'content:publish',
  'collections:read', 'collections:moderate', 'teachers:review', 'users:read', 'users:write',
  'categories:read', 'learning:read', 'rewards:read', 'roles:read', 'sessions:read'];
const errors = [];
let screenshots = 0;

async function setup(browser, width, theme, admin = true, teacher = false, role = admin ? 'ADMIN' : 'USER') {
  const user = {id: '0123456789abcdef01234567', displayName: 'Nguyễn Minh An', email: 'badgeweb@example.test',
    isGuest: false, role, permissions: [...(admin ? permissions : role === 'STAFF' ? ['staff:access'] : []), ...(teacher ? ['teacher:use'] : [])]};
  const context = await browser.newContext({viewport: {width, height: width < 900 ? 812 : 1000}, locale: 'vi-VN', colorScheme: theme, reducedMotion: 'reduce'});
  const state = {unread: 5, counts: {...(admin ? {contentReview: 12, teachers: 3, collections: 100, collectionRequests: 2} : {collectionRequests: 2, classInvitations: 1}), ...(teacher ? {classRequests: 4} : {})}, reads: 0, offline: false, delay: 0};
  await context.addInitScript(({user, theme}) => {
    localStorage.setItem('flutter.user_id', JSON.stringify(user.id));
    localStorage.setItem('flutter.user_role', JSON.stringify(user.role));
    localStorage.setItem('signvoice.member', JSON.stringify(user.id));
    localStorage.setItem('signvoice-theme', theme);
    const original = window.fetch;
    window.fetch = (url, init) => {
      if (String(url) !== '/api/v1/realtime') return original(url, init);
      return Promise.resolve(new Response(new ReadableStream({start(controller) {
        const emit = event => controller.enqueue(new TextEncoder().encode(`event: ${event.detail}\ndata: {}\n\n`));
        window.addEventListener('fixture:realtime', emit);
        controller.enqueue(new TextEncoder().encode(': connected\n\n'));
        init?.signal?.addEventListener('abort', () => {window.removeEventListener('fixture:realtime', emit); controller.close();}, {once: true});
      }}), {headers: {'Content-Type': 'text/event-stream'}}));
    };
  }, {user, theme});
  await context.route('**/api/v1/**', async route => {
    const p = new URL(route.request().url()).pathname;
    const ok = data => route.fulfill({json: {success: true, data}});
    if (p.endsWith('/auth/refresh')) return ok({accessToken: 'fixture-only'});
    if (p.endsWith('/auth/me')) return ok(user);
    if (p.endsWith('/navigation-counts')) {
      state.reads++;
      const counts = {...state.counts};
      if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
      return state.offline ? route.fulfill({status: 503, json: {success: false}}) : ok(counts);
    }
    if (p.endsWith('/notifications')) return ok({items: [], total: state.unread, unread: state.unread});
    if (p.endsWith('/users/settings')) return ok({language: 'vi'});
    if (p.endsWith('/users/me/deletion-request')) return ok({pending: false, status: 'NONE'});
    if (p.endsWith('/teachers/me')) return ok(teacher ? {status: 'APPROVED'} : null);
    if (p.endsWith('/admin/teachers')) return ok({items: Array.from({length: state.counts.teachers ?? 3}, (_, index) => ({
      id: (index + 1).toString(16).padStart(24, '0'), userId: (index + 10).toString(16).padStart(24, '0'),
      displayName: ['Nguyễn Thị Lan', 'Trần Minh Anh', 'Lê Hoàng Nam'][index], organisation: 'Trường Hoa Mai',
      role: 'TEACHER', status: 'PENDING', version: 1, message: '', reviewReason: '', reviewedAt: null, createdAt: '2026-12-12T03:00:00Z',
    })), nextCursor: null});
    if (p.endsWith('/rewards/equipment')) return ok({equipment: {}, equipped: {}});
    if (p.endsWith('/rewards/unseen')) return ok({items: [], unseen: []});
    return ok({items: [], nextCursor: null, pagination: {total: 0, pages: 1, page: 1}, page: 1, pages: 1});
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + (admin ? '/app/quan-tri/giao-vien' : teacher ? '/app/giao-vien/hoc-sinh' : '/app/tu-dien/bo-suu-tap'));
  await page.getByTestId('app-notifications').waitFor();
  if (admin) await page.getByText('Nguyễn Thị Lan', {exact: true}).first().waitFor();
  return {context, page, state};
}

async function capture(page, name) {
  await page.screenshot({path: path.join(images, `UI1213-UIBADGE-${name}.png`)});
  screenshots++;
}
async function assertBell(page, count) {
  const bell = page.getByTestId('app-notifications');
  await page.waitForFunction(({count}) => document.querySelector('[data-testid="app-notifications"]')?.getAttribute('aria-label') === `${count} thông báo chưa đọc`, {count});
  assert.equal(await bell.locator('.app-notification-badge').innerText(), count > 20 ? '20+' : String(count));
  const contrast = await bell.locator('.app-notification-badge').evaluate(badge => {
    const style = getComputedStyle(badge);
    const luminance = color => {
      const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    };
    const a = luminance(style.color), b = luminance(style.backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  assert.ok(contrast >= 4.5, `badge text contrast ${contrast} meets WCAG AA`);
}
async function assertAdminCounts(page) {
  for (const [key, expected] of [['contentReview', '12'], ['teachers', '3'], ['collections', '99+']]) {
    const badge = page.getByTestId(`admin-nav-${key}`).locator('.app-count-badge > [aria-hidden]');
    assert.equal(await badge.innerText(), expected);
  }
  assert.equal(await page.getByTestId('admin-nav-users').locator('.app-count-badge').count(), 0);
  assert.ok(await page.locator('.qt-nav-link').evaluateAll(links => links.every(link => link.getBoundingClientRect().height >= 44)), 'navigation touch targets are at least 44px');
}
async function invalidate(page, state) {
  const before = state.reads;
  // Cross the hook's one-second event coalescing window before sending another server event.
  await page.waitForTimeout(1100);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture:realtime', {detail: 'collection-teaching'})));
  const started = Date.now();
  while (state.reads === before && Date.now() - started < 5000) await page.waitForTimeout(50);
  assert.ok(state.reads > before, 'realtime invalidation refetches counts');
}

(async () => {
  fs.mkdirSync(images, {recursive: true});
  const browser = await chromium.launch({headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    for (const width of [1440, 360]) for (const theme of ['light', 'dark']) {
      const {context, page, state} = await setup(browser, width, theme);
      const size = width < 900 ? 'mobile' : 'desktop';
      for (const unread of [5, 21]) {
        state.unread = unread;
        await page.evaluate(() => window.dispatchEvent(new Event('signvoice:notifications-read')));
        await assertBell(page, unread);
        await capture(page, `admin-${size}-${theme}-bell-${unread === 21 ? '20plus' : '5'}`);
        if (width < 900) {
          await page.getByTestId('admin-mobile-menu-trigger').click();
          await page.getByTestId('admin-mobile-drawer').waitFor();
        }
        await assertAdminCounts(page);
        if (width < 900) {
          await capture(page, `admin-drawer-${theme}-${unread === 21 ? '20plus' : '5'}`);
          await page.keyboard.press('Escape');
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page overflow');
      if (width === 1440) {
        assert.ok(await page.locator('.qt-nav-label').evaluateAll(labels => labels.every(label => label.scrollWidth <= label.clientWidth)), 'full sidebar labels remain readable');
        await page.evaluate(() => {document.documentElement.style.fontSize = '18px';});
        assert.ok(await page.locator('.qt-nav-label').evaluateAll(labels => labels.every(label => label.scrollWidth <= label.clientWidth)), 'sidebar supports enlarged text');
        await page.evaluate(() => {document.documentElement.style.fontSize = '';});
      }
      if (width < 900) await page.getByTestId('admin-mobile-menu-trigger').click();
      // An unrelated unavailable count must not hide the teacher application in the sidebar.
      state.counts = {teachers: 1};
      await invalidate(page, state);
      await page.waitForFunction(() => document.querySelector('[data-testid="admin-nav-teachers"] .app-count-badge > [aria-hidden]')?.textContent === '1');
      await page.reload();
      await page.getByText('Nguyễn Thị Lan', {exact: true}).first().waitFor();
      if (width < 900) await page.getByTestId('admin-mobile-menu-trigger').click();
      await page.getByTestId('admin-nav-teachers').locator('.app-count-badge').waitFor();
      await capture(page, `admin-${size}-${theme}-teacher-one`);
      // Invalidate while the old GET is pending: a second read must repair its stale snapshot.
      state.delay = 1200;
      const before = state.reads;
      await page.waitForTimeout(1100);
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture:realtime', {detail: 'teacher-review'})));
      const started = Date.now();
      while (state.reads === before && Date.now() - started < 5000) await page.waitForTimeout(20);
      assert.ok(state.reads > before, 'teacher review starts a count read');
      state.counts = {contentReview: 0, teachers: 0, collections: 0, collectionRequests: 0};
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture:realtime', {detail: 'teacher-review'})));
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="admin-nav"] .app-count-badge').length === 0);
      state.delay = 0;
      state.offline = true;
      await invalidate(page, state);
      state.offline = false; state.counts = {contentReview: 12, teachers: 3, collections: 100, collectionRequests: 2};
      await invalidate(page, state);
      await assertAdminCounts(page);
      if (width < 900) {
        await page.setViewportSize({width: 812, height: 375});
        await page.locator('.qt-nav-link').last().scrollIntoViewIfNeeded();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'mobile landscape has no horizontal overflow');
        assert.ok(await page.locator('.qt-nav-link').last().evaluate(link => link.getBoundingClientRect().bottom <= innerHeight), 'landscape navigation remains reachable');
      }
      await context.close();
    }
    for (const theme of ['light', 'dark']) {
      const {context, page, state} = await setup(browser, 1440, theme, false);
      assert.equal(await page.locator('.app-nav-sidebar[href="/app/tu-dien"] .app-count-badge > [aria-hidden]').innerText(), '2');
      assert.equal(await page.locator('.hub-tabs [href="/app/tu-dien/bo-suu-tap"] .app-count-badge > [aria-hidden]').innerText(), '2');
      assert.equal(await page.getByTestId('admin-nav').count(), 0);
      state.unread = 21;
      await page.evaluate(() => window.dispatchEvent(new Event('signvoice:notifications-read')));
      await assertBell(page, 21);
      await capture(page, `user-desktop-${theme}-bell-20plus`);
      await page.goto(origin + '/app/ho-so');
      await page.locator('[href="/app/lop-cua-toi"] .app-count-badge').waitFor();
      assert.equal(await page.locator('[href="/app/lop-cua-toi"] .app-count-badge > [aria-hidden]').innerText(), '1');
      await capture(page, `user-${theme}-invitation`);
      await context.close();
    }
    for (const role of ['USER', 'STAFF', 'ADMIN']) for (const width of [1440, 360]) {
      const {context, page, state} = await setup(browser, width, 'dark', false, true, role);
      const tab = page.locator('.teacher-tabs [href="/app/giao-vien/hoc-sinh"]');
      await tab.locator('.app-count-badge').waitFor();
      assert.equal(await tab.locator('.app-count-badge > [aria-hidden]').innerText(), '4');
      assert.match(await tab.innerText(), /4/);
      const selector = width === 1440 ? '.app-nav-sidebar' : role === 'USER' ? '.app-nav-bottom' : '.app-header-action';
      const navigation = page.locator(`${selector}[href="/app/giao-vien"]`);
      assert.equal(await navigation.locator('.app-count-badge > [aria-hidden]').innerText(), '4');
      await tab.focus();
      assert.ok(await tab.evaluate(link => link === document.activeElement), 'teacher navigation is keyboard focusable');
      await page.waitForTimeout(1500);
      assert.equal(state.reads, 1, `${role} ${width}: idle mount makes one count request`);
      await capture(page, `teacher-${role}-${width}-class-requests`);
      state.counts.classRequests = 0;
      await page.waitForTimeout(1100);
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture:realtime', {detail: 'classroom'})));
      await page.waitForFunction(() => document.querySelectorAll('.teacher-tabs .app-count-badge').length === 0);
      assert.equal(await navigation.locator('.app-count-badge').count(), 0, `${role}: mobile/desktop navigation clears zero counts`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'teacher navigation fits 360px');
      await context.close();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: ${screenshots} screenshots; admin/user/teacher navigation, caps, zero/partial counts, in-flight invalidation, classroom events, keyboard focus, error recovery, 360px drawer and no horizontal overflow.`);
  } finally {await browser.close();}
})().catch(error => {console.error(error); process.exitCode = 1;});
