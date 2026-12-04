// UI contract/interaction checks with fixture API responses; Mongo concurrency is covered by backend V127 tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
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
const origin = process.env.V127_ORIGIN || 'http://127.0.0.1:3497';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const output = process.env.V127_OUTPUT || 'E:/WorkSpace/SignVoice/Image';
const rewardId = 'a'.repeat(24), voucherId = 'b'.repeat(24), userId = 'c'.repeat(24), poolId = 'd'.repeat(24);
const definition = {_id: rewardId, seedKey: 'BADGE:7', name: 'Huy hiệu Tuần 1', description: 'Học liên tục 7 ngày', icon: '🏅', kind: 'BADGE',
  criteria: {type: 'STREAK_DAYS', threshold: 7}, active: true, oncePerUser: true, maxGrants: null, grantedCount: 1, validFrom: null, validTo: null,
  createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z', __v: 0};
const voucherDefinition = {...definition, _id: poolId, name: 'Ưu đãi tuần', kind: 'VOUCHER_CODE', grantedCount: 0};
(async () => {
  fs.mkdirSync(output, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({viewport: {width, height: 1000}, colorScheme: theme, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write']});
      await fixtures(context);
      await context.addInitScript(mode => localStorage.setItem('signvoice.theme', mode), theme);
      let role = 'ADMIN', seen = false, saved = false, imported = false, claimed = false, revoked = false, manual = false, feature = true, failAdmin = false, emptyAdmin = false, partialPreview = false;
      const calls = [];
      await context.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url()), p = url.pathname, method = route.request().method();
        let data; calls.push([p, method]);
        if (p.startsWith('/api/v1/admin/rewards') && failAdmin) return route.fulfill({status:500, json:{success:false,error:{code:'INTERNAL_ERROR',message:'Fixture failure'}}});
        if (p.startsWith('/api/v1/admin/rewards') && emptyAdmin) return route.fulfill({json:{success:true,data:p.endsWith('/stats') ? {byReward:[],distribution:[],evaluated:0} : p.endsWith('/grants') ? {items:[],total:0} : {enabled:true,items:[]}}});
        if (p.endsWith('/auth/me')) data = {id: userId, displayName: 'Minh Anh', email: 'fixture@example.invalid', isGuest: false, role};
        else if (p === '/api/v1/rewards') data = {enabled: feature, streakDays: 11, next: {id: 'next', name: 'Huy hiệu Tuần 2', icon: '🏅', threshold: 14},
          grants: [{...definition, status: 'GRANTED', seenAt: seen ? 'seen' : null}, {_id: voucherId, name: 'Mã ưu đãi', icon: '🎁', description: '', kind: 'VOUCHER_CODE', status: 'GRANTED', seenAt: null}]};
        else if (p.endsWith('/reveal')) {claimed = true; data = {code: 'V127-PRIVATE-CODE'};}
        else if (p.endsWith('/seen')) {seen = true; data = {seen: true};}
        else if (p === '/api/v1/admin/rewards/stats') data = {byReward: [{_id: {definitionId: rewardId, status: 'GRANTED'}, count: 1}], distribution: [{_id: 7, count: 1}], evaluated: 1};
        else if (p === '/api/v1/admin/rewards/grants') data = url.searchParams.has('export') ? {csv: 'grantId,reward\r\n1,Tuần 1', truncated: false} :
          {items: [{_id: voucherId, definitionId: rewardId, userId, name: 'Huy hiệu Tuần 1', status: 'GRANTED', streakDays: 7, grantedAt: '2026-12-04T00:00:00Z'}], total: 1};
        else if (p.endsWith('/preview')) data = {eligible: 3, wouldReceive: 3, sampled: 50, partial: partialPreview, totalIsExact: !partialPreview, nextCursor: partialPreview ? userId : null};
        else if (p.endsWith('/vouchers')) {
          if (method === 'POST') {assert.deepEqual(route.request().postDataJSON(), {codes: ['CODE-A', 'CODE-A', 'CODE-B']}); imported = true; data = {added: 2, duplicates: 1};}
          else data = {available: 2, items: [{id: voucherId, code: '••••••••', allocated: false}]};
        } else if (p.endsWith('/grant')) {manual = true; data = {id: voucherId};}
        else if (p.endsWith('/revoke')) {revoked = true; data = {revoked: true};}
        else if (p === '/api/v1/admin/rewards') data = {enabled: true, items: [definition, voucherDefinition]};
        else if (p === `/api/v1/admin/rewards/${rewardId}` && method === 'PATCH') {
          const body = route.request().postDataJSON(); assert.equal(body.name, 'Huy hiệu Tuần 1');
          assert.equal(Object.hasOwn(body, 'createdAt'), false); assert.equal(Object.hasOwn(body, 'seedKey'), false); saved = true; data = {...definition, ...body};
        } else return route.fallback();
        return route.fulfill({json: {success: true, data}});
      });
      const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(20000);
      async function capture(name, selector) {
        await page.locator(selector).waitFor(); await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${name} overflow`);
        await page.evaluate(axe);
        const violations = await page.evaluate(async () => (await axe.run(document.querySelector('main'), {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa']}})).violations);
        assert.deepEqual(violations.map(item => [item.id, item.nodes.map(node => node.target)]), []);
        await page.screenshot({path: path.join(output, `V127-${name}-${width}-${theme}.png`), fullPage: true});
      }
      await page.goto(`${origin}/app/phan-thuong`);
      await page.getByText('Còn', {exact: false}).filter({hasText: 'Huy hiệu Tuần 2'}).waitFor();
      assert.equal(await page.locator('.reward-celebration').evaluate(node => getComputedStyle(node).animationName), 'none');
      assert.notEqual(await page.locator('.reward-ring circle').last().evaluate(node => getComputedStyle(node).stroke), 'none');
      assert.equal(await page.getByText('V127-PRIVATE-CODE').count(), 0);
      await page.getByRole('button', {name: 'Xem mã ưu đãi'}).click(); await page.getByText('V127-PRIVATE-CODE').waitFor(); assert.equal(claimed, true);
      await page.getByRole('button', {name: 'Sao chép mã Mã ưu đãi'}).click(); await page.getByText('Đã sao chép.').waitFor();
      await capture('learner', '.rewards');
      await page.getByRole('button', {name: 'Tuyệt vời!'}).click(); await page.locator('.reward-celebration').waitFor({state: 'hidden'}); assert.equal(seen, true);
      await page.goto(`${origin}/app/quan-tri/phan-thuong`); await page.getByRole('button', {name: 'Chỉnh sửa', exact: true}).first().click();
      await page.getByRole('button', {name: 'Lưu phần thưởng', exact: true}).click(); await page.getByText('Đã lưu phần thưởng.').waitFor(); assert.equal(saved, true);
      await page.getByRole('button', {name: 'Xem trước khi bật'}).click(); await page.getByText('Nếu bật, 3 người', {exact: false}).waitFor();
      partialPreview = true;
      await page.getByRole('button', {name: 'Xem trước khi bật'}).click();
      await page.getByRole('status').filter({hasText: 'ít nhất 3 người'}).waitFor();
      await page.getByText(/Đã kiểm tra 50 tài khoản.*chưa phải tổng toàn hệ thống/).waitFor();
      assert.equal(await page.getByText('Nếu bật, 3 người sẽ nhận ngay khi được kiểm tra.', {exact: true}).count(), 0);
      partialPreview = false;
      await page.locator('.rewards-admin-list').first().getByRole('listitem').filter({hasText: 'Ưu đãi tuần'}).getByRole('button').click();
      await page.getByRole('button', {name: 'Kiểm tra kho mã'}).click(); await page.getByText('Còn 2 mã chưa cấp', {exact: false}).waitFor();
      await page.getByLabel('Mã ưu đãi (mỗi dòng một mã)').fill('CODE-A\nCODE-A\nCODE-B'); await page.getByRole('button', {name: 'Nhập mã', exact: true}).click();
      await page.getByText('Đã thêm 2 mã, bỏ qua 1 mã trùng.').waitFor(); assert.equal(imported, true);
      await capture('admin', '.rewards-admin');
      await page.getByRole('button', {name: 'Chỉnh sửa', exact: true}).first().click();
      await page.getByLabel('ID học viên', {exact: true}).first().fill(userId); await page.getByLabel('Lý do', {exact: true}).fill('Kiểm tra chủ sở hữu');
      await page.getByRole('button', {name: 'Cấp Huy hiệu Tuần 1', exact: true}).click(); await page.getByText('Đã cấp phần thưởng.', {exact: true}).waitFor(); assert.equal(manual, true);
      await page.getByLabel('ID lượt cấp cần thu hồi').fill(voucherId); await page.getByRole('button', {name: 'Thu hồi lượt cấp'}).click();
      await page.getByText('Đã thu hồi phần thưởng.', {exact: true}).waitFor(); assert.equal(revoked, true);
      const download = page.waitForEvent('download'); await page.getByRole('button', {name: 'Xuất CSV'}).click(); assert.equal((await download).suggestedFilename(), 'phan-thuong.csv');
      // Failed totals must never masquerade as a completed zero or an endless load.
      failAdmin = true; await page.reload();
      const loadError = page.getByRole('alert').filter({hasText:'Chưa tải đủ dữ liệu.'});
      await loadError.waitFor();
      assert.equal(await page.getByText('Đang tải…', {exact:true}).count(), 0);
      assert.equal(await page.getByText('0 lượt cấp', {exact:true}).count(), 0);
      assert.equal(await page.getByText(/Chuỗi gần nhất của 0 học viên/).count(), 0);
      assert.equal(await page.getByText('Chưa có phần thưởng.', {exact:true}).count(), 0);
      failAdmin = false; emptyAdmin = true;
      await loadError.getByRole('button', {name:'Thử lại'}).click();
      await page.getByText('0 lượt cấp', {exact:true}).waitFor();
      await page.getByText(/Chuỗi gần nhất của 0 học viên/).waitFor();
      await page.getByText('Chưa có phần thưởng.', {exact:true}).waitFor();
      assert.equal(await loadError.count(), 0);
      assert.equal(await page.getByText('Đang tải…', {exact:true}).count(), 0);
      role = 'USER'; await page.reload(); await page.getByTestId('rewards-access-denied').waitFor();
      feature = false; await page.goto(`${origin}/app/phan-thuong`); await page.getByText('Phần thưởng đang tạm tắt.').waitFor();
      assert.deepEqual(errors, []); await context.close(); console.log(`PASS V127 ${width} ${theme}: reveal/copy/seen, admin save/preview/manual/revoke/export, permission/flag, axe`);
    }
  } finally {await browser.close();}
})().catch(error => {console.error(error); process.exitCode = 1;});
