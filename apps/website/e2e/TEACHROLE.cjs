// Run against this worktree's local Next listener; API fixtures never connect to a database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.W3_PLAYWRIGHT || 'C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright');
const origin = process.env.TEACHROLE_ORIGIN || process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3117';
const images = process.env.TEACHROLE_IMAGES || 'E:/WorkSpace/SignVoice/Image';
const userId = '0123456789abcdef01234567';
let application = null;
let cooldown = false;
let grantTeacherPerm = false;
let adminReads = 0;
const errors = [];
const writes = [];
async function context(browser, admin = false) {
  const ctx = await browser.newContext({viewport: {width: 1440, height: 1050}, locale: 'vi-VN'});
  const account = {id: admin ? '0123456789abcdef01234569' : userId, displayName: admin ? 'Quản trị viên' : 'Nguyễn An', email: '', isGuest: false, role: admin ? 'ADMIN' : 'USER', permissions: admin ? ['admin:access', 'staff:access', 'users:write', 'teachers:review'] : []};
  await ctx.addInitScript(account => {
    localStorage.setItem('flutter.user_id', JSON.stringify(account.id));
    localStorage.setItem('flutter.user_role', JSON.stringify(account.role));
    localStorage.setItem('signvoice.member', JSON.stringify(account.id));
  }, account);
  await ctx.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url());
    const reply = data => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({success: true, data})});
    const body = req.postDataJSON();
    if (url.pathname.endsWith('/auth/refresh')) return reply({accessToken: 'teacher-fixture-token'});
    if (url.pathname.endsWith('/auth/me') || url.pathname.endsWith('/users/profile')) return reply({...account,
      permissions: [...account.permissions, ...(!admin && application?.status === 'APPROVED' && grantTeacherPerm ? ['teacher:use'] : [])]});
    if (url.pathname.endsWith('/users/settings')) return reply({language: new URL(req.headers().referer || origin).pathname.startsWith('/en') ? 'en' : 'vi', notificationsEnabled: false});
    if (url.pathname.endsWith('/users/notifications')) return reply({items: [], unread: 0, total: 0});
    if (url.pathname.endsWith('/users/me/deletion-request')) return reply({status: 'NONE'});
    if (url.pathname.endsWith('/realtime')) return route.fulfill({status: 503, body: ''});
    if (url.pathname.endsWith('/teachers/me')) return reply(application);
    if (url.pathname.endsWith('/teachers/apply')) {
      if (cooldown || (['REJECTED', 'REVOKED'].includes(application?.status) && Date.now() - Date.parse(application.reviewedAt) < 86400000)) {
        return route.fulfill({status: 409, contentType: 'application/json', body: JSON.stringify({success: false, error: {code: 'TEACHER_REAPPLY_COOLDOWN'}})});
      }
      writes.push({path: url.pathname, body});
      application = {...body, id: '0123456789abcdef01234568', userId, status: 'PENDING', version: (application?.version ?? 0) + 1,
        reviewedAt: null, reviewedBy: null, reviewReason: '', createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z'};
      return reply(application);
    }
    if (url.pathname === '/api/v1/admin/teachers') {
      adminReads++;
      const status = url.searchParams.get('status');
      return reply({items: application && (!status || application.status === status) ? [application] : [], nextCursor: null});
    }
    const match = url.pathname.match(/\/admin\/teachers\/[a-f0-9]+\/(approve|reject|revoke)$/);
    if (match) {
      assert.equal(body.version, application.version);
      if (match[1] !== 'approve') assert.ok(body.reason.trim());
      writes.push({path: url.pathname, body});
      application = {...application, status: {approve: 'APPROVED', reject: 'REJECTED', revoke: 'REVOKED'}[match[1]],
        reviewReason: body.reason || '', version: application.version + 1, reviewedAt: new Date().toISOString()};
      return reply(application);
    }
    return reply({items: [], total: 0});
  });
  return ctx;
}
async function shot(page, name) {
  await page.screenshot({path: path.join(images, `TEACHROLE-${name}.png`), fullPage: true});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${name}: horizontal overflow`);
}
async function review(page, action, reason) {
  await page.getByRole('button', {name: action, exact: true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  if (reason) await dialog.locator('#teacher-reason').fill(reason);
  await dialog.getByRole('button', {name: 'Xác nhận', exact: true}).click();
  await dialog.waitFor({state: 'hidden'});
  await page.getByText('Đã lưu kết quả xét duyệt.', {exact: true}).waitFor();
}
(async () => {
  fs.mkdirSync(images, {recursive: true});
  const browser = await chromium.launch({headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    const user = await context(browser);
    const page = await user.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(origin + '/app/ho-so/giao-vien');
    await page.getByLabel('Trường hoặc trung tâm *', {exact: true}).waitFor();
    await shot(page, '01-form-desktop-VI');
    await page.getByLabel('Trường hoặc trung tâm *', {exact: true}).fill('Trung tâm Hoa Mai');
    await page.getByLabel('Lời nhắn (tùy chọn)', {exact: true}).fill('Tôi muốn hỗ trợ học viên học ngôn ngữ ký hiệu.');
    await page.getByRole('button', {name: 'Gửi đơn đăng ký', exact: true}).click();
    await page.getByText('Đang chờ duyệt', {exact: true}).waitFor();
    assert.equal('isDeaf' in writes[0].body, false);
    await shot(page, '02-pending-desktop-VI');
    await page.setViewportSize({width: 390, height: 844});
    await shot(page, '03-pending-mobile-VI');
    const admin = await context(browser, true);
    const manage = await admin.newPage();
    manage.setDefaultTimeout(90000);
    manage.on('pageerror', error => errors.push(String(error)));
    await manage.goto(origin + '/app/quan-tri/giao-vien');
    await manage.getByRole('button', {name: 'Duyệt', exact: true}).waitFor();
    await shot(manage, '04-admin-desktop-VI');
    await manage.setViewportSize({width: 390, height: 844});
    await shot(manage, '05-admin-mobile-VI');
    const beforeCancel = writes.length;
    await manage.getByRole('button', {name: 'Duyệt', exact: true}).click();
    await manage.getByRole('dialog').getByRole('button', {name: 'Hủy', exact: true}).click();
    await manage.getByRole('dialog').waitFor({state: 'hidden'});
    assert.equal(writes.length, beforeCancel, 'cancelling review must not submit it');
    await review(manage, 'Duyệt');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.locator('[data-status=APPROVED]').waitFor();
    const approvedLink = page.getByRole('link', {name: 'Mở không gian Giáo viên', exact: true});
    assert.equal(await approvedLink.count(), 0, 'an old session must not link to the teacher workspace without teacher:use');
    grantTeacherPerm = true;
    await page.reload();
    await approvedLink.waitFor();
    assert.equal(await approvedLink.getAttribute('href'), '/app/giao-vien');
    // TEACHUI owns the destination route; do not stub it into existence in this fixture.
    await manage.getByRole('button', {name: /^Đã được duyệt/}).click();
    await manage.getByRole('button', {name: 'Thu hồi', exact: true}).waitFor();
    await shot(manage, '06-approved-mobile-VI');
    await review(manage, 'Thu hồi', 'Cần xác minh lại nơi công tác.');
    await page.reload();
    await page.locator('[data-status=REVOKED]').waitFor();
    await shot(page, '07-revoked-mobile-VI');
    assert.equal(await page.getByRole('button', {name: 'Gửi lại đơn đăng ký', exact: true}).isDisabled(), true);
    await page.getByText(/Có thể gửi lại từ/).waitFor();
    cooldown = true;
    application.reviewedAt = new Date(Date.now() - 86400001).toISOString();
    await page.reload();
    await page.getByRole('button', {name: 'Gửi lại đơn đăng ký', exact: true}).click();
    await page.getByRole('alert').getByText('Vui lòng chờ đủ 24 giờ kể từ khi đơn bị từ chối hoặc thu hồi trước khi gửi lại.', {exact: true}).waitFor();
    assert.equal(application.status, 'REVOKED');
    cooldown = false;
    await page.getByRole('button', {name: 'Gửi lại đơn đăng ký', exact: true}).click();
    await page.locator('[data-status=PENDING]').waitFor();
    await manage.getByRole('button', {name: /^Đang chờ duyệt/}).click();
    await manage.getByRole('button', {name: 'Từ chối', exact: true}).waitFor();
    await review(manage, 'Từ chối', 'Vui lòng bổ sung thông tin trung tâm.');
    await page.reload();
    await page.locator('[data-status=REJECTED]').waitFor();
    await shot(page, '08-rejected-mobile-VI');
    const before = adminReads;
    await page.goto(origin + '/app/quan-tri/giao-vien');
    await page.getByText('Bạn không có quyền duyệt giáo viên.', {exact: true}).waitFor();
    assert.equal(adminReads, before, 'non-admin UI must not read private applications');
    await shot(page, '09-denied-mobile-VI');
    // Preserve an English locale for this separate context; check both new translated routes.
    await admin.addCookies([{name: 'signvoice-locale', value: 'en', url: origin}]);
    await manage.goto(origin + '/en/app/quan-tri/giao-vien');
    await manage.getByRole('heading', {name: 'Review teachers', exact: true}).waitFor();
    await page.goto(origin + '/en/app/ho-so/giao-vien');
    await page.getByRole('heading', {name: 'Apply to be a teacher', exact: true}).waitFor();
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({result: 'PASS', screenshots: 9, writes: writes.length, flows: ['apply', 'pending', 'approve', 'permission-gated workspace link', 'cancel review', 'revoke', 'resubmission cooldown', 'resubmit', 'reject', 'non-admin denied', 'VI/EN', 'mobile overflow'], dependency: 'TEACHUI destination route is not exercised'}, null, 2));
  } finally {await browser.close();}
})().catch(error => {console.error(error); process.exitCode = 1;});
