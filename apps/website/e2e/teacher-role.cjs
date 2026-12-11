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
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.TEACHROLE_IMAGE_DIR || path.join(os.tmpdir(), 'signvoice-teacher-role-e2e');
const userId = (9999).toString(16).padStart(24, '0');
let application = null, cooldown = false;
const writes = [], errors = [];
async function setup(browser, admin = false) {
  const context = await browser.newContext({ viewport: { width: admin ? 1440 : 390, height: 900 }, reducedMotion: 'reduce' });
  await fixtures(context);
  await context.route('**/api/v1/**', async route => {
    const request = route.request(), p = new URL(request.url()).pathname;
    const ok = data => route.fulfill({ json: { success: true, data } });
    if (p.endsWith('/auth/me')) return ok({ id: admin ? 'a'.repeat(24) : userId, displayName: admin ? 'Admin fixture' : 'Teacher fixture',
      isGuest: false, role: admin ? 'ADMIN' : 'USER', permissions: admin ? ['admin:access', 'users:write'] : application?.status === 'APPROVED' ? ['teacher:use'] : [] });
    if (p === '/api/v1/teachers/me') return ok(application);
    if (p === '/api/v1/teachers/apply') {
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
    if (/\/admin\/teachers\/[a-f\d]{24}\/(approve|revoke|reject)$/.test(p)) {
      assert.ok(admin);
      const action = p.split('/').at(-1), body = request.postDataJSON();
      assert.equal(request.method(), 'POST');
      assert.equal(body.version, application.version);
      if (action !== 'approve') assert.ok(body.reason.trim());
      writes.push(action);
      application = { ...application, status: { approve: 'APPROVED', revoke: 'REVOKED', reject: 'REJECTED' }[action],
        version: application.version + 1, reviewReason: body.reason || '', reviewedAt: new Date().toISOString() };
      return ok(application);
    }
    if (p === '/api/v1/sign-collections') return ok({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return { context, page };
}
async function shot(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: no horizontal overflow`);
  await page.screenshot({ path: path.join(images, `${name}.png`), fullPage: true });
}
async function run() {
  fs.mkdirSync(images, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const member = await setup(browser), admin = await setup(browser, true), page = member.page;
    for (const route of ['/app/giao-vien', '/app/giao-vien/chuan-bi', '/app/giao-vien/trinh-chieu', '/app/giao-vien/huong-dan']) {
      await page.goto(origin + route);
      await page.getByTestId('teacher-access-denied').waitFor();
      assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
      assert.equal(await page.getByRole('link', { name: 'Đăng ký làm giáo viên', exact: true }).getAttribute('href'), '/app/ho-so/giao-vien');
    }
    await page.goto(`${origin}/app/ho-so/giao-vien`);
    await page.locator('#teacher-name').fill('Teacher fixture');
    await page.locator('#teacher-organisation').fill('Fixture school');
    await page.locator('#teacher-message').fill('Fixture teaching request');
    await shot(page, '01-application-mobile');
    assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Gửi đơn đăng ký', exact: true }).click();
    await page.locator('[data-status=PENDING]').waitFor();
    await shot(page, '02-pending');
    await admin.page.goto(`${origin}/app/quan-tri/giao-vien`);
    await admin.page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await admin.page.getByRole('button', { name: 'Hủy', exact: true }).click();
    assert.deepEqual(writes, ['apply'], 'cancel review has no write');
    await admin.page.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', { exact: true }).waitFor();
    await shot(admin.page, '03-approved-admin');
    await page.getByRole('button', { name: 'Tải lại', exact: true }).click();
    await page.locator('[data-status=APPROVED]').waitFor();
    assert.equal(await page.getByRole('link', { name: 'Mở không gian Giáo viên', exact: true }).count(), 0, 'stale session has no teacher link');
    await page.getByRole('button', { name: 'Tải lại', exact: true }).click();
    const workspace = page.getByRole('link', { name: 'Mở không gian Giáo viên', exact: true });
    await workspace.waitFor();
    assert.equal(await workspace.getAttribute('href'), '/app/giao-vien');
    await workspace.click();
    await page.locator('.teacher-workspace').waitFor();
    await shot(page, '04-real-integrated-workspace');
    assert.ok(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count() > 0);
    await page.goto(`${origin}/app/giao-vien/huong-dan`);
    await page.getByRole('heading', { name: 'Chuẩn bị trong 5 phút', exact: true }).waitFor();
    await shot(page, '05-private-guide');
    await admin.page.locator('#teacher-filter').selectOption('APPROVED');
    await admin.page.getByRole('button', { name: 'Thu hồi', exact: true }).click();
    await admin.page.locator('#teacher-reason').fill('Fixture revoke');
    await admin.page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await admin.page.getByText('Đã lưu kết quả xét duyệt.', { exact: true }).waitFor();
    await page.reload();
    await page.getByTestId('teacher-access-denied').waitFor();
    assert.equal(await page.getByRole('link', { name: 'Giáo viên', exact: true }).count(), 0);
    await shot(page, '06-revoked-guide-denied');
    await page.goto(`${origin}/app/ho-so/giao-vien`);
    await page.locator('[data-status=REVOKED]').waitFor();
    cooldown = true;
    await page.getByRole('button', { name: 'Gửi lại đơn đăng ký', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Vui lòng chờ đủ 24 giờ' }).waitFor();
    await shot(page, '07-cooldown');
    cooldown = false;
    await page.getByRole('button', { name: 'Gửi lại đơn đăng ký', exact: true }).click();
    await page.locator('[data-status=PENDING]').waitFor();
    await admin.page.locator('#teacher-filter').selectOption('PENDING');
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
    assert.deepEqual(writes, ['apply', 'approve', 'revoke', 'apply', 'reject']);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ result: 'PASS', writes, screenshots: 9, integratedWorkspace: true, privateGuide: true, fixtureOnly: true }, null, 2));
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
