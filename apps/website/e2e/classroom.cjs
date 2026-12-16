// Production browser UI with isolated API fixtures; backend behavior has integration tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name); if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.R4C_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const id = 'c'.repeat(24), inviteId = 'd'.repeat(24), memberId = 'e'.repeat(24), code = 'ABCD-EFGH';
const consent = {version: '2026-12-11', shows: [], neverShows: []};
let classroom, understood = false, membership, invitation = false, removed = false, unavailable = false;
let screenshots = 0;
const writes = [], errors = [], members = [];
const removedMembers = new Set();
const preview = () => ({className: classroom.name, teacherName: 'Cô Mai', teacherVerified: true, joinMode: classroom.joinMode, consent});
async function setup(browser, teacher, displayName = 'Phạm Phước Tuệ') {
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, reducedMotion: 'reduce'});
  await fixtures(context);
  await context.route('**/api/v1/**', route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname, method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    const ok = (data, status = 200) => route.fulfill({status, json: {success: true, data}});
    const fail = (code, status = 503) => route.fulfill({status, json: {success: false, error: {code, message: code}}});
    if (p.endsWith('/auth/me')) return ok({id: (9999).toString(16).padStart(24, '0'), displayName: teacher ? 'Cô Mai' : displayName, isGuest: false, role: 'USER', permissions: teacher ? ['teacher:use'] : []});
    if (p === '/api/v1/teachers/onboarding') {
      if (method === 'POST') {understood = true; writes.push('onboarding');}
      return ok({understood});
    }
    if (p === '/api/v1/teachers/me') return ok(teacher ? {id: 'a'.repeat(24), displayName: 'Cô Mai', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED', version: 1} : null);
    if (p === '/api/v1/sign-collections') return ok({items: [], pagination: {page: 1, pages: 1, total: 0}});
    if (p === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
    if (p === '/api/v1/classes') {
      if (unavailable) return fail('CLASS_INDEXES_NOT_READY');
      if (method === 'POST') {writes.push('create'); classroom = {id, name: body.name, description: body.description, joinMode: body.joinMode, status: 'ACTIVE', studentCount: 0, pendingCount: 0, joinCodeActive: true}; return ok({class: classroom, joinCode: code}, 201);}
      return ok({items: classroom ? [{...classroom, studentCount: members.filter(row => row.state === 'ACTIVE').length, pendingCount: members.filter(row => row.state === 'PENDING').length}] : [], nextCursor: null});
    }
    if (p === `/api/v1/classes/${id}/assignments`) return ok({items: [], nextCursor: null, summary: {active: 0, overdue: 0, cancelled: 0}});
    if (p === `/api/v1/classes/${id}/members`) return ok({items: members.filter(row => row.state === (url.searchParams.get('state') || 'ACTIVE')), nextCursor: null});
    if (p === `/api/v1/classes/${id}`) return ok({...classroom, studentCount: members.filter(row => row.state === 'ACTIVE').length, pendingCount: members.filter(row => row.state === 'PENDING').length});
    if (p === `/api/v1/classes/${id}/join-code`) {writes.push(method === 'DELETE' ? 'disable' : 'rotate'); classroom.joinCodeActive = method !== 'DELETE'; return ok(method === 'DELETE' ? {joinCodeActive: false} : {joinCode: code});}
    if (p === `/api/v1/classes/${id}/invitations`) {
      assert.ok(['student@example.test', 'second@example.test'].includes(body.identifier));
      const target = body.identifier === 'student@example.test' ? memberId : 'f'.repeat(24);
      if (removedMembers.delete(target)) writes.push(`reinvite:${target}`);
      if (target === memberId) invitation = true;
      writes.push('invite'); return ok({accepted: true}, 202);
    }
    if (p === '/api/v1/me/classes') return ok({items: membership ? [{classId: id, name: classroom.name, teacherName: 'Cô Mai', teacherVerified: true, role: 'STUDENT', state: membership, classAlias: 'Hoa', archived: false, suspended: false, consentCurrent: true, consentVersion: consent.version}] : [], invitations: invitation ? [{id: inviteId, ...preview()}] : []});
    if (p === '/api/v1/classes/join/preview') return ok(preview());
    if (p === '/api/v1/classes/join' || p === `/api/v1/class-invitations/${inviteId}/accept`) {
      assert.equal(body.eligibilityConfirmed, true); assert.equal(body.consentVersion, consent.version); assert.equal(body.classAlias, 'Hoa');
      writes.push('consent'); invitation = false; membership = classroom.joinMode === 'APPROVE' ? 'PENDING' : 'ACTIVE';
      members.push({memberId, displayName: body.classAlias, note: '', state: membership, joinedAt: '2026-12-12T00:00:00Z'});
      return ok({membership: {classId: id, state: membership}}, 201);
    }
    if (p === `/api/v1/classes/${id}/members/${memberId}/approve`) {members[0].state = membership = 'ACTIVE'; writes.push('approve'); return ok({memberId, state: 'ACTIVE'});}
    if ([memberId, 'f'.repeat(24)].some(value => p === `/api/v1/classes/${id}/members/${value}`)) {
      const target = p.split('/').at(-1), index = members.findIndex(row => row.memberId === target);
      if (method === 'PATCH') {members[index].displayName = body.displayName; members[index].note = body.note; writes.push('edit'); return ok(members[index]);}
      members.splice(index, 1); if (target === memberId) membership = undefined;
      removedMembers.add(target); removed = true; writes.push('remove'); return ok({memberId: target, state: 'REMOVED'});
    }
    if (p === `/api/v1/classes/${id}/members/${memberId}/restore`) {assert.ok(removed); removed = false; writes.push('restore'); return ok({restored: true});}
    if (p === `/api/v1/classes/${id}/membership`) {
      if (method === 'DELETE') {membership = undefined; members.length = 0; writes.push('leave'); return ok({left: true});}
      return ok({classAlias: body.classAlias});
    }
    if (p === '/api/v1/realtime') return route.fulfill({status: 503, body: ''});
    return route.fallback();
  });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  return {context, page};
}
async function audit(page) {
  // Form interactions scroll the page; audit complete targets below the fixed header.
  await page.evaluate(() => {window.scrollTo({top: 0, behavior: 'instant'});});
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(row => ({id: row.id, targets: row.nodes.map(node => ({target: node.target, reason: node.failureSummary}))})));
  assert.deepEqual(violations, []);
  const overflow = await page.evaluate(() => ({width: innerWidth, scroll: document.documentElement.scrollWidth, nodes: [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 12).map(el => ({tag: el.tagName, class: el.className, width: el.getBoundingClientRect().width}))}));
  assert.ok(overflow.scroll <= overflow.width + 1, JSON.stringify(overflow));
}
async function shot(page, name) {await page.screenshot({path: path.join(images, `UI1214-TCLASS-FIX1-${name}.png`), fullPage: true}); screenshots++;}
async function aliasRegressions(browser) {
  for (const invited of [false, true]) for (const displayName of ['A'.repeat(40), 'A'.repeat(41), 'student@example.test', 'HTTPS://example.test']) {
    const {context, page} = await setup(browser, false, displayName);
    const submitted = [];
    await context.route('**/api/v1/me/classes', route => route.fulfill({json: {success: true, data: {items: [], invitations: invited ? [{id: inviteId, className: 'Alias class', teacherName: 'Teacher', teacherVerified: true, joinMode: 'OPEN', consent}] : []}}}));
    await context.route('**/api/v1/classes/join/preview', route => route.fulfill({json: {success: true, data: {className: 'Alias class', teacherName: 'Teacher', teacherVerified: true, joinMode: 'OPEN', consent}}}));
    const endpoint = invited ? `/class-invitations/${inviteId}/accept` : '/classes/join';
    await context.route(`**/api/v1${endpoint}`, route => {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({status: 201, json: {success: true, data: {membership: {state: 'ACTIVE'}}}});
    });
    await page.goto(origin + '/en/app/lop-cua-toi' + (invited ? '' : '?code=' + code));
    if (invited) await page.getByRole('button', {name: 'Review and consent', exact: true}).click();
    const form = page.locator('.class-consent'), alias = form.locator('input[name="classAlias"]'), submit = form.locator('button[type="submit"]');
    await alias.waitFor();
    assert.equal(await alias.inputValue(), displayName);
    await form.locator('input[type="checkbox"]').check();
    if (displayName.length === 40 && !displayName.includes('@')) {
      assert.equal(await submit.isEnabled(), true);
    } else {
      await form.getByRole('alert').getByText('Please edit your class alias:', {exact: false}).waitFor();
      assert.equal(await alias.getAttribute('aria-invalid'), 'true');
      assert.equal(await submit.isEnabled(), false);
      if (!invited && displayName.length === 41) {await audit(page); await shot(page, 'invalid-default-alias');}
      // Bypass native form validation to exercise the submit guard as well.
      await form.evaluate(element => element.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true})));
      assert.deepEqual(submitted, [], 'an invalid untouched account name never reaches the API');
      await alias.fill('  Hoa  ');
      assert.equal(await alias.getAttribute('aria-invalid'), 'false');
      assert.equal(await form.getByRole('alert').count(), 0);
    }
    await submit.click();
    await form.waitFor({state: 'detached'});
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].classAlias, displayName.length === 40 ? displayName : 'Hoa');
    await context.close();
  }
}
async function rosterRegressions(page) {
  const requests = [];
  const record = request => {if (request.method() === 'GET' && new URL(request.url()).pathname === `/api/v1/classes/${id}/members`) requests.push(new URL(request.url()).searchParams.get('state'));};
  page.on('request', record);
  try {
    await page.reload();
    assert.equal(await page.getByRole('tab', {name: /^Bài tập/}).getAttribute('aria-selected'), 'true');
    await page.locator('#class-tab-ACTIVE').click();
    await page.locator('#class-panel-members .class-empty').waitFor();
    assert.deepEqual(requests, ['ACTIVE']);
    await page.locator('#class-tab-PENDING').click();
    await page.locator('#class-panel-members .class-empty').waitFor();
    assert.deepEqual(requests, ['ACTIVE', 'PENDING']);
    for (const keyboard of [false, true]) {
      if (keyboard) await page.keyboard.press('End'); else await page.locator('#class-tab-INVITE').click();
      assert.equal(await page.locator('#class-panel-members').isVisible(), false);
      // Let effects and network requests run before testing the absence of a hidden fetch.
      await page.waitForTimeout(150);
      assert.deepEqual(requests, ['ACTIVE', 'PENDING']);
      if (keyboard) await page.keyboard.press('ArrowLeft'); else await page.locator('#class-tab-PENDING').click();
      await page.locator('#class-panel-members .class-empty').waitFor();
      await page.waitForTimeout(150);
      assert.deepEqual(requests, ['ACTIVE', 'PENDING'], 'Requests → Invite → Requests reuses the roster');
    }
  } finally {page.off('request', record);}
}
async function consentRegressions(browser) {
  const codeB = 'JKLM-NPQR';
  for (const qr of [false, true]) {
    const {context, page} = await setup(browser, false);
    let release, started;
    const pending = new Promise(resolve => {release = resolve;});
    const requested = new Promise(resolve => {started = resolve;});
    const submitted = [];
    await context.route('**/api/v1/me/classes', route => route.fulfill({json: {success: true, data: {items: [], invitations: []}}}));
    await context.route('**/api/v1/classes/join/preview', async route => {
      const requestedCode = route.request().postDataJSON().code;
      if (requestedCode === code) {started(); await pending;}
      await route.fulfill({json: {success: true, data: {className: requestedCode === code ? 'Class A' : 'Class B', teacherName: requestedCode === code ? 'Teacher A' : 'Teacher B', teacherVerified: true, joinMode: 'OPEN', consent}}});
    });
    await context.route('**/api/v1/classes/join', route => {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({status: 201, json: {success: true, data: {membership: {state: 'ACTIVE'}}}});
    });
    await page.goto(origin + '/en/app/lop-cua-toi' + (qr ? '?code=' + code : ''));
    const input = page.locator('input[name="code"]');
    if (!qr) {await input.fill(code); await input.locator('..').locator('..').getByRole('button', {name: 'Preview class', exact: true}).click();}
    await requested;
    await input.fill(codeB);
    const finished = page.waitForResponse(response => response.url().endsWith('/classes/join/preview'));
    release(); await finished;
    await page.getByRole('button', {name: 'Preview class', exact: true}).waitFor({state: 'visible'});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.getByRole('heading', {name: 'Class A', exact: true}).count(), 0, `${qr ? 'QR' : 'manual'} stale preview is discarded`);
    assert.equal(await page.getByRole('button', {name: 'Agree and join', exact: true}).count(), 0);
    await page.getByRole('button', {name: 'Preview class', exact: true}).click();
    await page.getByRole('heading', {name: 'Class B', exact: true}).waitFor();
    await page.getByText('Teacher: Teacher B', {exact: true}).waitFor();
    assert.equal(await page.locator('input[name="classAlias"]').inputValue(), 'Phạm Phước Tuệ');
    if (!qr) await page.locator('input[name="classAlias"]').fill('Hoa');
    await page.locator('.class-consent input[type="checkbox"]').check();
    await page.locator('.class-consent button[type="submit"]').click();
    await page.locator('.class-consent').waitFor({state: 'detached'});
    assert.equal(submitted.length, 1); assert.equal(submitted[0].code, codeB);
    assert.equal(submitted[0].classAlias, qr ? 'Phạm Phước Tuệ' : 'Hoa');
    await context.close();
  }
  const {context, page} = await setup(browser, false);
  await context.route('**/api/v1/me/classes', route => route.fulfill({json: {success: true, data: {items: [{classId: id, name: 'Open draft', teacherName: 'Draft teacher', teacherVerified: false, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Hoa', archived: false, suspended: false, consentCurrent: false, consentVersion: consent.version}], invitations: []}}}));
  await page.goto(origin + '/en/app/lop-cua-toi');
  await page.locator('.class-notice button').click();
  const renewal = page.locator('.class-consent');
  await renewal.getByText('Draft class · teacher awaiting verification', {exact: true}).waitFor();
  assert.equal(await renewal.getByText('Teacher approval required', {exact: true}).count(), 0);
  assert.equal(await renewal.locator('input[name="classAlias"]').count(), 0);
  await audit(page);
  await context.close();
}
async function run() {
  fs.mkdirSync(images, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    await aliasRegressions(browser);
    await consentRegressions(browser);
    const signedOut = await browser.newContext();
    await signedOut.route('**/api/v1/**', route => route.fulfill({status: 401, json: {success: false, error: {code: 'AUTH_REQUIRED', message: 'Login required'}}}));
    const loginPage = await signedOut.newPage();
    await loginPage.goto(origin + '/app/lop-cua-toi?code=' + code);
    await loginPage.waitForURL(/\/dang-nhap\?/);
    assert.equal(new URL(loginPage.url()).searchParams.get('returnTo'), '/app/lop-cua-toi?code=' + code);
    await signedOut.close();
    const owner = await setup(browser, true), student = await setup(browser, false), page = owner.page;
    await page.goto(origin + '/app/giao-vien');
    await page.getByTestId('teacher-onboarding').waitFor();
    await page.emulateMedia({colorScheme: 'light'}); await shot(page, 'teacher-onboarding-1440-light');
    const nav = page.getByRole('navigation', {name: 'Không gian Giáo viên'});
    assert.equal(await nav.getByRole('link', {name: 'Học sinh', exact: true}).count(), 1);
    assert.equal(await nav.getByRole('link', {name: 'Hướng dẫn cho giáo viên', exact: true}).count(), 0);
    await page.getByRole('button', {name: 'Đã hiểu', exact: true}).click();
    await page.getByTestId('teacher-onboarding').waitFor({state: 'detached'});
    await page.reload(); assert.equal(await page.getByTestId('teacher-onboarding').count(), 0);
    await page.goto(origin + '/app/giao-vien/hoc-sinh');
    await page.getByRole('heading', {name: 'Lớp học đầu tiên bắt đầu từ đây'}).waitFor();
    await page.getByRole('button', {name: 'Tạo lớp mới', exact: true}).first().click();
    const form = page.getByRole('form', {name: 'Tạo lớp mới'});
    await form.getByLabel('Tên lớp', {exact: true}).fill('Ký hiệu mỗi ngày');
    await form.getByLabel('Mô tả ngắn (tùy chọn)').fill('Lớp buổi sáng · Cùng học, cùng hiểu');
    await form.getByRole('button', {name: 'Tạo lớp', exact: true}).click();
    await page.getByText(code, {exact: true}).waitFor();
    await page.getByRole('img', {name: 'Mã QR mở màn đồng ý tham gia lớp'}).waitFor();
    const inviteTab = page.getByRole('tab', {name: 'Mời', exact: true});
    await inviteTab.focus(); await page.keyboard.press('Home');
    assert.equal(await page.getByRole('tab', {name: /^Bài tập/}).getAttribute('aria-selected'), 'true');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('tab', {name: /^Học sinh/}).getAttribute('aria-selected'), 'true');
    await audit(page); await shot(page, 'students-empty');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('tab', {name: /^Yêu cầu/}).getAttribute('aria-selected'), 'true');
    await audit(page); await shot(page, 'requests-empty');
    await page.keyboard.press('End');
    assert.equal(await inviteTab.getAttribute('aria-selected'), 'true');
    await rosterRegressions(page);
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      await page.setViewportSize({width, height: 1000}); await page.emulateMedia({colorScheme: theme});
      for (const [tab, name] of [['ACTIVE', 'students'], ['PENDING', 'requests'], ['INVITE', 'invite']]) {
        await page.locator(`#class-tab-${tab}`).click();
        await audit(page); await shot(page, `teacher-${name}-${width}-${theme}`);
      }
    }
    await page.getByLabel('Email học sinh').fill('student@example.test'); await page.getByRole('button', {name: 'Gửi lời mời', exact: true}).click();
    await page.getByText(/Đã tiếp nhận/).waitFor();
    const before = writes.filter(value => value === 'consent').length;
    await student.page.goto(origin + '/app/lop-cua-toi?code=' + code);
    await student.page.getByRole('form', {name: 'Trước khi tham gia lớp'}).waitFor();
    assert.equal(writes.filter(value => value === 'consent').length, before, 'QR preview does not enrol');
    assert.equal(await student.page.locator('input[name=classAlias]').inputValue(), 'Phạm Phước Tuệ');
    assert.equal(await student.page.locator('.class-consent ul').count(), 0);
    await student.page.locator('input[name=classAlias]').fill('');
    assert.equal(await student.page.locator('input[name=classAlias]').inputValue(), '');
    await student.page.locator('input[name=classAlias]').fill('Phạm Phước Tuệ');
    assert.equal(await student.page.getByRole('button', {name: 'Đồng ý và tham gia', exact: true}).isEnabled(), false);
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      await student.page.setViewportSize({width, height: 1000}); await student.page.emulateMedia({colorScheme: theme});
      await audit(student.page); await shot(student.page, `student-consent-${width}-${theme}`);
    }
    await student.page.getByRole('textbox', {name: /^Tên bạn muốn dùng trong lớp/}).fill('Hoa');
    await student.page.getByRole('checkbox', {name: 'Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.'}).check();
    await student.page.getByRole('button', {name: 'Đồng ý và tham gia', exact: true}).click();
    await student.page.getByText(/Đang chờ giáo viên duyệt/).waitFor();
    await page.reload(); await page.getByRole('tab', {name: /^Yêu cầu/}).click();
    await page.getByRole('heading', {name: 'Hoa', exact: true}).waitFor();
    await page.getByRole('button', {name: 'Duyệt', exact: true}).click();
    await page.getByRole('tab', {name: /^Học sinh/}).click();
    await page.locator('.class-member-title-row strong').filter({hasText: /^Hoa$/}).waitFor();
    await page.getByRole('button', {name: 'Sửa', exact: true}).click();
    await page.getByLabel('Tên hiển thị riêng trong lớp').fill('Hoa A'); await page.getByLabel('Ghi chú riêng của giáo viên').fill('Nhóm sáng');
    await page.getByRole('button', {name: 'Lưu thay đổi', exact: true}).click();
    await page.locator('.class-member-title-row strong').filter({hasText: /^Hoa A$/}).waitFor();
    await audit(page); await shot(page, 'teacher-roster-390-dark');
    await student.page.reload(); assert.equal(await student.page.getByText('Nhóm sáng', {exact: true}).count(), 0);
    const removals = writes.filter(value => value === 'remove').length;
    await page.getByRole('button', {name: 'Gỡ khỏi lớp', exact: true}).click(); await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({state: 'detached'});
    assert.equal(writes.filter(value => value === 'remove').length, removals);
    members.push({memberId: 'f'.repeat(24), displayName: 'Sen', note: '', state: 'ACTIVE', joinedAt: '2026-12-12T00:00:00Z'});
    await page.getByRole('button', {name: 'Gỡ khỏi lớp', exact: true}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Gỡ khỏi lớp', exact: true}).click();
    await page.locator('.class-member-title-row strong').filter({hasText: /^Sen$/}).waitFor();
    await page.getByRole('button', {name: 'Gỡ khỏi lớp', exact: true}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Gỡ khỏi lớp', exact: true}).click();
    await page.getByRole('button', {name: 'Tất cả lớp', exact: true}).click();
    await page.getByRole('button', {name: 'Quản lý lớp', exact: true}).click();
    await page.waitForURL(url => url.searchParams.get('class') === id);
    await page.getByRole('tab', {name: 'Mời', exact: true}).click(); await page.getByLabel('Email học sinh').waitFor();
    await page.reload();
    await page.getByRole('tab', {name: 'Mời', exact: true}).click();
    await page.getByText(/Có thể mời lại học sinh đã gỡ/).waitFor();
    await page.getByLabel('Email học sinh').fill('second@example.test'); await page.getByRole('button', {name: 'Gửi lời mời', exact: true}).click();
    await page.getByText(/Đã tiếp nhận/).waitFor();
    await page.getByLabel('Email học sinh').fill('student@example.test'); await page.getByRole('button', {name: 'Gửi lời mời', exact: true}).click();
    await page.waitForFunction(() => document.querySelector('input[name="identifier"]')?.value === '');
    assert.equal(removedMembers.size, 0); assert.equal(members.length, 0); assert.equal(membership, undefined);
    await student.page.goto(origin + '/app/lop-cua-toi');
    await student.page.getByRole('button', {name: 'Xem và đồng ý', exact: true}).click();
    await student.page.getByRole('textbox', {name: /^Tên bạn muốn dùng trong lớp/}).fill('Hoa');
    await student.page.getByRole('checkbox', {name: 'Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.'}).check();
    await student.page.getByRole('button', {name: 'Đồng ý và tham gia', exact: true}).click();
    await student.page.getByText(/Đang chờ giáo viên duyệt/).waitFor();
    await student.page.getByRole('button', {name: 'Rời lớp', exact: true}).click();
    await student.page.getByRole('dialog').getByRole('button', {name: 'Rời lớp', exact: true}).click();
    await student.page.getByText(/Bạn chưa tham gia lớp nào/).waitFor();
    unavailable = true; await page.goto(origin + '/app/giao-vien/hoc-sinh');
    await page.getByText('Chưa tải được lớp học. Kiểm tra kết nối rồi thử lại.', {exact: true}).waitFor();
    unavailable = false; await page.getByRole('button', {name: 'Thử lại', exact: true}).click();
    await page.getByRole('button', {name: 'Quản lý lớp', exact: true}).waitFor();
    await page.goto(origin + '/en/app/giao-vien/hoc-sinh'); await page.getByRole('heading', {name: 'Your classrooms', exact: true}).waitFor();
    await page.evaluate(() => {document.documentElement.style.fontSize = '200%';}); await audit(page);
    await page.getByRole('button', {name: 'Manage class', exact: true}).click();
    for (const tab of ['ACTIVE', 'PENDING', 'INVITE']) {
      await page.locator(`#class-tab-${tab}`).click(); await audit(page);
    }
    await shot(page, 'teacher-invite-en-390-200percent');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({result: 'PASS', screenshots, writes, axe: true, widths: [1440, 390], themes: ['light', 'dark'], languages: ['vi', 'en'], textScale: '200%', fixtureOnly: true}));
  } finally {await browser.close();}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
