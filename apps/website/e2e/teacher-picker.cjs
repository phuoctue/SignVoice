// Production UI regression check for teacher pickers, granted overview cards, and mobile student join.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');

function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));

const userId = '1'.repeat(24);
const ownedId = 'a'.repeat(24);
const grantedId = 'b'.repeat(24);
const grantedId2 = 'c'.repeat(24);
const media1 = `/sign-media/${'1'.repeat(64)}-1.jpg`;
const media2 = `/sign-media/${'2'.repeat(64)}-2.jpg`;
const video1 = `/sign-media/${'3'.repeat(64)}.mp4`;

const ownedCollection = {
  _id: ownedId, name: 'Giao tiếp cơ bản', description: 'Các ký hiệu chào hỏi hằng ngày.',
  wordCount: 4, libraryWordCount: 4, personalWordCount: 0, shared: true, shareCode: 'd'.repeat(32),
  discoverable: false, moderationState: 'CLEAR', thumbnailUrl: media1,
};
const grantedMeta1 = {
  _id: grantedId, name: 'Chủ đề Gia đình', description: 'Bộ từ cộng đồng về gia đình.',
  wordCount: 6, libraryWordCount: 6, personalWordCount: 0, shared: true, shareCode: 'e'.repeat(32),
  discoverable: true, moderationState: 'CLEAR', thumbnailUrl: media2,
};
const grantedMeta2 = {
  _id: grantedId2, name: 'Ký hiệu Lớp học', description: 'Bộ ký hiệu thực hành trên lớp.',
  wordCount: 3, libraryWordCount: 3, personalWordCount: 0, shared: true, shareCode: 'f'.repeat(32),
  discoverable: true, moderationState: 'CLEAR', thumbnailUrl: media1,
};
const makeWords = (prefix, poster) => [
  {_id: `${prefix}1`.padEnd(24, '0'), word: 'Xin chào', definition: 'Lời chào lịch sự.', thumbnailUrl: poster, imageUrls: [poster], videoUrl: video1, isPersonal: false},
  {_id: `${prefix}2`.padEnd(24, '0'), word: 'Cảm ơn', definition: 'Lời cảm ơn.', thumbnailUrl: media2, imageUrls: [media2], videoUrl: video1, isPersonal: false},
];

