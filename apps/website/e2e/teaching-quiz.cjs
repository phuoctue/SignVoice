// Local fixture acceptance: no real accounts, DB, camera or student responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {fixtures} = require('./web-performance.cjs');
const {publicQuestion} = require('./presentation-question.cjs');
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
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3294';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.TQUIZ_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const id = '1'.repeat(24), classId = '8'.repeat(24), code = 'a'.repeat(32), session = 'c'.repeat(32);
const words = ['Mẹ', 'Cha', 'Anh', 'Chị', 'Em'].map((word, i) => ({_id: String(i + 2).repeat(24), word, definition: word,
  videoUrl: '/sign-media/65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470.mp4', captionRegion: 'top', isPersonal: false}));
const contents = {collection: {_id: id, name: 'Buổi dạy mẫu', wordCount: 5, libraryWordCount: 5, personalWordCount: 0, shareCode: code},
  items: words, pagination: {total: 5, pages: 1, page: 1}};
const classroom = {id: classId, name: 'Lớp người lớn', status: 'ACTIVE', description: '', joinMode: 'APPROVE', studentCount: 1, pendingCount: 0};
async function audit(page, label) {
  await page.waitForFunction(() => {const video = document.querySelector('.present-media video'); return !video || video.readyState >= 2 || video.error;}, undefined, {timeout: 15000});
  await page.evaluate(axe);
  assert.deepEqual(await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(item => ({id: item.id, nodes: item.nodes.map(node => node.target)}))), [], label);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no overflow`);
  await page.screenshot({path: path.join(images, `UI1213-TQUIZ-${label}.png`), fullPage: true});
  console.log(`PASS TQUIZ/${label}: axe and overflow`);
}
async function run() {
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  const errors = [], writes = [], teacherRequests = [], studentRequests = [];
  const firstTeacherId = (9999).toString(16).padStart(24, '0');
  let teacherId = firstTeacherId;
  let studentPath, state = {position: 1, hidden: true, quiz: true, version: 1};
  try {
    const teacher = await browser.newContext({viewport: {width: 1440, height: 1000}, colorScheme: 'dark', reducedMotion: 'reduce'});
    const student = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
    await fixtures(teacher); await fixtures(student);
    for (const context of [teacher, student]) await context.addInitScript(() => {
      window.tquizCameraRequests = 0;
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => {
        window.tquizCameraRequests++;
        return Promise.reject(new DOMException('Fixture camera disabled', 'NotAllowedError'));
      };
    });
    await teacher.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (url, init) => {
        if (String(url) !== '/api/v1/realtime') return original(url, init);
        const body = new ReadableStream({start(controller) {
          controller.enqueue(new TextEncoder().encode(': connected\n\n'));
          init?.signal?.addEventListener('abort', () => controller.close(), {once: true});
        }});
        return Promise.resolve(new Response(body, {headers: {'Content-Type': 'text/event-stream'}}));
      };
    });
    const teacherPage = await teacher.newPage(), studentPage = await student.newPage();
    for (const page of [teacherPage, studentPage]) page.on('pageerror', error => errors.push(error.message));
    const publicState = () => publicQuestion(state, words, code, session);
    await studentPage.exposeFunction('currentFixture', publicState);
    await student.addInitScript(() => {
      const original = window.fetch;
      window.fetch = async (url, init) => {
        if (!String(url).endsWith('/events') || !String(url).includes('/presentations/')) return original(url, init);
        let emit;
        const body = new ReadableStream({async start(controller) {
          emit = event => controller.enqueue(new TextEncoder().encode(`event: position\ndata: ${JSON.stringify(event.detail)}\n\n`));
          window.addEventListener('fixture:live', emit);
          emit({detail: await window.currentFixture()});
          init?.signal?.addEventListener('abort', () => {window.removeEventListener('fixture:live', emit); controller.close();}, {once: true});
        }, cancel() {window.removeEventListener('fixture:live', emit);}});
        return new Response(body, {headers: {'content-type': 'text/event-stream'}});
      };
    });
    for (const [context, isTeacher] of [[teacher, true], [student, false]]) await context.route('**/api/v1/**', async route => {
      const request = route.request(), url = new URL(request.url()), p = url.pathname;
      if (isTeacher) teacherRequests.push(`${request.method()} ${p}`);
      else studentRequests.push(`${request.method()} ${p}`);
      if (!isTeacher && p === `/api/v1/shared-collections/${code}`) throw new Error('Session student must never load collection contents');
      if (p.includes(`/presentations/${session}/media/`)) return route.fulfill({path: path.join(__dirname, 'fixtures/sign.mp4'), contentType: 'video/mp4'});
      const ok = (data, status = 200) => route.fulfill({status, json: {success: true, data}});
      if (p === '/api/v1/auth/me') return ok({id: isTeacher ? teacherId : firstTeacherId, displayName: 'Fixture', isGuest: false, role: 'USER', permissions: isTeacher ? ['teacher:use'] : []});
      if (p === `/api/v1/sign-collections/${id}` || p === `/api/v1/shared-collections/${code}`) return ok(contents);
      if (p === `/api/v1/collection-teaching/${id}/lesson`) return ok({...contents, readOnly: false, attribution: '', shareCode: code});
      if (p === '/api/v1/classes') return ok({items: [classroom], nextCursor: null});
      if (p === '/api/v1/me/classes') return ok({items: [{classId, name: classroom.name, teacherName: 'Cô Mai', state: 'ACTIVE', role: 'STUDENT', consentCurrent: true, consentVersion: '2026-12-11', classAlias: 'Hoa', studentPath: studentPath ?? null}], invitations: [], nextCursor: null});
      if (p === `/api/v1/classes/${classId}/presentation`) {
        if (request.method() === 'POST') {
          assert.ok(isTeacher); writes.push('share');
          const body = request.postDataJSON(); assert.equal(body.sessionId, session); studentPath = body.studentPath;
          assert.ok(studentPath.includes('choices=4') && !studentPath.includes('order=') && !studentPath.includes('sign=') && !studentPath.includes('masks='));
          return ok({shared: true});
        }
        return ok({studentPath: studentPath ?? null});
      }
      if (p === '/api/v1/presentations') {assert.ok(isTeacher); state = {...state, ...request.postDataJSON()}; return ok({id: session, ...publicState()}, 201);}
      if (p === `/api/v1/presentations/${session}`) {
        assert.ok(isTeacher);
        if (request.method() === 'PATCH') {
          state = {...state, ...request.postDataJSON(), version: state.version + 1};
          if (!studentPage.isClosed()) await studentPage.evaluate(value => window.dispatchEvent(new CustomEvent('fixture:live', {detail: value})), publicState());
          return ok(publicState());
        }
        return route.fulfill({status: 204});
      }
      if (!isTeacher && request.method() !== 'GET' && !p.endsWith('/auth/refresh')) writes.push(`student:${p}`);
      return route.fallback();
    });
    await teacherPage.goto(`${origin}/app/giao-vien/chuan-bi?collection=${id}`);
    await teacherPage.getByTestId('teacher-sharing-help').waitFor();
    await audit(teacherPage, 'sharing-once-1440');
    await teacherPage.setViewportSize({width: 390, height: 844});
    await audit(teacherPage, 'sharing-once-390');
    await teacherPage.setViewportSize({width: 1440, height: 1000});
    const peer = await teacher.newPage();
    await peer.goto(`${origin}/app/giao-vien/chuan-bi?collection=${id}`);
    await peer.getByTestId('teacher-sharing-help').waitFor();
    // These fixture pages have no live stream yet; allow shell idle reads to finish before measuring.
    await teacherPage.getByRole('button', {name: 'Đã hiểu', exact: true}).focus();
    await Promise.all([teacherPage, peer].map(p => p.evaluate(() => new Promise(resolve => (window.requestIdleCallback ?? (cb => setTimeout(cb, 250)))(() => setTimeout(resolve, 0))))));
    await Promise.all([teacherPage.waitForLoadState('networkidle'), peer.waitForLoadState('networkidle')]);
    const beforeAck = teacherRequests.length;
    await teacherPage.keyboard.press('Enter');
    await teacherPage.getByTestId('teacher-sharing-help').waitFor({state: 'hidden'});
    await peer.getByTestId('teacher-sharing-help').waitFor({state: 'hidden'});
    assert.equal(teacherRequests.length, beforeAck, `acknowledgement sends no requests: ${JSON.stringify(teacherRequests.slice(beforeAck))}`);
    assert.equal(await teacherPage.getByRole('checkbox', {name: 'Chia sẻ cho học viên', exact: true}).evaluate(element => element === document.activeElement), true);
    assert.equal(await teacherPage.evaluate(id => localStorage.getItem(`signvoice:teacher:student-sharing-understood:${id}`), firstTeacherId), '1');
    await peer.close();
    await teacherPage.reload();
    await teacherPage.getByRole('checkbox', {name: 'Chia sẻ cho học viên', exact: true}).waitFor();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').count(), 0, 'acknowledgement survives reload');
    await teacherPage.getByRole('radio', {name: /Đố lớp/}).check();
    await teacherPage.getByRole('radio', {name: 'Trắc nghiệm · 4 lựa chọn', exact: true}).check();
    await teacherPage.getByRole('checkbox', {name: 'Xáo thứ tự video'}).check();
    await teacherPage.getByRole('checkbox', {name: 'Chia sẻ cho học viên', exact: true}).check();
    await audit(teacherPage, 'prepare-1440');
    await teacherPage.setViewportSize({width: 390, height: 844});
    await audit(teacherPage, 'prepare-390');
    await teacherPage.setViewportSize({width: 1440, height: 1000});
    await teacherPage.getByRole('button', {name: 'Bắt đầu trình chiếu', exact: true}).click();
    const choices = teacherPage.locator('.present-quiz-choices');
    await choices.getByRole('radio').first().waitFor();
    assert.equal(await choices.getByRole('radio').count(), 4);
    assert.equal(await choices.locator('[data-correct=true]').count(), 0);
    await choices.getByRole('radio').first().focus(); await teacherPage.keyboard.press('Space');
    await audit(teacherPage, 'quiz-hidden-1440');
    assert.equal(teacherRequests.filter(value => value === 'GET /api/v1/classes').length, 0, 'presentation does not load classes before the share dialog opens');
    await teacherPage.getByRole('button', {name: 'Mã cho học viên', exact: true}).click();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').count(), 0, 'acknowledged account never repeats the explanation in presentation');
    await teacherPage.getByTestId('present-class-select').click();
    await teacherPage.getByRole('option', {name: classroom.name, exact: true}).click();
    await teacherPage.getByRole('button', {name: 'Chia sẻ vào lớp đã chọn'}).click();
    await teacherPage.getByText('Đã chia sẻ phiên vào lớp.', {exact: true}).waitFor();
    await audit(teacherPage, 'share-class-1440');
    await teacherPage.getByRole('dialog').getByRole('button', {name: 'Đóng', exact: true}).click();
    await studentPage.goto(`${origin}/app/lop-cua-toi`);
    await studentPage.getByRole('link', {name: 'Vào phiên cùng xem', exact: true}).waitFor();
    const classReads = studentRequests.filter(value => value === 'GET /api/v1/me/classes').length;
    await studentPage.clock.install();
    await studentPage.clock.fastForward(180000);
    assert.equal(studentRequests.filter(value => value === 'GET /api/v1/me/classes').length, classReads, 'class list has no polling timer');
    assert.equal(studentRequests.filter(value => /^GET \/api\/v1\/classes\/[^/]+\/presentation$/.test(value)).length, 0, 'class status arrives with the list');
    await audit(studentPage, 'student-class-390');
    await studentPage.getByRole('link', {name: 'Vào phiên cùng xem', exact: true}).click();
    await studentPage.getByText('Đang theo thầy cô · Không ghi tiến độ.', {exact: true}).waitFor();
    await studentPage.locator('.present-quiz-choices input').first().waitFor();
    assert.equal(await studentPage.getByRole('checkbox').count(), 0, 'no opt out can unlock local answers');
    assert.equal(await studentPage.locator('.present-navigation button').count(), 0, 'no local navigation or reveal');
    assert.equal(await studentPage.locator('video').count(), 0, 'captioned source bytes stay on teacher screen before reveal');
    assert.equal(await studentPage.locator('[data-correct=true]').count(), 0);
    for (const word of words) assert.equal((await studentPage.locator('main').innerHTML()).includes(word._id), false, 'no public word IDs in DOM');
    assert.deepEqual(await studentPage.locator('.present-quiz-choices label span').allTextContents(), await teacherPage.locator('.present-quiz-choices label span').allTextContents());
    await audit(studentPage, 'student-quiz-hidden-390');
    await teacherPage.getByRole('button', {name: 'Hiện đáp án', exact: true}).click();
    await studentPage.locator('.present-quiz-choices [data-correct=true]').waitFor();
    await audit(studentPage, 'student-quiz-revealed-390');
    await teacherPage.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).click();
    await studentPage.getByTestId('present-term').filter({hasText: 'Đoán ký hiệu'}).waitFor();
    assert.deepEqual(await studentPage.locator('.present-quiz-choices label span').allTextContents(), await teacherPage.locator('.present-quiz-choices label span').allTextContents());
    assert.equal(writes.filter(value => value === 'share').length, 1);
    assert.equal(writes.filter(value => value.startsWith('student:')).length, 0);
    for (const page of [teacherPage, studentPage]) assert.equal(await page.evaluate(() => window.tquizCameraRequests), 0);
    await teacherPage.goto(`${origin}/en/app/giao-vien/chuan-bi?collection=${id}`);
    await teacherPage.getByRole('radio', {name: /Quiz the class/}).check();
    await teacherPage.getByRole('radio', {name: 'Multiple choice · 4 options', exact: true}).waitFor();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').count(), 0, 'changing locale does not repeat the explanation');
    await audit(teacherPage, 'prepare-en-1440');
    teacherId = '7'.repeat(24);
    await teacherPage.goto(`${origin}/app/giao-vien/chuan-bi?collection=${id}`);
    await teacherPage.getByTestId('teacher-sharing-help').waitFor();
    await teacherPage.evaluate(() => {
      window.tquizOriginalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith('signvoice:teacher:student-sharing-understood:')) throw new DOMException('Fixture storage denied', 'SecurityError');
        return window.tquizOriginalSetItem.call(this, key, value);
      };
    });
    await teacherPage.getByRole('button', {name: 'Đã hiểu', exact: true}).click();
    await teacherPage.getByTestId('teacher-sharing-help').getByRole('alert').waitFor();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').isVisible(), true, 'failed persistence does not falsely acknowledge');
    await teacherPage.evaluate(() => {Storage.prototype.setItem = window.tquizOriginalSetItem; delete window.tquizOriginalSetItem;});
    await teacherPage.getByRole('button', {name: 'Đã hiểu', exact: true}).click();
    await teacherPage.getByTestId('teacher-sharing-help').waitFor({state: 'hidden'});
    assert.equal(await teacherPage.evaluate(id => localStorage.getItem(`signvoice:teacher:student-sharing-understood:${id}`), teacherId), '1');
    teacherId = firstTeacherId;
    await teacherPage.goto(`${origin}/app/giao-vien/chuan-bi?collection=${id}`);
    await teacherPage.getByRole('checkbox', {name: 'Chia sẻ cho học viên', exact: true}).waitFor();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').count(), 0, 'returning to the first account preserves its acknowledgement');
    teacherId = '6'.repeat(24);
    await teacherPage.goto(`${origin}/en/app/giao-vien/trinh-chieu?collection=${id}&share=1`);
    await teacherPage.getByRole('button', {name: 'Student code', exact: true}).click();
    await teacherPage.getByTestId('teacher-sharing-help').waitFor();
    await teacherPage.getByRole('button', {name: 'Got it', exact: true}).click();
    await teacherPage.getByTestId('teacher-sharing-help').waitFor({state: 'hidden'});
    assert.equal(await teacherPage.getByRole('button', {name: 'Copy link', exact: true}).evaluate(element => element === document.activeElement), true);
    await teacherPage.getByRole('dialog').getByRole('button', {name: 'Close', exact: true}).click();
    await teacherPage.getByRole('button', {name: 'Student code', exact: true}).click();
    assert.equal(await teacherPage.getByTestId('teacher-sharing-help').count(), 0, 'direct presentation acknowledgement survives reopening the dialog');
    await require('./teaching-sync.cjs').teachingSync(browser, origin, fixtures);
    assert.deepEqual(errors, []);
    console.log('PASS TQUIZ: VI/EN, 390/1440, axe, keyboard choice, four stable answers, teacher reveal/reset, one-POST class sharing, student follow, once-per-account help, cross-tab/reload/locale persistence, storage failure/retry, focus restoration and zero acknowledgement requests.');
  } finally {await browser.close();}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
