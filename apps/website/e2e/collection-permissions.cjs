// R4A browser acceptance uses isolated transport fixtures; authorization is covered by backend integration tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  return fs.readdirSync(cache).map(entry => path.join(cache, entry, 'node_modules', name)).find(file => fs.existsSync(file)) || name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.TEACHROLE_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
fs.mkdirSync(images, {recursive: true});
const id = 'a'.repeat(24), copyId = 'b'.repeat(24), code = 'a'.repeat(32);
const media = 'a'.repeat(64), ownerName = 'Cô Lan';
const words = ['Xin chào', 'Cảm ơn', 'Xin lỗi'].map((word, index) => ({_id: String(index + 1).repeat(24), word, definition: 'Ký hiệu dùng trong giao tiếp hằng ngày.', videoUrl: `/sign-media/${media}.mp4`, thumbnailUrl: `/sign-media/${media}-3.jpg`, isPersonal: false}));

async function run() {
  const browser = await chromium.launch({headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  let screenshots = 0;
  try {
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      let permissions = {allowSaveForLearning: false, allowTeaching: false}, discovery = false, saved = false;
      let withdrawOnPatch = false;
      let reloadMode = 'ready', releaseReload, reloadArrived;
      let deferPatch = false, releasePatch, patchArrived;
      let deferRead = false, releaseRead, readArrived;
      const grants = {}, writes = [], permissionWrites = [], errors = [], contexts = [];
      const collection = (copy = false) => ({_id: copy ? copyId : id, name: 'Giao tiếp mỗi ngày', description: 'Những ký hiệu gần gũi để bắt đầu một cuộc trò chuyện.', ownerName, wordCount: 3, libraryWordCount: 3, personalWordCount: 0, shared: !copy, shareCode: copy ? '' : code, discoverable: discovery, moderationState: 'CLEAR', ...permissions, origin: copy ? {collectionId: id, ownerName} : null});
      const data = (search = '', copy = false) => {const items = words.filter(word => word.word.toLowerCase().includes(search.toLowerCase())); return {collection: collection(copy), items, pagination: {page: 1, pages: 1, total: items.length}};};
      async function setup(role) {
        const context = await browser.newContext({viewport: {width, height: width === 390 ? 844 : 900}, colorScheme: theme, reducedMotion: 'reduce'});
        contexts.push(context); await fixtures(context);
        await context.addInitScript(theme => {
          localStorage.setItem('signvoice.theme', theme);
          const original = window.fetch;
          window.fetch = (url, init) => {
            if (String(url) !== '/api/v1/realtime') return original(url, init);
            const body = new ReadableStream({start(controller) {
              const emit = () => controller.enqueue(new TextEncoder().encode('event: collection-teaching\ndata: {}\n\n'));
              window.addEventListener('r4a:update', emit); controller.enqueue(new TextEncoder().encode(': connected\n\n'));
              init?.signal?.addEventListener('abort', () => {window.removeEventListener('r4a:update', emit); controller.close();}, {once: true});
            }});
            return Promise.resolve(new Response(body, {headers: {'Content-Type': 'text/event-stream'}}));
          };
        }, theme);
        await context.route('**/api/v1/**', async route => {
          const req = route.request(), url = new URL(req.url()), p = url.pathname;
          const ok = data => route.fulfill({json: {success: true, data}});
          if (p === '/api/v1/auth/me') return ok({id: (role === 'owner' ? '4' : role === 'teacher' ? '5' : '6').repeat(24), displayName: role === 'owner' ? ownerName : 'Minh An', isGuest: false, role: 'USER', permissions: role === 'teacher' ? ['teacher:use'] : []});
          if (p === '/api/v1/users/notifications') return ok({items: [], unread: 0});
          if (p === `/api/v1/shared-collections/${code}`) return ok(data(url.searchParams.get('search') || ''));
          if (p === `/api/v1/sign-collections/${id}`) {
            if (deferRead) {
              deferRead = false;
              const snapshot = data();
              await new Promise(resolve => {releaseRead = resolve; readArrived();});
              return ok(snapshot);
            }
            if (reloadMode === 'stall') await new Promise(resolve => {releaseReload = resolve; reloadArrived();});
            if (reloadMode === 'fail') return route.fulfill({status: 503, json: {success: false, message: 'QA reload failed'}});
            return ok(data());
          }
          if (p === `/api/v1/sign-collections/${copyId}`) return ok(data('', true));
          if (p === '/api/v1/sign-collections/import') {assert.equal(req.postDataJSON().code, code); saved = true; writes.push('save'); return ok({...collection(true), alreadySaved: false});}
          if (p === `/api/v1/collection-teaching/${id}/permissions`) {
            assert.equal(role, 'owner'); assert.equal(req.method(), 'PATCH');
            const changes = req.postDataJSON();
            permissionWrites.push(changes);
            assert.ok(Object.keys(changes).length > 0);
            for (const [field, value] of Object.entries(changes)) {assert.ok(['allowSaveForLearning', 'allowTeaching'].includes(field)); assert.equal(typeof value, 'boolean');}
            if (withdrawOnPatch) {assert.equal(changes.allowTeaching, undefined); permissions.allowTeaching = false; withdrawOnPatch = false;}
            permissions = {...permissions, ...changes}; writes.push('permissions');
            const snapshot = collection();
            if (deferPatch) {deferPatch = false; await new Promise(resolve => {releasePatch = resolve; patchArrived();});}
            return ok(snapshot);
          }
          if (p === `/api/v1/sign-collections/${id}/discovery`) {discovery = req.postDataJSON().enabled; writes.push('publish'); return ok(collection());}
          if (p === `/api/v1/collection-teaching/shared/${code}`) {
            const kind = url.searchParams.get('kind') || 'TEACH', grant = grants[`${role}:${kind}`];
            return ok({collectionId: id, own: role === 'owner', ownerName, allowed: (kind === 'LEARN' ? permissions.allowSaveForLearning : permissions.allowTeaching) || grant?.status === 'APPROVED', grant: grant || null});
          }
          if (p === `/api/v1/collection-teaching/shared/${code}/request`) {
            const body = req.postDataJSON(); assert.ok(['LEARN', 'TEACH'].includes(body.kind));
            const grant = {id: (body.kind === 'LEARN' ? '7' : '8').repeat(24), collectionId: id, kind: body.kind, status: 'PENDING', version: 1, message: body.message, teacherName: role === 'teacher' ? 'Thầy Minh' : 'Minh An'};
            grants[`${role}:${body.kind}`] = grant; writes.push(body.kind); return ok(grant);
          }
          if (p === `/api/v1/collection-teaching/${id}/requests`) return ok({items: Object.values(grants).filter(row => !url.searchParams.get('kind') || row.kind === url.searchParams.get('kind')), pages: 1});
          if (/\/collection-teaching\/requests\/[a-f\d]{24}\/approve$/.test(p)) {
            const grant = Object.values(grants).find(row => p.includes(row.id)); assert.ok(grant); assert.equal(req.postDataJSON().version, grant.version);
            grant.status = 'APPROVED'; grant.version++; writes.push(`approve:${grant.kind}`); return ok(grant);
          }
          if (p === '/api/v1/collection-teaching/owned') {
            const items = permissions.allowTeaching || grants[`${role}:TEACH`]?.status === 'APPROVED' ? [collection(true)] : [];
            return ok({items, pagination: {page: 1, pages: 1, total: items.length}});
          }
          if (p === `/api/v1/collection-teaching/${id}/lesson`) return ok({...data(), readOnly: true, attribution: ownerName, shareCode: code});
          return route.fallback();
        });
        const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); return page;
      }
      const owner = await setup('owner'), learner = await setup('learner'), teacher = await setup('teacher');
      const update = page => page.evaluate(() => window.dispatchEvent(new Event('r4a:update')));
      async function shot(page, label) {
        await page.evaluate(theme => {document.documentElement.dataset.theme = theme;}, theme);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no horizontal overflow`);
        await page.addScriptTag({content: axe});
        const findings = await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa']}})).violations.map(row => `${row.id}: ${row.nodes.map(node => node.target.join(' ')).join(', ')}`));
        assert.deepEqual(findings, [], `${label}: accessibility`);
        await page.screenshot({path: path.join(images, `R4A-VI-${width}-${theme}-${label}.png`), fullPage: await page.getByRole('dialog').count() === 0}); screenshots++;
      }
      try {
        // Two older GETs overlap PATCH completion; the post-save reload stalls, then fails.
        for (const edited of ['allowSaveForLearning', 'allowTeaching']) for (const from of [false, true]) {
          const untouched = edited === 'allowTeaching' ? 'allowSaveForLearning' : 'allowTeaching';
          permissions = {allowSaveForLearning: from, allowTeaching: from};
          await owner.goto(`${origin}/app/tu-dien/bo-suu-tap/${id}`);
          const panel = owner.locator('.collection-permission-settings');
          const input = field => panel.locator(`input[id$="${field}"]`);
          await panel.waitFor(); await input(edited).setChecked(!from);
          const patchStarted = new Promise(resolve => {patchArrived = resolve;});
          const patched = owner.waitForResponse(response => response.request().method() === 'PATCH');
          deferPatch = true; await panel.getByRole('button', {name: 'Lưu quyền', exact: true}).click();
          await patchStarted;
          permissions = {[edited]: from, [untouched]: !from};
          await update(owner);
          await owner.waitForFunction(({untouched, from}) => document.querySelector(`.collection-permission-settings input[id$="${untouched}"]`)?.checked === !from, {untouched, from});
          const readStarted = new Promise(resolve => {readArrived = resolve;});
          deferRead = true; await update(owner); await readStarted;
          reloadMode = 'stall';
          const reloadStarted = new Promise(resolve => {reloadArrived = resolve;});
          releasePatch(); releaseRead(); await patched; await reloadStarted;
          await owner.waitForFunction(() => document.querySelector('.collection-permission-settings button')?.disabled === false);
          assert.equal(await input(edited).isChecked(), !from, 'edited value survives PATCH batched with older GET');
          assert.equal(await input(untouched).isChecked(), !from, 'old PATCH never overwrites untouched GET value');
          assert.equal(await input(edited).isDisabled(), false); assert.equal(await input(untouched).isDisabled(), false);
          const save = panel.getByRole('button', {name: 'Lưu quyền', exact: true});
          assert.equal(await save.isDisabled(), false);
          const count = permissionWrites.length;
          await save.click();
          assert.equal(permissionWrites.length, count, 'empty Save during stalled reload sends nothing');
          const failed = owner.waitForResponse(response => response.status() === 503);
          reloadMode = 'fail'; releaseReload(); await failed;
          await owner.locator('.collection-detail p[role="alert"]').waitFor();
          assert.equal(await input(edited).isChecked(), !from, 'failed newer GET retains the saved value');
          await save.click();
          assert.equal(permissionWrites.length, count, 'empty Save after failed reload sends nothing');
          assert.deepEqual(permissionWrites.at(-1), {[edited]: !from}, 'PATCH remains sparse');
          reloadMode = 'ready'; await update(owner);
          await owner.waitForFunction(({edited, from}) => document.querySelector(`.collection-permission-settings input[id$="${edited}"]`)?.checked === from, {edited, from});
          assert.equal(await input(edited).isChecked(), from); assert.equal(await input(untouched).isChecked(), !from);
          assert.equal(await panel.getByRole('status').count(), 0); assert.equal(await panel.getByRole('alert').count(), 0);
          await save.click(); assert.equal(permissionWrites.length, count, 'empty Save after realtime reload sends nothing');
        }
        for (const field of ['allowSaveForLearning', 'allowTeaching']) for (const from of [false, true]) {
          permissions = {allowSaveForLearning: from, allowTeaching: from};
          await owner.goto(`${origin}/app/tu-dien/bo-suu-tap/${id}`);
          const panel = owner.locator('.collection-permission-settings');
          const input = panel.locator(`input[id$="${field}"]`);
          await panel.waitFor();
          await input.setChecked(!from);
          reloadMode = 'stall'; releaseReload = undefined;
          const reloadStarted = new Promise(resolve => {reloadArrived = resolve;});
          const patch = owner.waitForResponse(response => response.request().method() === 'PATCH');
          await panel.getByRole('button').click(); await patch;
          await owner.waitForFunction(() => !document.querySelector('.collection-permission-settings button')?.disabled);
          assert.equal(await input.isChecked(), !from, 'acknowledged value survives a stalled GET');
          const count = permissionWrites.length;
          await panel.getByRole('button').click();
          assert.equal(permissionWrites.length, count, 'repeat Save sends no PATCH during stalled GET');
          await reloadStarted;
          assert.equal(typeof releaseReload, 'function', 'reload reached the fixture');
          const failed = owner.waitForResponse(response => response.status() === 503);
          reloadMode = 'fail'; releaseReload(); await failed;
          await owner.locator('.collection-detail p[role="alert"]').waitFor();
          assert.equal(await input.isChecked(), !from, 'acknowledged value survives a failed GET');
          await panel.getByRole('button').click();
          assert.equal(permissionWrites.length, count, 'repeat Save sends no PATCH after failed GET');
          reloadMode = 'ready'; permissions[field] = from;
          await update(owner);
          await owner.waitForFunction(({field, from}) => document.querySelector(`.collection-permission-settings input[id$="${field}"]`)?.checked === from, {field, from});
        }
        // A delayed event must not let an unrelated edit restore a revoked flag.
        for (const [edited, revoked] of [['allowSaveForLearning', 'allowTeaching'], ['allowTeaching', 'allowSaveForLearning']]) {
          for (const eventBeforeSave of [false, true]) {
            permissions = {[edited]: false, [revoked]: true};
            await owner.goto(`${origin}/app/tu-dien/bo-suu-tap/${id}`);
            const panel = owner.locator('.collection-permission-settings');
            await panel.locator(`input[id$="${revoked}"]:checked`).waitFor({state: 'attached'});
            await panel.locator(`input[id$="${edited}"]`).check();
            permissions[revoked] = false;
            if (eventBeforeSave) {
              await update(owner);
              await owner.waitForFunction(field => document.querySelector(`.collection-permission-settings input[id$="${field}"]`)?.checked === false, revoked);
              assert.equal(await panel.locator(`input[id$="${edited}"]`).isChecked(), true, 'fresh props preserve the active edit');
            }
            const response = owner.waitForResponse(response => response.request().method() === 'PATCH');
            await panel.getByRole('button').click();
            await response;
            await owner.waitForFunction(() => !document.querySelector('.collection-permission-settings button')?.disabled);
            assert.deepEqual(permissionWrites.at(-1), {[edited]: true});
            assert.deepEqual(permissions, {[edited]: true, [revoked]: false});
            await update(owner);
            await owner.waitForFunction(field => document.querySelector(`.collection-permission-settings input[id$="${field}"]`)?.checked === false, revoked);
            const count = permissionWrites.length;
            // Saving twice or toggling back to the baseline must issue no PATCH.
            await panel.getByRole('button').click();
            await panel.locator(`input[id$="${edited}"]`).uncheck();
            await panel.locator(`input[id$="${edited}"]`).check();
            await panel.getByRole('button').click();
            assert.equal(permissionWrites.length, count, 'unchanged settings skip the request');
          }
        }
        permissions = {allowSaveForLearning: false, allowTeaching: false};
        await learner.goto(`${origin}/app/tu-dien/bo-suu-tap/chia-se/${code}`);
        await learner.getByRole('button', {name: 'Xin lưu về để học', exact: true}).waitFor();
        await learner.locator('.collection-report-menu>summary').focus(); await learner.keyboard.press('Enter');
        await learner.getByRole('button', {name: 'Báo cáo bộ sưu tập', exact: true}).waitFor();
        await learner.locator('.collection-report-menu>summary').press('Enter');
        await shot(learner, 'visitor-learn');
        await learner.getByRole('button', {name: 'Xin lưu về để học', exact: true}).click();
        await learner.getByRole('textbox', {name: 'Lời nhắn cho chủ bộ (tùy chọn)'}).fill('Em muốn lưu bộ để ôn tập.');
        await learner.getByRole('button', {name: 'Gửi yêu cầu', exact: true}).click();
        await learner.getByText('Đang chờ chủ bộ cho phép lưu', {exact: true}).waitFor();
        assert.equal(await learner.getByTestId('shared-import-button').isDisabled(), true);
        await owner.goto(`${origin}/app/tu-dien/bo-suu-tap/${id}`);
        await owner.getByTestId('collection-teaching-requests').getByText('Minh An', {exact: true}).waitFor();
        await owner.getByRole('combobox').selectOption('LEARN');
        await shot(owner, 'owner-learn-request');
        await owner.getByRole('button', {name: 'Đồng ý', exact: true}).click();
        await owner.getByRole('dialog').getByText('Lưu để học', {exact: false}).waitFor();
        await owner.getByRole('dialog').getByRole('button', {name: 'Xác nhận', exact: true}).click();
        await update(learner); await learner.getByRole('button', {name: 'Lưu về để học', exact: true}).waitFor();
        await learner.getByRole('button', {name: 'Lưu về để học', exact: true}).click();
        await learner.getByText('Bản lưu từ Cô Lan', {exact: true}).waitFor(); assert.ok(saved);
        assert.equal(await learner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).count(), 0);
        await shot(learner, 'saved-origin');
        await teacher.goto(`${origin}/app/tu-dien/bo-suu-tap/chia-se/${code}`);
        await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).waitFor();
        await shot(teacher, 'visitor-teach');
        await teacher.getByRole('button', {name: 'Xin phép dùng để dạy', exact: true}).click();
        await teacher.getByRole('button', {name: 'Gửi yêu cầu', exact: true}).click();
        await teacher.getByText('Đang chờ chủ bộ đồng ý', {exact: true}).waitFor();
        await owner.getByRole('combobox').selectOption('TEACH');
        await owner.getByRole('button', {name: 'Đồng ý', exact: true}).waitFor();
        await shot(owner, 'owner-teach-request');
        await owner.getByRole('button', {name: 'Đồng ý', exact: true}).click();
        await owner.getByRole('dialog').getByRole('button', {name: 'Xác nhận', exact: true}).click();
        await update(teacher); await teacher.getByRole('link', {name: 'Dùng để dạy', exact: true}).waitFor();
        await teacher.getByRole('link', {name: 'Dùng để dạy', exact: true}).click();
        await teacher.getByText('Chỉ xem · Bộ của Cô Lan', {exact: true}).waitFor();
        // Exercise automatic access separately from the explicit grant, which survives flag withdrawal.
        Object.assign(grants['teacher:TEACH'], {status: 'REVOKED', version: grants['teacher:TEACH'].version + 1});
        await teacher.goto(`${origin}/app/giao-vien`);
        const ownedCards = teacher.locator('section[aria-labelledby="teacher-collections-title"] .teacher-collection-card');
        await teacher.locator('section[aria-labelledby="teacher-collections-title"] .teacher-empty').waitFor();
        const settings = owner.locator('.collection-permission-settings');
        await settings.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).check();
        await settings.getByRole('button', {name: 'Lưu quyền', exact: true}).click();
        await owner.waitForFunction(() => !document.querySelector('.collection-permission-settings button')?.disabled);
        assert.equal(permissions.allowTeaching, true);
        await update(teacher); await ownedCards.first().waitFor();
        await settings.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).uncheck();
        await settings.getByRole('button', {name: 'Lưu quyền', exact: true}).click();
        await owner.waitForFunction(() => !document.querySelector('.collection-permission-settings button')?.disabled);
        assert.equal(permissions.allowTeaching, false);
        await update(teacher); await ownedCards.first().waitFor({state: 'detached'});
        // Every direction and each permission: save, reopen share, publish without editing its switches.
        for (const expected of [
          {allowSaveForLearning: true, allowTeaching: false},
          {allowSaveForLearning: false, allowTeaching: true},
          {allowSaveForLearning: true, allowTeaching: true},
          {allowSaveForLearning: false, allowTeaching: false},
        ]) {
          await settings.getByRole('switch', {name: 'Cho phép lưu về để học', exact: true}).setChecked(expected.allowSaveForLearning);
          await settings.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).setChecked(expected.allowTeaching);
          await settings.getByRole('button', {name: 'Lưu quyền', exact: true}).click();
          await owner.waitForFunction(() => !document.querySelector('.collection-permission-settings button')?.disabled);
          await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).click();
          const share = owner.getByRole('dialog');
          const publish = share.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true});
          if (discovery) {
            await publish.click();
            await owner.waitForFunction(() => {const input = document.querySelector('#collection-discoverable'); return input && !input.checked && !input.disabled;});
          }
          await publish.click();
          assert.equal(await share.getByRole('switch', {name: 'Cho phép lưu về để học', exact: true}).isChecked(), expected.allowSaveForLearning);
          assert.equal(await share.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).isChecked(), expected.allowTeaching);
          await share.getByRole('button', {name: 'Đăng công khai', exact: true}).click();
          await share.getByRole('button', {name: 'Đóng', exact: true}).waitFor();
          await owner.waitForFunction(() => !document.querySelector('#collection-discoverable')?.disabled);
          assert.deepEqual(permissions, expected);
          await share.getByRole('button', {name: 'Đóng', exact: true}).click();
        }
        // Revocation while sharing is open, including after entering confirmation, requires a fresh confirmation.
        for (const revokeAfterConfirmation of [false, true]) {
          permissions = {allowSaveForLearning: false, allowTeaching: true}; discovery = false;
          await update(owner);
          await owner.waitForFunction(() => document.querySelector('.collection-permission-settings input[id$="allowTeaching"]')?.checked === true);
          await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).click();
          const modal = owner.getByRole('dialog');
          await owner.waitForFunction(() => document.querySelector('#collection-discoverable')?.disabled === false);
          assert.equal(await modal.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).isChecked(), true);
          if (revokeAfterConfirmation) await modal.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true}).click();
          permissions = {allowSaveForLearning: false, allowTeaching: false}; await update(owner);
          await owner.waitForFunction(() => document.querySelector('.collection-permission-settings input[id$="allowTeaching"]')?.checked === false);
          if (!revokeAfterConfirmation) await modal.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true}).click();
          const before = writes.length;
          await modal.getByRole('button', {name: 'Đăng công khai', exact: true}).click();
          await modal.getByRole('alert').getByText('Quyền đã thay đổi ở phiên khác.', {exact: false}).waitFor();
          assert.equal(permissions.allowTeaching, false); assert.equal(discovery, false); assert.equal(writes.length, before);
          assert.equal(await modal.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).isChecked(), false);
          await modal.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true}).click();
          await modal.getByRole('button', {name: 'Đăng công khai', exact: true}).click();
          await modal.getByRole('button', {name: 'Đóng', exact: true}).waitFor();
          assert.deepEqual(writes.slice(before), ['publish']); assert.equal(permissions.allowTeaching, false);
          await modal.getByRole('button', {name: 'Đóng', exact: true}).click();
        }
        // A revocation between the fresh read and PATCH must survive an unrelated LEARN edit.
        permissions = {allowSaveForLearning: false, allowTeaching: true}; discovery = false; await update(owner);
        await owner.waitForFunction(() => document.querySelector('.collection-permission-settings input[id$="allowTeaching"]')?.checked === true);
        await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).click();
        const racing = owner.getByRole('dialog');
        await owner.waitForFunction(() => document.querySelector('#collection-discoverable')?.disabled === false);
        await racing.getByRole('switch', {name: 'Cho phép lưu về để học', exact: true}).check();
        withdrawOnPatch = true;
        await racing.getByRole('button', {name: 'Lưu quyền', exact: true}).click();
        await owner.waitForFunction(() => !document.querySelector('#collection-discoverable')?.disabled);
        assert.equal(withdrawOnPatch, false); assert.deepEqual(permissions, {allowSaveForLearning: true, allowTeaching: false});
        await racing.getByRole('button', {name: 'Đóng', exact: true}).click();
        await owner.mouse.move(0, 0);
        await owner.waitForFunction(() => !Array.from(document.querySelectorAll('[data-sonner-toast]')).some(toast => toast.getAttribute('data-visible') === 'true'));
        permissions.allowSaveForLearning = false; discovery = true;
        // An event from a different owner session refreshes the still-mounted detail page.
        permissions.allowTeaching = true; await update(owner);
        await owner.waitForFunction(() => document.querySelector('.collection-permission-settings input[id$="allowTeaching"]')?.checked === true);
        permissions.allowTeaching = false; await update(owner);
        await owner.waitForFunction(() => document.querySelector('.collection-permission-settings input[id$="allowTeaching"]')?.checked === false);
        await owner.getByTestId('collection-sharing-management').getByRole('button', {name: 'Chia sẻ', exact: true}).click();
        const modal = owner.getByRole('dialog');
        await modal.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true}).click();
        await owner.waitForFunction(() => {const input = document.querySelector('#collection-discoverable'); return input && !input.checked && !input.disabled;});
        await modal.getByRole('switch', {name: 'Hiện trong khám phá công khai', exact: true}).click();
        await owner.getByRole('dialog', {name: 'Đăng bộ lên khám phá?'}).waitFor();
        assert.equal(await modal.getByRole('switch', {name: 'Cho phép lưu về để học', exact: true}).isChecked(), false);
        assert.equal(await modal.getByRole('switch', {name: 'Cho phép dùng để dạy', exact: true}).isChecked(), false);
        await modal.getByRole('switch', {name: 'Cho phép lưu về để học', exact: true}).check();
        await shot(owner, 'publish-permissions');
        await modal.getByRole('button', {name: 'Đăng công khai', exact: true}).click();
        await modal.getByRole('button', {name: 'Đóng', exact: true}).waitFor();
        assert.deepEqual(permissions, {allowSaveForLearning: true, allowTeaching: false}); assert.ok(discovery);
        assert.deepEqual(writes.slice(-2), ['permissions', 'publish']);
        await modal.getByRole('button', {name: 'Đóng', exact: true}).click();
        await learner.goto(`${origin}/app/tu-dien/bo-suu-tap/chia-se/${code}`);
        await learner.getByRole('button', {name: 'Xem video ký hiệu Xin chào', exact: true}).focus();
        await learner.keyboard.press('Enter');
        await learner.getByRole('dialog').waitFor(); await learner.locator('video').waitFor(); assert.equal(await learner.locator('video').count(), 1);
        await shot(learner, 'video-dialog'); await learner.keyboard.press('Escape');
        await learner.getByRole('searchbox', {name: 'Tìm ký hiệu trong bộ', exact: true}).fill('Cảm ơn');
        await learner.getByTestId('shared-collection-items').getByRole('button', {name: 'Xem video ký hiệu Cảm ơn'}).waitFor();
        await learner.waitForFunction(() => document.querySelectorAll('[data-testid=shared-collection-items] article').length === 1);
        await learner.goto(`${origin}/bo-suu-tap/chia-se/${code}`);
        await learner.getByTestId('shared-public-words').getByRole('button', {name: 'Xem video ký hiệu Xin chào'}).waitFor();
        assert.equal((await learner.locator('body').innerText()).includes('teacher.'), false, 'public page loads translated permission labels');
        await shot(learner, 'public-grid');
        await learner.getByTestId('shared-public-words').getByRole('button', {name: 'Xem video ký hiệu Xin chào'}).click();
        await learner.getByRole('dialog').waitFor(); await learner.keyboard.press('Escape');
        assert.equal(await learner.getByRole('dialog').count(), 0);
        permissions.allowSaveForLearning = false;
        Object.assign(grants['learner:LEARN'], {status: 'REJECTED', retryAt: new Date(Date.now() + 3600000).toISOString()});
        await learner.goto(`${origin}/app/tu-dien/bo-suu-tap/chia-se/${code}`);
        await learner.getByText('Yêu cầu lưu để học đã bị từ chối', {exact: true}).waitFor();
        assert.equal(await learner.getByTestId('shared-import-button').isDisabled(), true);
        await learner.getByText('Có thể gửi lại từ', {exact: false}).waitFor(); await shot(learner, 'learn-cooldown');
        assert.deepEqual(errors, []);
        console.log(`PASS R4A VI/${width}/${theme}: independent requests, owner filters/approval, saved origin, no resharing, publish permissions, search, keyboard video dialogs, axe`);
      } catch (error) {
        console.error({url: learner.url(), pageErrors: errors, body: (await learner.locator('body').innerText()).slice(0, 5000)});
        await learner.screenshot({path: path.join(images, `R4A-error-${width}-${theme}.png`), fullPage: true});
        throw error;
      } finally {for (const context of contexts) await context.close();}
    }
    console.log(JSON.stringify({result: 'PASS', screenshots, fixtureOnly: true}));
  } finally {await browser.close();}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
