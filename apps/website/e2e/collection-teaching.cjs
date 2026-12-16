// Local browser integration. Transport fixtures are shared by owner/teacher contexts; backend authz is tested separately.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function collectionTeaching(browser, origin, fixtures, audit) {
  const imageDir = process.env.TEACHROLE_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
  fs.mkdirSync(imageDir, {recursive: true});
  const id = 'c'.repeat(24), ownerId = '1'.repeat(24), teacherId = '2'.repeat(24), grantId = '3'.repeat(24), code = 'a'.repeat(32);
  const words = [{_id: '4'.repeat(24), word: 'Xin chào', definition: 'Lời chào thân thiện.', videoUrl: `/sign-media/${'b'.repeat(64)}.mp4`, isPersonal: false}];
  for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
    let grant, shared = true, deleted = false, live = false;
    const writes = [], notices = {owner: [], teacher: []}, errors = [], contexts = [];
    const collection = () => ({_id: id, name: 'Giao tiếp mỗi ngày', description: 'Cùng cộng đồng tìm hiểu những ký hiệu gần gũi trong cuộc sống.', wordCount: 1, libraryWordCount: 1, personalWordCount: 0, shared, shareCode: shared ? code : '', discoverable: false, moderationState: 'CLEAR'});
    const pageData = () => ({collection: collection(), items: words, pagination: {total: 1, page: 1, pages: 1}});
    async function setup(kind) {
      const context = await browser.newContext({viewport: {width, height: width === 390 ? 844 : 900}, colorScheme: theme, reducedMotion: 'reduce'});
      contexts.push(context); await fixtures(context);
      await context.addInitScript(theme => {
        localStorage.setItem('signvoice.theme', theme);
        const original = window.fetch;
        window.fetch = (url, init) => {
          if (String(url) !== '/api/v1/realtime') return original(url, init);
          const body = new ReadableStream({start(controller) {
            const emit = () => controller.enqueue(new TextEncoder().encode('event: collection-teaching\ndata: {}\n\nevent: notification\ndata: {}\n\n'));
            window.addEventListener('colsplit:update', emit); controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            init?.signal?.addEventListener('abort', () => {window.removeEventListener('colsplit:update', emit); controller.close();}, {once: true});
          }});
          return Promise.resolve(new Response(body, {headers: {'Content-Type': 'text/event-stream'}}));
        };
      }, theme);
      await context.route('**/api/v1/**', async route => {
        const req = route.request(), p = new URL(req.url()).pathname, method = req.method();
        const ok = data => route.fulfill({json: {success: true, data}});
        const gone = () => route.fulfill({status: 404, json: {success: false, error: {code: 'NOT_FOUND', message: 'Không tìm thấy dữ liệu.'}}});
        if (p === '/api/v1/auth/me') return ok({id: kind === 'owner' ? ownerId : teacherId, displayName: kind === 'owner' ? 'Nguyễn Minh An' : 'Trần Thu Hà', isGuest: false, role: 'USER', permissions: kind === 'teacher' ? ['teacher:use'] : []});
        if (p === '/api/v1/users/notifications') return ok({items: notices[kind], unread: notices[kind].length});
        if (p === '/api/v1/sign-collections' || p === '/api/v1/collection-teaching/owned') return ok({items: kind === 'owner' && !deleted ? [collection()] : [], pagination: {page: 1, pages: 1, total: kind === 'owner' ? 1 : 0}});
        if (p === `/api/v1/sign-collections/${id}`) {
          if (method === 'DELETE') {assert.equal(kind, 'owner'); deleted = true; writes.push('delete'); return ok({deleted: true});}
          return kind === 'owner' && !deleted ? ok(pageData()) : gone();
        }
        if (p === `/api/v1/sign-collections/${id}/share`) {shared = req.postDataJSON().enabled; writes.push(shared ? 'share' : 'unshare'); return ok({shareCode: shared ? code : '', discoveryRequested: false});}
        if (p === `/api/v1/shared-collections/${code}`) return shared ? ok(pageData()) : gone();
        if (p === '/api/v1/shared-collections') return ok({items: [{...collection(), shareCode: code}], topics: [], pagination: {page: 1, pages: 1, total: 1}});
        if (p === `/api/v1/collection-teaching/shared/${code}`) return ok({collectionId: id, own: kind === 'owner', ownerName: 'Nguyễn Minh An', grant: grant || null});
        if (p === `/api/v1/collection-teaching/shared/${code}/request`) {
          if (grant?.status === 'REVOKED') return route.fulfill({status: 409, json: {success: false, error: {code: 'COLLECTION_TEACHING_REAPPLY_COOLDOWN', message: 'Vui lòng chờ 24 giờ.'}}});
          assert.equal(kind, 'teacher'); assert.equal(method, 'POST'); writes.push('request');
          grant = {id: grantId, collectionId: id, status: 'PENDING', version: (grant?.version || 0) + 1, message: req.postDataJSON().message, teacherName: 'Trần Thu Hà'};
          notices.owner.push({_id: '5'.repeat(24), title: 'Có yêu cầu dùng bộ để dạy', body: 'Trần Thu Hà xin phép dùng bộ Giao tiếp mỗi ngày.', route: `/app/tu-dien/bo-suu-tap/${id}`, read: false, kind: 'TEACHER'});
          return ok(grant);
        }
        if (p === `/api/v1/collection-teaching/${id}/requests`) return ok({items: grant ? [grant] : [], page: 1, pages: 1});
        if (p.startsWith(`/api/v1/collection-teaching/requests/${grantId}/`)) {
          assert.equal(kind, 'owner'); assert.equal(req.postDataJSON().version, grant.version);
          const action = p.split('/').at(-1); writes.push(action); grant = {...grant, status: action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'REVOKED', version: grant.version + 1};
          if (action === 'revoke') live = false;
          notices.teacher.push({_id: (notices.teacher.length ? '7' : '6').repeat(24), title: action === 'approve' ? 'Bạn được phép dùng bộ để dạy' : 'Quyền dùng bộ để dạy đã bị thu hồi', body: 'Bộ Giao tiếp mỗi ngày.', route: '/app/giao-vien', kind: 'TEACHER', read: false});
          return ok(grant);
        }
        if (p === '/api/v1/collection-teaching/granted') return ok({items: grant?.status === 'APPROVED' && shared ? [{id: grantId, collectionId: id, name: collection().name, ownerName: 'Nguyễn Minh An'}] : [], page: 1, pages: 1});
        if (p === `/api/v1/collection-teaching/${id}/lesson`) return kind === 'owner' || grant?.status === 'APPROVED' && shared ? ok({...pageData(), readOnly: kind === 'teacher', attribution: kind === 'teacher' ? 'Nguyễn Minh An' : '', shareCode: code}) : gone();
        if (p === '/api/v1/presentations') {assert.equal(grant?.status, 'APPROVED'); live = true; writes.push('present'); return route.fulfill({status: 201, json: {success: true, data: {id: 'f'.repeat(32), position: 1, hidden: false, quiz: false, version: 1}}});}
        if (p.startsWith('/api/v1/presentations/')) return live ? method === 'DELETE' ? route.fulfill({status: 204}) : ok({position: 1, hidden: false, version: 2}) : gone();
        return route.fallback();
      });
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); return page;
    }
    const owner = await setup('owner'), teacher = await setup('teacher');
    async function shot(page, label) {
      const modal = await page.getByRole('dialog').count() > 0;
      await page.evaluate(({theme, modal}) => {document.documentElement.dataset.theme = theme; if (!modal) {document.activeElement?.blur(); window.scrollTo(0, 0);}}, {theme, modal});
      if (audit) await audit(page, `COLSPLIT/${width}/${theme}/${label}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label} no overflow`);
      await page.screenshot({path: path.join(imageDir, `COLSPLIT-VI-${width}-${theme}-${label}.png`), fullPage: !modal});
    }
    const update = page => page.evaluate(() => window.dispatchEvent(new Event('colsplit:update')));
    try {
      await owner.goto(`${origin}/app/tu-dien/bo-suu-tap/${id}`);
      await owner.getByTestId('collection-sharing-management').waitFor();
      assert.equal(await owner.getByRole('button', {name: 'Tùy chọn bộ sưu tập', exact: true}).count(), 0);
      assert.equal(await owner.getByRole('link', {name: /Trình chiếu|Dạy cùng SignVoice/}).count(), 0);
      await shot(owner, 'owner');
      await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).click();
      await owner.getByRole('dialog').getByRole('button', {name: 'Sao chép liên kết', exact: true}).waitFor();
      const dialog = owner.getByRole('dialog');
      assert.ok((await dialog.innerText()).includes('Bạn có thể ngừng chia sẻ bất cứ lúc nào.'));
      assert.ok(!(await dialog.innerText()).includes('kết thúc buổi học'));
      const bounds = await dialog.boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= (width === 390 ? 844 : 900), 'share modal fits viewport');
      const copyCode = dialog.getByRole('button', {name: 'Sao chép mã', exact: true});
      await copyCode.focus();
      assert.ok(await copyCode.evaluate(el => {const b = el.getBoundingClientRect(); const panel = el.closest('[role=dialog]').getBoundingClientRect(); return b.top >= panel.top && b.bottom <= panel.bottom;}), 'copy code remains reachable with keyboard and scroll');
      await dialog.getByRole('button', {name: 'Đóng', exact: true}).focus();
      assert.equal(await owner.getByRole('dialog').getByRole('link', {name: /Trình chiếu|Hướng dẫn/}).count(), 0);
      await shot(owner, 'share-manage'); await owner.getByRole('dialog').getByRole('button', {name: 'Đóng', exact: true}).click();
      await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Xóa bộ', exact: true}).click();
      await owner.getByTestId('collection-delete-confirm').waitFor(); await shot(owner, 'delete-dialog');
      await owner.getByRole('dialog').getByRole('button', {name: 'Giữ lại', exact: true}).click(); assert.ok(!deleted);
      await teacher.goto(`${origin}/app/tu-dien/bo-suu-tap/kham-pha`);
      await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).waitFor(); await shot(teacher, 'discovery');
      await teacher.goto(`${origin}/bo-suu-tap/chia-se/${code}`);
      await teacher.getByTestId('public-teaching-request').waitFor(); await shot(teacher, 'public-visitor');
      await teacher.getByTestId('public-teaching-request').click();
      await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).waitFor(); await shot(teacher, 'visitor');
      await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).click();
      await teacher.getByRole('textbox', {name: 'Lời nhắn cho chủ bộ (tùy chọn)', exact: true}).fill('Xin phép dùng bộ cho lớp giao tiếp của tôi.');
      await shot(teacher, 'request-dialog'); await teacher.getByRole('button', {name: 'Gửi yêu cầu', exact: true}).click();
      await teacher.getByText('Đang chờ chủ bộ đồng ý', {exact: true}).waitFor(); await shot(teacher, 'request-pending');
      await update(owner); await owner.getByTestId('collection-teaching-requests').getByText('Trần Thu Hà', {exact: true}).waitFor();
      await shot(owner, 'owner-requests');
      await owner.getByRole('button', {name: 'Đồng ý', exact: true}).click(); await shot(owner, 'approve-dialog');
      await owner.getByRole('dialog').getByRole('button', {name: 'Xác nhận', exact: true}).click();
      await owner.getByText('Đã được phép dùng để dạy', {exact: true}).waitFor();
      await update(teacher); await teacher.getByText('Đã được phép dùng để dạy', {exact: true}).waitFor(); await shot(teacher, 'request-approved');
      await teacher.goto(`${origin}/app/giao-vien`);
      await teacher.getByTestId('teacher-granted-collections').getByRole('heading', {name: 'Giao tiếp mỗi ngày'}).waitFor(); await shot(teacher, 'teacher-granted');
      assert.equal(await teacher.getByTestId('teacher-granted-collections').getByRole('link', {name: 'Dạy bộ này', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${id}`);
      await teacher.getByTestId('teacher-granted-collections').getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).click();
      await teacher.getByRole('checkbox', {name: 'Xin chào', exact: true}).waitFor(); await teacher.getByText('Chỉ xem · Bộ của Nguyễn Minh An', {exact: true}).waitFor(); await shot(teacher, 'teacher-prepare');
      await teacher.getByRole('checkbox', {name: 'Xin chào', exact: true}).uncheck();
      const refreshed = teacher.waitForResponse(response => response.url().includes(`/collection-teaching/${id}/lesson`));
      await update(teacher); await refreshed; await teacher.waitForTimeout(150);
      assert.equal(await teacher.getByRole('checkbox', {name: 'Xin chào', exact: true}).isChecked(), false, 'realtime refresh preserves lesson selection');
      await teacher.getByRole('checkbox', {name: 'Xin chào', exact: true}).check();
      await teacher.getByRole('checkbox', {name: 'Chia sẻ cho học viên', exact: true}).check(); await teacher.getByRole('button', {name: 'Bắt đầu trình chiếu', exact: true}).click();
      await teacher.getByTestId('present-term').filter({hasText: 'Xin chào'}).waitFor(); await teacher.getByTestId('presentation-attribution').filter({hasText: 'Nguyễn Minh An'}).waitFor();
      await teacher.waitForFunction(() => document.querySelector('video')?.readyState >= 2); await shot(teacher, 'teacher-presents');
      await owner.getByRole('button', {name: 'Thu hồi', exact: true}).click(); await owner.getByRole('dialog').getByRole('button', {name: 'Xác nhận', exact: true}).click();
      await owner.getByText('Quyền dùng để dạy đã bị thu hồi', {exact: true}).waitFor(); await shot(owner, 'owner-revoked');
      await update(teacher); await teacher.locator('.present-state[role=alert]').waitFor(); assert.equal(await teacher.getByTestId('present-term').count(), 0); await shot(teacher, 'teacher-stopped');
      await teacher.goto(`${origin}/app/giao-vien`); await teacher.getByText('Chưa có bộ được cấp phép.', {exact: false}).waitFor();
      await teacher.goto(`${origin}/app/tu-dien/bo-suu-tap/chia-se/${code}`);
      await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).click();
      await teacher.getByRole('button', {name: 'Gửi yêu cầu', exact: true}).click();
      await teacher.getByRole('dialog').getByText('Vui lòng chờ 24 giờ sau khi yêu cầu bị từ chối hoặc quyền dùng bộ để dạy bị thu hồi để gửi lại yêu cầu.', {exact: true}).waitFor();
      await shot(teacher, 'request-cooldown'); await teacher.keyboard.press('Escape');
      for (const prefix of ['', '/en']) {
        await owner.goto(`${origin}${prefix}/app/tu-dien/bo-suu-tap/${id}?present=1`);
        await owner.waitForURL(`${origin}${prefix}/app/giao-vien/chuan-bi?collection=${id}`);
      }
      assert.equal(await teacher.getByTestId('teacher-granted-collections').getByRole('heading', {name: 'Giao tiếp mỗi ngày'}).count(), 0);
      assert.deepEqual(writes, ['request', 'approve', 'present', 'revoke']); assert.equal(notices.owner.length, 1); assert.equal(notices.teacher.length, 2); assert.deepEqual(errors, []);
      console.log(`PASS COLSPLIT VI/${width}/${theme}: owner/visitor, visible management, confirmation, request -> approve -> read-only attributed presentation -> revoke/stopped, realtime, notifications`);
    } finally {for (const context of contexts) await context.close();}
  }
}
module.exports = {collectionTeaching};
if (require.main === module) {
  const os = require('node:os');
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  const installed = fs.readdirSync(cache).map(entry => path.join(cache, entry, 'node_modules/playwright')).find(file => fs.existsSync(file));
  const {chromium} = require(process.env.W3_PLAYWRIGHT || installed || 'playwright');
  const {fixtures} = require('./web-performance.cjs');
  const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
  (async () => {
    const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
    try {await collectionTeaching(browser, origin, fixtures);} finally {await browser.close();}
  })().catch(error => {console.error(error); process.exitCode = 1;});
}