async function audit(page, label) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}}))
      .violations.map(row => ({id: row.id, targets: row.nodes.map(node => node.target)})));
  assert.deepEqual(violations, [], `${label}: axe violations`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: horizontal overflow`);
}

async function run() {
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    for (const width of [1440, 360]) {
      const context = await browser.newContext({viewport: {width, height: width === 360 ? 780 : 900}, colorScheme: 'dark', reducedMotion: 'reduce'});
      await fixtures(context);
      await context.addInitScript(({uid, gid}) => {
        localStorage.setItem('signvoice.theme', 'dark');
        localStorage.setItem(`signvoice:teacher:last-session:${uid}:${gid}`, JSON.stringify({id: gid, at: Date.parse('2026-12-15T09:30:00Z')}));
      }, {uid: userId, gid: grantedId});
      await context.route('**/api/v1/**', route => {
        const p = new URL(route.request().url()).pathname;
        const ok = data => route.fulfill({json: {success: true, data}});
        if (p.endsWith('/auth/me')) return ok({id: userId, displayName: 'Cô Mai', isGuest: false, role: 'USER', permissions: ['teacher:use']});
        if (p === '/api/v1/teachers/onboarding') return ok({understood: true});
        if (p === '/api/v1/users/notifications') return ok({items: [], total: 0, unread: 0});
        if (p === '/api/v1/collection-teaching/owned') return ok({items: [ownedCollection], pagination: {page: 1, pages: 1, total: 1}});
        if (p === `/api/v1/sign-collections/${ownedId}`) return ok({collection: ownedCollection, items: makeWords('1', media1), pagination: {page: 1, pages: 1, total: 2}});
        if (p === '/api/v1/collection-teaching/granted') return ok({items: [{id: '9'.repeat(24), collectionId: grantedId, name: grantedMeta1.name, ownerName: 'Trần Thu Hà'}, {id: '8'.repeat(24), collectionId: grantedId2, name: grantedMeta2.name, ownerName: 'Lê Minh Tuấn'}], page: 1, pages: 1});
        if (p === `/api/v1/collection-teaching/${ownedId}/lesson`) return ok({collection: ownedCollection, items: makeWords('1', media1), pagination: {page: 1, pages: 1, total: 2}, readOnly: false, attribution: '', shareCode: ownedCollection.shareCode});
        if (p === `/api/v1/collection-teaching/${grantedId}/lesson`) return ok({collection: grantedMeta1, items: makeWords('2', media2), pagination: {page: 1, pages: 1, total: 2}, readOnly: true, attribution: 'Trần Thu Hà', shareCode: grantedMeta1.shareCode});
        if (p === `/api/v1/collection-teaching/${grantedId2}/lesson`) return ok({collection: grantedMeta2, items: makeWords('3', media1), pagination: {page: 1, pages: 1, total: 2}, readOnly: true, attribution: 'Lê Minh Tuấn', shareCode: grantedMeta2.shareCode});
        if (p === '/api/v1/me/classes') return ok({items: [], invitations: []});
        if (p === '/api/v1/classes') return ok({items: [], nextCursor: null});
        if (p === '/api/v1/realtime') return route.fulfill({status: 503, body: ''});
        return route.fallback();
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));

      // 1. Overview: granted cards have thumbnail strip, count, owner/permission info, last taught, and two distinct permitted actions.
      await page.goto(`${origin}/app/giao-vien`);
      const grantedSection = page.getByTestId('teacher-granted-collections');
      await grantedSection.locator('.teacher-granted-card .teacher-card-count').first().waitFor();
      const firstGranted = grantedSection.locator('.teacher-granted-card').first();
      assert.ok(await firstGranted.locator('.teacher-thumbnail-strip img').count() >= 2, `${width}: granted thumbnails from lesson items`);
      assert.match(await firstGranted.innerText(), /6 ký hiệu/);
      assert.match(await firstGranted.innerText(), /Chỉ xem · Bộ của Trần Thu Hà/);
      assert.match(await firstGranted.innerText(), /Dạy gần nhất/);
      assert.equal(await firstGranted.getByRole('link', {name: 'Dạy bộ này', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${grantedId}`);
      assert.equal(await firstGranted.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${grantedId}`);
      assert.equal(await firstGranted.locator(`a[href*="/bo-suu-tap/${grantedId}"]`).count(), 0, `${width}: no owner-only edit link`);
      await audit(page, `overview-${width}`);

      // 2. Prepare picker (missing ID & invalid ID): distinct heading, absence of overview, owned + granted destinations.
      for (const pathSuffix of ['/app/giao-vien/chuan-bi', '/app/giao-vien/chuan-bi?collection=not-an-id']) {
        await page.goto(`${origin}${pathSuffix}`);
        await page.getByTestId('teacher-prepare-picker').waitFor();
        assert.equal(await page.getByRole('heading', {level: 1, name: 'Chuẩn bị buổi dạy', exact: true}).count(), 1);
        assert.equal(await page.getByRole('heading', {name: 'Sẵn sàng cho buổi dạy tiếp theo'}).count(), 0);
        const ownedCard = page.locator('.teacher-collection-card:not(.teacher-granted-card)').first();
        assert.equal(await ownedCard.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${ownedId}`);
        assert.equal(await ownedCard.getByRole('link', {name: 'Trình chiếu', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${ownedId}`);
        const grantedCard = page.locator('.teacher-granted-card').first();
        assert.equal(await grantedCard.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${grantedId}`);
        assert.equal(await grantedCard.getByRole('link', {name: 'Trình chiếu', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${grantedId}`);
      }
      await audit(page, `prepare-picker-${width}`);

      // 3. Present picker (missing ID & invalid ID): distinct heading, absence of overview, owned + granted destinations.
      for (const pathSuffix of ['/app/giao-vien/trinh-chieu', '/app/giao-vien/trinh-chieu?collection=bad']) {
        await page.goto(`${origin}${pathSuffix}`);
        await page.getByTestId('teacher-present-picker').waitFor();
        assert.equal(await page.getByRole('heading', {level: 1, name: 'Trình chiếu ký hiệu', exact: true}).count(), 1);
        assert.equal(await page.getByRole('heading', {name: 'Sẵn sàng cho buổi dạy tiếp theo'}).count(), 0);
        const ownedCard = page.locator('.teacher-collection-card:not(.teacher-granted-card)').first();
        assert.equal(await ownedCard.getByRole('link', {name: 'Bắt đầu trình chiếu', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${ownedId}`);
        assert.equal(await ownedCard.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${ownedId}`);
        const grantedCard = page.locator('.teacher-granted-card').first();
        assert.equal(await grantedCard.getByRole('link', {name: 'Bắt đầu trình chiếu', exact: true}).getAttribute('href'), `/app/giao-vien/trinh-chieu?collection=${grantedId}`);
        assert.equal(await grantedCard.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${grantedId}`);
      }
      await audit(page, `present-picker-${width}`);

      // 4. Valid-ID routes render the lesson/presentation directly (not picker, not overview).
      await page.goto(`${origin}/app/giao-vien/chuan-bi?collection=${ownedId}`);
      await page.getByRole('checkbox', {name: 'Xin chào', exact: true}).waitFor();
      assert.equal(await page.getByTestId('teacher-prepare-picker').count(), 0);

      await page.goto(`${origin}/app/giao-vien/chuan-bi?collection=${grantedId}`);
      await page.getByRole('checkbox', {name: 'Xin chào', exact: true}).waitFor();
      await page.getByText('Chỉ xem · Bộ của Trần Thu Hà', {exact: true}).waitFor();
      assert.equal(await page.getByTestId('teacher-prepare-picker').count(), 0);

      await page.goto(`${origin}/app/giao-vien/trinh-chieu?collection=${grantedId}`);
      await page.getByTestId('present-term').filter({hasText: 'Xin chào'}).waitFor();
      await page.getByTestId('presentation-attribution').filter({hasText: 'Trần Thu Hà'}).waitFor();
      assert.equal(await page.getByTestId('teacher-present-picker').count(), 0);

      // 5. Student join card stays compact and overflow-free after dev merge.
      await page.goto(`${origin}/app/lop-cua-toi`);
      await page.locator('.class-join-card input#student-class-code').waitFor();
      await page.locator('.class-refresh-btn').waitFor();
      await audit(page, `student-classes-${width}`);

      assert.deepEqual(errors, [], `${width}: page errors`);
      await context.close();
      console.log(`PASS teacher-picker (${width}px): overview granted cards, prepare/present pickers, valid-ID routes, student join, axe`);
    }
  } finally {
    await browser.close();
  }
}

run().catch(error => {console.error(error); process.exitCode = 1;});
