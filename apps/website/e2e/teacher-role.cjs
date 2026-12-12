// Local production UI integration; all API/session responses are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '../../..');
const { fixtures } = require(`${root}/apps/website/e2e/web-performance.cjs`);
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.TEACHROLE_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const userId = (9999).toString(16).padStart(24, '0');
let application = null, cooldown = false, unavailable = false, readUnavailable = false, reviewUnavailable = false, reviewDelay = 0;
const notices = [];
const writes = [], errors = [];
let screenshots = 0;
async function setup(browser, admin = false, staff = false) {
  const context = await browser.newContext({ viewport: { width: admin ? 1440 : 390, height: 900 }, reducedMotion: 'reduce' });
  await fixtures(context);
  // A controlled transport lets the browser exercise streaming without a fixture HTTP server.
  await context.addInitScript(() => {
    const original = window.fetch;
    window.fixtureRealtime = {active: 0, opened: 0, max: 0};
    window.fetch = (url, init) => {
      if (String(url) !== '/api/v1/realtime') return original(url, init);
      if (sessionStorage.getItem('fixture:sse-off') === 'yes') return Promise.resolve(new Response('', {status: 503}));
      window.fixtureRealtime.opened++;
      window.fixtureRealtime.max = Math.max(window.fixtureRealtime.max, ++window.fixtureRealtime.active);
      const body = new ReadableStream({start(controller) {
        const emit = event => controller.enqueue(new TextEncoder().encode(`event: ${event.detail}\ndata: {}\n\n`));
        window.addEventListener('fixture:realtime', emit);
        controller.enqueue(new TextEncoder().encode(': connected\n\n'));
        init?.signal?.addEventListener('abort', () => {window.fixtureRealtime.active--; window.removeEventListener('fixture:realtime', emit); controller.close();}, {once: true});
      }});
      return Promise.resolve(new Response(body, {headers: {'Content-Type': 'text/event-stream'}}));
    };
  });
  await context.route('**/api/v1/**', async route => {
    const request = route.request(), p = new URL(request.url()).pathname;
    const ok = data => route.fulfill({ json: { success: true, data } });
    if (p.endsWith('/auth/me')) return ok({ id: admin ? 'a'.repeat(24) : userId, displayName: admin ? 'Quản trị viên' : 'Nguyễn Minh An',
      isGuest: false, role: staff ? 'STAFF' : admin ? 'ADMIN' : 'USER', permissions: admin ? staff ? ['staff:access', 'teachers:review', 'rewards:read', 'rewards:write'] : ['admin:access', 'users:write', 'teachers:review'] : application?.status === 'APPROVED' ? ['teacher:use'] : [] });
    if (p === '/api/v1/users/notifications' && request.method() === 'GET') return ok({items: admin ? [] : notices, unread: admin ? 0 : notices.filter(row => !row.read).length});
    if (/\/users\/notifications\/[a-f\d]{24}$/.test(p) && request.method() === 'PATCH') {
      const notice = notices.find(row => row._id === p.split('/').at(-1)); if (notice) notice.read = true;
      return ok({});
    }
    if (p === '/api/v1/users/profile') return ok({id: userId, displayName: 'Nguyễn Minh An', email: 'giaovien@example.test', role: 'USER', accountType: 'LOCAL', isGuest: false});
    if (p === '/api/v1/users/settings') return ok({avatarColor: 0, notificationsEnabled: true});
    if (p === '/api/v1/teachers/onboarding') return ok({understood: true});
    if (p === '/api/v1/teachers/me') return readUnavailable ? route.fulfill({status: 503, json: {success: false, error: {code: 'SERVICE_UNAVAILABLE', message: 'Chưa thể đọc trạng thái đăng ký. Vui lòng tải lại.'}}}) : ok(application);
    if (p === '/api/v1/teachers/apply') {
      if (unavailable) return route.fulfill({status: 503, json: {success: false, error: {code: 'TEACHER_INDEXES_NOT_READY', message: 'Đăng ký giáo viên chưa sẵn sàng. Vui lòng thử lại sau.'}}});
      if (cooldown) return route.fulfill({ status: 409, json: { success: false, error: { code: 'TEACHER_REAPPLY_COOLDOWN', message: 'Wait 24 hours' } } });
      const body = request.postDataJSON();
      assert.equal(request.method(), 'POST');
      assert.equal(body.organisation, 'Fixture school');
      writes.push('apply');
      application = { id: 'b'.repeat(24), userId, ...body, status: 'PENDING', version: (application?.version || 0) + 1,
        reviewReason: '', reviewedAt: null, createdAt: '2026-12-11T00:00:00Z' };
      return ok(application);
    }
    if (p === '/api/v1/admin/teachers') {
      const filter = new URL(request.url()).searchParams.get('status');
      return ok({ items: application && (!filter || filter === application.status) ? [application] : [], nextCursor: null });
    }
    if (/\/admin\/teachers\/[a-f\d]{24}\/(approve|revoke|reject|reset-cooldown)$/.test(p)) {
      assert.ok(admin);
      if (reviewDelay) await new Promise(resolve => setTimeout(resolve, reviewDelay));
      if (reviewUnavailable) return route.fulfill({status: 503, json: {success: false, error: {code: 'SERVICE_UNAVAILABLE', message: 'Chưa lưu được thay đổi. Vui lòng thử lại.'}}});
      const action = p.split('/').at(-1), body = request.postDataJSON();
      assert.equal(request.method(), 'POST');
      assert.equal(body.version, application.version);
      if (['reject', 'revoke'].includes(action)) assert.ok(body.reason.trim());
      if (action === 'reset-cooldown') assert.equal(Object.hasOwn(body, 'reason'), false);
      writes.push(action);
      application = { ...application, ...(action === 'reset-cooldown' ? {cooldownResetAt: new Date().toISOString(), retryAt: null} : {
        status: { approve: 'APPROVED', revoke: 'REVOKED', reject: 'REJECTED' }[action],
        reviewReason: body.reason || '', reviewedAt: new Date().toISOString(), cooldownResetAt: null, retryAt: undefined}), version: application.version + 1 };
      notices.unshift({_id: notices.length.toString(16).padStart(24, '0'), kind: 'TEACHER', read: false,
        title: {approve: 'Bạn đã được duyệt làm giáo viên', revoke: 'Quyền giáo viên đã bị thu hồi', reject: 'Đơn đăng ký giáo viên bị từ chối', 'reset-cooldown': 'Bạn có thể gửi lại đơn giáo viên ngay'}[action],
        body: body.reason || 'Thông tin đăng ký giáo viên đã cập nhật.', route: action === 'approve' ? '/app/giao-vien' : '/app/ho-so/giao-vien'});
      return ok(application);
    }
    if (p === '/api/v1/sign-collections' || p === '/api/v1/collection-teaching/owned') return ok({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
    if (p === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return { context, page };
}
async function shot(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: no horizontal overflow`);
  const modal = await page.getByRole('dialog').count() > 0;
  if (!modal) await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(images, `TEACHR3-${name}.png`), fullPage: !modal });
  screenshots++;
}
async function audit(page) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(row => ({id: row.id, targets: row.nodes.map(node => node.target)})));
  assert.deepEqual(violations, []);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}
async function checkDialog(page, action, required) {
  const trigger = page.getByRole('button', {name: action, exact: true});
  const before = writes.length;
  for (const close of ['cancel', 'Escape', 'backdrop']) {
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await dialog.locator('textarea').count(), required === null ? 0 : 1);
    if (required !== null) assert.equal(await dialog.locator('textarea').evaluate(el => el.required), required);
    const geometry = await dialog.evaluate(el => {
      const box = el.getBoundingClientRect(), overlay = el.parentElement;
      const buttons = [...el.querySelectorAll('.teacher-dialog-actions button')].map(el => el.getBoundingClientRect());
      return {width: box.width, centered: Math.abs(box.x + box.width / 2 - innerWidth / 2) < 2 && (innerWidth <= 520 || Math.abs(box.y + box.height / 2 - innerHeight / 2) < 2),
        fixed: getComputedStyle(overlay).position, background: getComputedStyle(overlay).backgroundColor,
        buttonsAligned: Math.abs(buttons[0].height - buttons[1].height) < 1 && Math.abs(buttons[0].top - buttons[1].top) < 1};
    });
    assert.ok(geometry.width <= 521 && geometry.centered && geometry.buttonsAligned, JSON.stringify(geometry));
    assert.equal(geometry.fixed, 'fixed');
    assert.notEqual(geometry.background, 'rgba(0, 0, 0, 0)');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'focus stays in modal');
    if (close === 'cancel') await dialog.getByRole('button', {name: 'Hủy', exact: true}).click();
    else if (close === 'Escape') await page.keyboard.press('Escape');
    else await page.locator('.lib-backdrop-close').click({position: {x: 4, y: 4}});
    await dialog.waitFor({state: 'detached'});
    assert.ok(await trigger.evaluate(el => el === document.activeElement), 'focus returns to action');
  }
  assert.equal(writes.length, before, 'dismissal never writes');
}
async function run() {
  fs.mkdirSync(images, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const member = await setup(browser), admin = await setup(browser, true, true), page = member.page;
    const emit = (target, event) => target.evaluate(event => window.dispatchEvent(new CustomEvent('fixture:realtime', {detail: event})), event);
    for (const route of ['/app/giao-vien', '/app/giao-vien/chuan-bi', '/app/giao-vien/trinh-chieu', '/app/giao-vien/huong-dan']) {
      await page.goto(origin + route);
      await page.getByTestId('teacher-access-denied').waitFor();
      assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
      assert.equal(await page.getByRole('link', { name: 'Đăng ký làm giáo viên', exact: true }).getAttribute('href'), '/app/ho-so/giao-vien');
    }
    readUnavailable = true;
    await page.goto(`${origin}/app/ho-so/giao-vien`);
    await page.getByRole('alert').filter({hasText: 'Chưa thể đọc trạng thái đăng ký.'}).waitFor();
    await shot(page, 'application-load-error');
    readUnavailable = false;
    await page.getByRole('button', {name: 'Tải lại', exact: true}).click();
    await page.locator('#teacher-name').fill(' ');
    await page.getByRole('button', {name: 'Gửi đơn đăng ký', exact: true}).click();
    await page.getByRole('alert').filter({hasText: 'Vui lòng kiểm tra'}).waitFor();
    assert.equal(await page.locator('#teacher-name').getAttribute('aria-invalid'), 'true');
    await page.waitForFunction(() => document.querySelector('.teacher-form [role=alert]') === document.activeElement);
    await page.locator('#teacher-name').fill('Teacher fixture');
    await page.locator('#teacher-organisation').fill('Fixture school');
    await page.locator('#teacher-message').fill('Fixture teaching request');
    await page.locator('#teacher-deaf').selectOption('true');
    await shot(page, '01-application-mobile');
    assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
    unavailable = true;
    await page.getByRole('button', { name: 'Gửi đơn đăng ký', exact: true }).click();
    await page.getByRole('alert').filter({hasText: 'Đăng ký giáo viên chưa sẵn sàng.'}).waitFor();
    unavailable = false;
    await page.getByRole('button', { name: 'Gửi đơn đăng ký', exact: true }).click();
    await page.locator('[data-status=PENDING]').waitFor();
    assert.deepEqual(await page.evaluate(() => window.fixtureRealtime), {active: 1, opened: 1, max: 1});
    await shot(page, '02-pending');
    await admin.page.goto(`${origin}/app/quan-tri/giao-vien`);
    await admin.page.getByRole('link', {name: 'Phần thưởng', exact: true}).waitFor();
    await checkDialog(admin.page, 'Duyệt', false);
    await admin.page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    assert.equal(await admin.page.locator('dt').filter({hasText: 'Bạn có phải là người Điếc không?'}).count(), 1, 'owner decision: STAFF reviewers retain isDeaf visibility');
    assert.deepEqual(await admin.page.evaluate(() => window.fixtureRealtime), {active: 1, opened: 1, max: 1});
    await admin.page.getByRole('button', { name: 'Hủy', exact: true }).click();
    assert.deepEqual(writes, ['apply'], 'cancel review has no write');
    await admin.page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await admin.page.locator('#teacher-reason').fill('Chào mừng bạn đến với không gian Giáo viên.');
    reviewDelay = 750;
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByRole('dialog').getByRole('status').waitFor();
    await admin.page.keyboard.press('Escape');
    assert.equal(await admin.page.getByRole('dialog').count(), 1, 'busy dialog cannot be dismissed');
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', { exact: true }).waitFor();
    reviewDelay = 0;
    await shot(admin.page, '03-approved-admin');
    await emit(page, 'teacher-application');
    await page.locator('[data-status=APPROVED]').waitFor();
    await page.getByText('Chào mừng bạn đến với không gian Giáo viên.', {exact: true}).waitFor();
    const workspace = page.getByRole('link', { name: 'Mở không gian Giáo viên', exact: true });
    await workspace.waitFor();
    assert.equal(await workspace.getAttribute('href'), '/app/giao-vien');
    await emit(page, 'notification');
    await page.getByTestId('app-notifications').click();
    await page.getByTestId('app-notifications-panel').getByText('Bạn đã được duyệt làm giáo viên', {exact: true}).waitFor();
    await shot(page, 'approved-notification');
    await page.keyboard.press('Escape');
    await workspace.click();
    await page.locator('.teacher-workspace').waitFor();
    await shot(page, '04-real-integrated-workspace');
    assert.ok(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count() > 0);
    await page.goto(`${origin}/app/giao-vien/huong-dan`);
    await page.getByRole('heading', { name: 'Chuẩn bị trong 5 phút', exact: true }).waitFor();
    await shot(page, '05-private-guide');
    await admin.page.getByRole('button', {name: /^Đã được duyệt/}).click();
    await checkDialog(admin.page, 'Thu hồi', true);
    await admin.page.getByRole('button', { name: 'Thu hồi', exact: true }).click();
    await admin.page.locator('#teacher-reason').fill('Fixture revoke');
    reviewUnavailable = true;
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByRole('dialog').getByRole('alert').waitFor();
    assert.equal(await admin.page.locator('#teacher-reason').inputValue(), 'Fixture revoke');
    reviewUnavailable = false;
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', { exact: true }).waitFor();
    await page.reload();
    await page.getByTestId('teacher-access-denied').waitFor();
    assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
    await shot(page, '06-revoked-guide-denied');
    // A cooldown reset reaches the access gate through the same account stream.
    application.cooldownResetAt = new Date().toISOString(); application.retryAt = null;
    await emit(page, 'teacher-application');
    await page.getByText('Bạn có thể cập nhật và gửi lại đơn ngay bây giờ.', {exact: true}).waitFor();
    assert.deepEqual(await page.evaluate(() => window.fixtureRealtime), {active: 1, opened: 1, max: 1});
    application.cooldownResetAt = null; application.retryAt = undefined;
    await page.goto(`${origin}/app/ho-so/giao-vien`);
    await page.locator('[data-status=REVOKED]').waitFor();
    await emit(page, 'notification');
    await page.getByTestId('app-notifications').click();
    await page.getByTestId('app-notifications-panel').getByText('Quyền giáo viên đã bị thu hồi', {exact: true}).waitFor();
    await shot(page, 'revoked-notification');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', {name: 'Gửi lại đơn đăng ký', exact: true}).isDisabled(), true);
    await page.getByText(/Có thể gửi lại từ/).waitFor();
    await admin.page.getByRole('button', {name: /^Đã thu hồi/}).click();
    await checkDialog(admin.page, 'Cho phép gửi lại ngay', null);
    await admin.page.getByRole('button', {name: 'Cho phép gửi lại ngay', exact: true}).click();
    await admin.page.getByRole('button', {name: 'Xác nhận', exact: true}).click();
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', {exact: true}).waitFor();
    await emit(page, 'teacher-application');
    await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled);
    await shot(page, 'cooldown-reset-realtime');
    application.cooldownResetAt = null; application.retryAt = undefined;
    application.reviewedAt = '2026-01-01T00:00:00Z';
    await page.reload();
    cooldown = true;
    await page.getByRole('button', { name: 'Gửi lại đơn đăng ký', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Wait 24 hours' }).waitFor();
    await shot(page, '07-cooldown');
    cooldown = false;
    await page.getByRole('button', { name: 'Gửi lại đơn đăng ký', exact: true }).click();
    await page.locator('[data-status=PENDING]').waitFor();
    await admin.page.getByRole('button', {name: /^Đang chờ duyệt/}).click();
    await emit(admin.page, 'teacher-review');
    await checkDialog(admin.page, 'Từ chối', true);
    await admin.page.getByRole('button', { name: 'Từ chối', exact: true }).click();
    await admin.page.locator('#teacher-reason').fill('Fixture reject');
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', { exact: true }).waitFor();
    await page.goto(`${origin}/en/app/ho-so/giao-vien`);
    await page.getByRole('heading', { name: 'Apply to be a teacher', exact: true }).waitFor();
    await page.locator('[data-status=REJECTED]').waitFor();
    await shot(page, '08-rejected-english');
    await page.goto(`${origin}/app/quan-tri/giao-vien`);
    await page.getByText('Bạn không có quyền duyệt giáo viên.', { exact: true }).waitFor();
    await shot(page, '09-non-admin-denied');
    for (const prefix of ['', '/en']) {
      await page.goto(`${origin}${prefix}/huong-dan-giao-vien`);
      await page.getByRole('heading', { name: prefix ? 'SignVoice for teachers' : 'SignVoice cho giáo viên', exact: true }).waitFor();
      assert.equal(await page.locator(`a[href="${prefix}/app/ho-so/giao-vien"]`).count(), 1);
      assert.equal(await page.locator('.teacher-guide-prep').count(), 0, 'public introduction contains no private guide');
    }
    assert.deepEqual(writes, ['apply', 'approve', 'revoke', 'reset-cooldown', 'apply', 'reject']);
    const administrator = await setup(browser, true);
    await administrator.page.goto(`${origin}/app/quan-tri/giao-vien`);
    await administrator.page.getByRole('button', {name: /^Đã từ chối/}).click();
    await administrator.page.locator('dt').filter({hasText: 'Bạn có phải là người Điếc không?'}).waitFor();
    await administrator.context.close();
    const sample = {...application, status: 'PENDING', reviewedAt: null, reviewReason: '', displayName: 'Nguyễn Minh An', organisation: 'Trung tâm Ngôn ngữ ký hiệu Hoa Mai', message: 'Tôi mong muốn chuẩn bị các bộ ký hiệu trực quan để học viên cùng luyện tập trong lớp.'};
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      application = null;
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme: theme});
      await page.goto(`${origin}/app/ho-so/giao-vien`);
      await page.locator('#teacher-name').waitFor();
      await audit(page); await shot(page, `application-${width}-${theme}`);
      await page.getByRole('button', {name: 'Gửi đơn đăng ký', exact: true}).click();
      await page.getByRole('alert').filter({hasText: 'Vui lòng kiểm tra'}).waitFor();
      await audit(page); await shot(page, `validation-${width}-${theme}`);
      await page.evaluate(() => {document.documentElement.style.fontSize = '200%';}); await audit(page);
      await page.goto(`${origin}/app/ho-so`);
      await page.getByTestId('teacher-settings').waitFor();
      await audit(page); await shot(page, `settings-${width}-${theme}`);
      await page.evaluate(() => {document.documentElement.style.fontSize = '200%';}); await audit(page);
      for (const route of ['/app', '/app/tu-dien']) {
        await page.goto(origin + route);
        try {await page.getByTestId('teacher-discovery').waitFor();} catch (error) {
          await shot(page, `discovery-failure-${width}-${theme}`);
          console.error({route, application, url: page.url(), errors, text: await page.locator('body').innerText()});
          throw error;
        }
        assert.equal(await page.getByTestId('teacher-discovery').getByRole('link').getAttribute('href'), '/app/ho-so/giao-vien');
      }
      await page.getByRole('button', {name: 'Ẩn gợi ý giáo viên'}).click();
      assert.equal(await page.getByTestId('teacher-discovery').count(), 0);
      await page.evaluate(() => {for (const key of Object.keys(localStorage)) if (key.startsWith('signvoice:teacher-suggestion:')) localStorage.removeItem(key);});
      application = sample;
      await page.goto(`${origin}/app`);
      await page.getByTestId('app-display-name').waitFor();
      assert.equal(await page.getByTestId('teacher-discovery').count(), 0);
      await admin.page.setViewportSize({width, height: 900}); await admin.page.emulateMedia({colorScheme: theme});
      await admin.page.goto(`${origin}/app/quan-tri/giao-vien`);
      await admin.page.locator('.teacher-detail').waitFor();
      await audit(admin.page); await shot(admin.page, `admin-${width}-${theme}`);
      await admin.page.locator('#teacher-search').fill('không tồn tại');
      await admin.page.locator('.teacher-empty').waitFor();
      await admin.page.locator('#teacher-search').fill('hoa mai');
      await admin.page.locator('.teacher-detail').waitFor();
      await admin.page.evaluate(() => {document.documentElement.style.fontSize = '200%';}); await audit(admin.page);
      await admin.page.getByRole('button', {name: 'Duyệt', exact: true}).click();
      await admin.page.getByRole('dialog').waitFor(); await audit(admin.page);
      await admin.page.keyboard.press('Escape');
      assert.equal(await admin.page.getByRole('dialog').count(), 0);
      assert.equal(await admin.page.getByRole('button', {name: 'Duyệt', exact: true}).evaluate(element => element === document.activeElement), true);
      for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED']) {
        application = {...sample, status, reviewReason: status === 'REJECTED' || status === 'REVOKED' ? 'Vui lòng bổ sung nơi công tác và nhu cầu giảng dạy để xét duyệt lại.' : '', reviewedAt: status === 'PENDING' ? null : new Date().toISOString(), retryAt: undefined, cooldownResetAt: null};
        await page.goto(`${origin}/app/ho-so/giao-vien`);
        await page.locator(`.teacher-status-hero [data-status=${status}]`).waitFor();
        assert.equal(await page.locator('.teacher-form').count(), ['PENDING', 'APPROVED'].includes(status) ? 0 : 1);
        if (['PENDING', 'APPROVED'].includes(status)) {
          await page.getByText('Xem thông tin đã gửi', {exact: true}).click();
          await page.getByText(sample.organisation, {exact: true}).waitFor();
          await page.getByText('Xem thông tin đã gửi', {exact: true}).click();
        }
        const heading = await page.locator('.teacher-hero h1').boundingBox(), subtitle = await page.locator('.teacher-hero p').boundingBox();
        assert.ok(Math.abs(heading.x - subtitle.x) < 1 && subtitle.y >= heading.y + heading.height, 'header stacks and aligns left');
        await audit(page); await shot(page, `status-${status}-${width}-${theme}`);
      }
      application = {...application, cooldownResetAt: new Date().toISOString(), retryAt: null};
      await page.reload();
      await page.getByRole('button', {name: 'Gửi lại đơn', exact: true}).click();
      assert.equal(await page.locator('#teacher-name').evaluate(el => el === document.activeElement), true);
      await audit(page); await shot(page, `status-reapply-ready-${width}-${theme}`);
      for (const [action, label, status] of [['approve', 'Duyệt', 'PENDING'], ['reject', 'Từ chối', 'PENDING'], ['revoke', 'Thu hồi', 'APPROVED'], ['reset-cooldown', 'Cho phép gửi lại ngay', 'REVOKED']]) {
        application = {...sample, status};
        await admin.page.goto(`${origin}/app/quan-tri/giao-vien`);
        if (status !== 'PENDING') await admin.page.getByRole('button', {name: status === 'APPROVED' ? /^Đã được duyệt/ : /^Đã thu hồi/}).click();
        await checkDialog(admin.page, label, action === 'reset-cooldown' ? null : action !== 'approve');
        await admin.page.getByRole('button', {name: label, exact: true}).click();
        await admin.page.getByRole('dialog').waitFor();
        if (action !== 'reset-cooldown') await admin.page.locator('#teacher-reason').fill(action === 'approve' ? 'Chào mừng bạn đến với không gian Giáo viên.' : 'Vui lòng bổ sung thông tin nơi công tác và nhu cầu giảng dạy.');
        await audit(admin.page); await shot(admin.page, `dialog-${action}-${width}-${theme}`);
        await admin.page.keyboard.press('Escape');
      }
    }
    assert.deepEqual(writes, ['apply', 'approve', 'revoke', 'reset-cooldown', 'apply', 'reject']);
    // When streaming is unavailable, focus and interval reads still update status without discarding drafts.
    application = {...sample, status: 'REVOKED', reviewedAt: new Date().toISOString(), reviewReason: 'Kiểm tra thông tin', cooldownResetAt: null, retryAt: undefined};
    await page.evaluate(() => sessionStorage.setItem('fixture:sse-off', 'yes'));
    await page.goto(`${origin}/app/ho-so/giao-vien`);
    await page.locator('[data-status=REVOKED]').waitFor();
    assert.equal(await page.getByRole('button', {name: 'Gửi lại đơn đăng ký', exact: true}).isDisabled(), true);
    await page.locator('#teacher-message').fill('Bản nháp đang chỉnh sửa');
    application = {...application, cooldownResetAt: new Date().toISOString(), retryAt: null};
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled);
    assert.equal(await page.locator('#teacher-message').inputValue(), 'Bản nháp đang chỉnh sửa');
    assert.equal(await page.locator('#teacher-deaf').getAttribute('required'), null);
    await shot(page, 'sse-unavailable-focus');
    application = {...application, status: 'APPROVED', cooldownResetAt: null, version: application.version + 1};
    await page.locator('[data-status=APPROVED]').waitFor({timeout: 40000});
    await page.getByRole('link', {name: 'Mở không gian Giáo viên', exact: true}).waitFor();
    await shot(page, 'sse-unavailable-poll');
    assert.deepEqual(errors, []);
    await require('./presentation-live.cjs').liveFollow(browser, origin, fixtures);
    await require('./collection-teaching.cjs').collectionTeaching(browser, origin, fixtures);
    console.log(JSON.stringify({ result: 'PASS', writes, screenshots, viewports: [1440, 390], themes: ['light', 'dark'], textScale: '200%', axe: true, keyboardFocus: true, integratedWorkspace: true, privateGuide: true, staffApproval: true, cooldownReset: true, realtime: true, fallbackFocus: true, fallbackPoll: true, preservesDraft: true, fixtureOnly: true }, null, 2));
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
