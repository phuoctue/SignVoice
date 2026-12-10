// Local real API + disposable Mongo replica set; no env files, remote DB or device.
// Build backend and website first, then run (W3_PLAYWRIGHT may name an installed module).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {createRequire} = require('node:module');
const {createServer} = require('node:net');
const {once} = require('node:events');
const {setTimeout: delay} = require('node:timers/promises');
const root = path.resolve(__dirname, '../../..');
const backend = createRequire(path.join(root, 'backend/package.json'));
const systemEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|HOME|FLUTTER_ROOT|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMW6432)$/i.test(key)));
const playwrightPath = process.env.W3_PLAYWRIGHT || 'playwright';
const axePath = process.env.W3_AXE;
const chromePath = process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const output = path.resolve(process.env.W3_OUTPUT_DIR || path.join(root, 'output/playwright/resume'));
fs.mkdirSync(output, {recursive: true});
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'signvoice-resume-'));
fs.writeFileSync(path.join(scratch, 'dummy-config'), '');
const mediaRoot = path.join(root, '.runtime/sign-library-media');
const copied = [];
const mediaHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, 'fixtures/sign.mp4'))).digest('hex');
let mongo, server, next, browser, activePage;
let mongoose;
const results = [];
const requests = [];
const pageErrors = [];
let complete = false;
const check = (name, details = {}) => { results.push({name, ...details}); console.log('PASS', name, JSON.stringify(details)); };
async function port() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const value = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return value;
}
async function runFlutter(config, apiOrigin) {
  const file = path.join(scratch, 'flutter.json');
  fs.writeFileSync(file, JSON.stringify(config));
  const args = ['test', '--no-pub', '--reporter', 'expanded', 'test/study_cursor_local_api_test.dart',
    `--dart-define=RESUME_QA_CONFIG=${file}`, `--dart-define=API_BASE_URL=${apiOrigin}/api/v1`];
  // cmd.exe is needed only for the installed Flutter .bat entry point on Windows.
  const child = process.platform === 'win32'
    ? spawn(process.env.COMSPEC || 'cmd.exe', ['/d', '/c', 'flutter', ...args], {cwd: root, env: systemEnv, windowsHide: true, stdio: 'inherit'})
    : spawn('flutter', args, {cwd: root, env: systemEnv, stdio: 'inherit'});
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, 'Flutter real API acceptance');
}

(async () => {
  process.env = {...systemEnv, NODE_ENV: 'development', SIGNVOICE_ENV_FILE: path.join(scratch, 'dummy-config'),
    JWT_ACCESS_SECRET: 'local-resume-access-secret-at-least-32-characters',
    JWT_REFRESH_SECRET: 'local-resume-refresh-secret-at-least-32-characters',
    MONGOMS_RUNTIME_DOWNLOAD: 'false', MONGOMS_VERSION: '7.0.24', SESSION_CHAIN_MODE: 'compat',
    PRIVACY_OPERATOR_NAME: 'Local QA operator', SUPPORT_EMAIL: 'qa@example.invalid', MAIL_PROVIDER: 'none',
    SESSION_CHAIN_CONTROL_DB: 'signvoice_test_resume_control', SESSION_CHAIN_CONTROL_COLLECTION: 'transitions'};
  const {MongoMemoryReplSet} = backend('mongodb-memory-server-core');
  mongo = await MongoMemoryReplSet.create({instanceOpts: [{ip: '127.0.0.1', args: ['--wiredTigerCacheSizeGB', '0.25']}],
    replSet: {count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger'}, binary: {version: '7.0.24'}});
  const apiPort = await port(), nextPort = await port();
  const site = `http://127.0.0.1:${apiPort}`;
  Object.assign(process.env, {MONGODB_URI: mongo.getUri('signvoice_test_resume'), PORT: String(apiPort),
    NEXT_PROXY_ENABLED: 'true', NEXT_PROXY_ORIGIN: `http://127.0.0.1:${nextPort}`, WEB_ORIGIN: site,
    CORS_ALLOWED_ORIGINS: site, CAMERA_GATE_ENABLED: 'false'});
  mongoose = backend('mongoose');
  const {connectDatabase} = backend('./dist/config/database.js');
  const {createApp} = backend('./dist/app.js');
  const {registerUser} = backend('./dist/services/auth.service.js');
  const {Category, DictionaryEntry} = backend('./dist/models/index.js');
  const {TopicEnrollment, WordProgress} = backend('./dist/models/Learning.model.js');
  await connectDatabase();
  fs.mkdirSync(mediaRoot, {recursive: true});
  for (const suffix of ['.mp4', ...[1, 2, 3, 4, 5].map(n => `-${n}.jpg`)]) {
    const target = path.join(mediaRoot, mediaHash + suffix);
    if (!fs.existsSync(target)) {
      fs.copyFileSync(path.join(__dirname, suffix === '.mp4' ? 'fixtures/sign.mp4' : 'fixtures/sign.jpg'), target);
      copied.push(target);
    }
  }
  const a = await registerUser({email: 'resume-a@example.test', password: 'LocalResume123!', displayName: 'Resume A'});
  const b = await registerUser({email: 'resume-b@example.test', password: 'LocalResume123!', displayName: 'Resume B'});
  const topic = await Category.create({name: 'Local resume QA', slug: 'local-resume-qa', status: 'ACTIVE'});
  const words = await DictionaryEntry.create(Array.from({length: 43}, (_, i) => ({word: `QA word ${String(i + 1).padStart(2, '0')}`,
    definition: 'Local QA only', videoUrl: `/sign-media/${mediaHash}.mp4`, thumbnailUrl: `/sign-media/${mediaHash}-1.jpg`,
    imageUrls: [1, 2, 3, 4, 5].map(n => `/sign-media/${mediaHash}-${n}.jpg`),
    categoryId: topic._id, createdBy: a.user.id, status: 'PUBLISHED'})));
  const ids = words.map(word => String(word._id)), topicId = String(topic._id);
  await TopicEnrollment.create({userId: a.user.id, topicId});
  await WordProgress.create(ids.slice(0, 20).map(entryId => ({userId: a.user.id, topicId, entryId, stage: 'REMEMBERED'})));
  const initialProgress = await WordProgress.find({userId: a.user.id}).sort({entryId: 1}).lean();
  const app = await createApp();
  // Observe real HTTP without changing the application routes.
  server = require('node:http').createServer((req, res) => {
    const row = {method: req.method, path: req.url};
    res.once('finish', () => requests.push({...row, status: res.statusCode}));
    app(req, res);
  }).listen(apiPort, '127.0.0.1');
  await once(server, 'listening');
  next = spawn(process.execPath, [require.resolve('next/dist/bin/next', {paths: [root]}), 'start', '--hostname', '127.0.0.1', '--port', String(nextPort)],
    {cwd: path.join(root, 'apps/website'), env: {...systemEnv, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: 'false'}, windowsHide: true, stdio: 'inherit'});
  for (let attempt = 0; ; attempt++) {
    if (await fetch(`http://127.0.0.1:${nextPort}/health`).then(r => r.ok).catch(() => false)) break;
    if (attempt > 120 || next.exitCode !== null) throw new Error('Local Next did not start');
    await delay(500);
  }
  if (process.argv.includes('--manual')) {
    console.log(JSON.stringify({mode: 'manual', apiOrigin: site, mongoUri: mongo.getUri('signvoice_test_resume'),
      topicId, entry21: ids[20], entry22: ids[21], accounts: ['resume-a@example.test', 'resume-b@example.test'], password: 'LocalResume123!'}));
    console.log('Disposable fixture ready. Press Enter to stop and remove it.');
    process.stdin.resume();
    await once(process.stdin, 'data');
    process.stdin.pause();
    return;
  }
  const {chromium} = require(playwrightPath);
  browser = await chromium.launch({headless: true, executablePath: chromePath});
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => {pageErrors.push(error.message); console.error('BROWSER', error.message);});
  page.on('console', message => {if (message.type() === 'error') console.error('CONSOLE', message.text());});
  // Fail closed if the app tries any nonlocal request; all API calls reach Express.
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' || url.protocol === 'data:' ? route.continue() : route.abort();
  });
  const cursorPath = `/api/v1/learning/topics/${topicId}/cursor`;
  const studyPath = `/app/tu-dien/dang-hoc?topic=${topicId}`;
  async function api(method, body, token = a.tokens.accessToken) {
    const response = await fetch(site + cursorPath, {method, headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      ...(body ? {body: JSON.stringify(body)} : {})});
    return {status: response.status, ...(await response.json())};
  }
  async function showWord(number) {
    await page.getByRole('heading', {level: 1, name: new RegExp(`QA word ${String(number).padStart(2, '0')}`)}).waitFor();
  }
  async function login(email) {
    const response = await context.request.post(site + '/api/v1/auth/login', {data: {email, password: 'LocalResume123!'}});
    assert.equal(response.status(), 200);
    const data = (await response.json()).data;
    await page.goto(site + '/robots.txt');
    await page.evaluate(user => {
      localStorage.setItem('flutter.user_id', JSON.stringify(user.id));
      localStorage.setItem('flutter.user_role', JSON.stringify('USER'));
      localStorage.setItem('signvoice.member', JSON.stringify(user.id));
    }, data.user);
  }
  await login('resume-a@example.test');
  await page.goto(site + studyPath + `&page=2&word=${ids[20]}`);
  await showWord(21);
  await page.getByText('Đã lưu vị trí', {exact: true}).waitFor();
  const saved = await api('GET');
  assert.equal(saved.data.version, 1);
  assert.equal(saved.data.ordinal, 21);
  check('real web client saves entry21/version1/current20', saved.data);
  let start = requests.length;
  await page.goto(site + studyPath);
  await showWord(21);
  const initialRequests = requests.slice(start).filter(r => r.method === 'GET' && new RegExp(`/topics/${topicId}\\?`).test(r.path));
  assert.equal(initialRequests.filter(r => new URL(r.path, site).searchParams.get('page') === '2').length, 1);
  check('web resumes entry21 with exactly one target-page read', {pages: initialRequests.map(r => new URL(r.path, site).searchParams.get('page'))});
  await page.screenshot({path: path.join(output, 'entry21.png')});
  if (process.argv.includes('--w13')) {
    await require('./w13-a11y.cjs')({page, context, site, nextPort, topicId, ids, api, showWord, check, output, mongoose, axePath});
    assert.deepEqual(pageErrors, []);
    complete = true;
    return;
  }
  await runFlutter({topicId, ids, accessToken: a.tokens.accessToken, otherAccessToken: b.tokens.accessToken}, site);
  check('Flutter real API receives entry21, saves entry22/version2; offline retry, stale409 and owner/session isolation');
  await page.reload();
  await showWord(22);
  check('Flutter to web resumes entry22 after reload');

  // A stale web writer must offer both choices, with no automatic overwrite.
  const remote = await api('PATCH', {entryId: ids[22], expectedVersion: 2});
  assert.equal(remote.status, 200);
  await page.locator('.study-lesson').filter({hasText: 'QA word 21'}).click();
  await page.getByText('Vị trí đã thay đổi trên thiết bị khác', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.entryId, ids[22]);
  for (const name of ['Dùng vị trí đã lưu', 'Tiếp tục từ đây']) {
    assert.ok((await page.getByRole('button', {name, exact: true}).boundingBox()).height >= 44);
  }
  await page.getByRole('button', {name: 'Dùng vị trí đã lưu', exact: true}).click();
  await showWord(23);
  check('stale409 requires explicit adopt-saved; no overwrite');

  // Keep the app loaded while its real cursor write is unavailable.
  let offline = true;
  await context.route(`**/topics/${topicId}/cursor`, route => offline && route.request().method() === 'PATCH' ? route.abort() : route.continue());
  await page.locator('.study-lesson').filter({hasText: 'QA word 21'}).click();
  await page.getByText('Chưa đồng bộ · vị trí đang chờ đồng bộ.', {exact: true}).waitFor();
  await page.reload();
  await page.getByText('Vị trí đã thay đổi trên thiết bị khác', {exact: true}).waitFor();
  offline = false;
  await page.getByRole('button', {name: 'Tiếp tục từ đây', exact: true}).click();
  await page.getByText('Đã lưu vị trí', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.entryId, ids[20]);
  check('offline pending survives reload; continue-here explicitly saves version4');

  const offlineRequestsStart = requests.length;
  await context.setOffline(true);
  await page.getByTestId('study-next-lesson-btn').click();
  await page.getByText('Chưa đồng bộ · vị trí đang chờ đồng bộ.', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.entryId, ids[20]);
  await context.setOffline(false);
  await page.getByText('Đã lưu vị trí', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.entryId, ids[21]);
  assert.equal(requests.slice(offlineRequestsStart).filter(row => row.method === 'PATCH' && row.path === cursorPath).length, 1);
  check('real browser network offline retains position; online event retries once');
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith(cursorPath) && response.request().method() === 'PATCH' && response.ok()),
    page.locator('.study-lesson').filter({hasText: 'QA word 21'}).click(),
  ]);

  await DictionaryEntry.updateOne({_id: ids[20]}, {$set: {word: 'AAA moved word21'}});
  await page.reload();
  await page.getByRole('heading', {level: 1, name: /AAA moved word21/}).waitFor();
  assert.equal((await api('GET')).data.ordinal, 1);
  await DictionaryEntry.updateOne({_id: ids[20]}, {$set: {status: 'ARCHIVED'}});
  await page.reload();
  await showWord(22);
  const archived = (await api('GET')).data;
  assert.equal(archived.fallbackReason, 'ENTRY_UNAVAILABLE');
  check('reorder follows identity; archive uses accessible fallback', archived);

  // Remove only this disposable fixture's cursor to exercise the legacy link.
  await TopicEnrollment.updateOne({userId: a.user.id, topicId}, {$unset: {studyCursor: 1}});
  await page.goto(site + studyPath + '&page=2');
  await showWord(11);
  await page.getByText('Đã lưu vị trí', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.ordinal, 11);
  check('legacy page10 link page2 resolves word11 in current page20');

  offline = true;
  await page.locator('.study-lesson').filter({hasText: 'QA word 10'}).click();
  await page.getByText('Chưa đồng bộ · vị trí đang chờ đồng bộ.', {exact: true}).waitFor();
  await page.getByTestId('app-account-menu').click();
  await Promise.all([
    page.waitForResponse(response => response.url() === site + '/' && response.request().isNavigationRequest()),
    page.getByTestId('app-logout').click(),
  ]);
  await page.getByRole('heading', {level: 1, name: /Hiểu nhau hơn/}).waitFor();
  const oldPosition = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), `signvoice.study.position.v1:${a.user.id}:${topicId}`);
  assert.equal(oldPosition.pending, false);
  assert.equal(oldPosition.wordId, ids[9]);
  check('web logout discards pending and retains ordinary local position');
  offline = false;
  assert.equal((await api('GET', undefined, b.tokens.accessToken)).status, 404);
  await TopicEnrollment.create({userId: b.user.id, topicId});
  assert.equal((await api('PATCH', {entryId: ids[2], expectedVersion: 0}, b.tokens.accessToken)).status, 200);
  await login('resume-b@example.test');
  await page.goto(site + studyPath);
  await showWord(3);
  assert.equal((await api('GET', undefined, b.tokens.accessToken)).data.version, 1);
  check('same-browser account switch resumes B word3 without adopting A pending cursor');
  // Snapshot all collections affected by learning before/after cursor-only activity.
  const progress = await WordProgress.find({userId: a.user.id}).sort({entryId: 1}).lean();
  assert.deepEqual(progress, initialProgress);
  const db = mongoose.connection.db;
  for (const collection of ['learning_events', 'reward_grants', 'learning_practice_sessions']) {
    assert.equal(await db.collection(collection).countDocuments({userId: new mongoose.Types.ObjectId(a.user.id)}), 0, collection);
  }
  check('cursor navigation creates no mastery/camera/event/reward/practice writes');
  assert.deepEqual(pageErrors, []);
  complete = true;
})().catch(async error => {
  console.error(error);
  if (activePage) {
    console.error('PAGE', activePage.url(), await activePage.locator('body').innerText());
    await activePage.screenshot({path: path.join(output, 'failure.png')});
  }
  process.exitCode = 1;
}).finally(async () => {
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({complete, results, requests, pageErrors,
    versions: {node: process.version, next: require(path.join(root, 'node_modules/next/package.json')).version,
      mongoose: backend('mongoose/package.json').version, zod: backend('zod/package.json').version,
      mongodb: backend('mongodb/package.json').version}}, null, 2));
  await browser?.close();
  if (next && next.exitCode === null) {next.kill(); await Promise.race([once(next, 'exit'), delay(10000)]);}
  server?.closeAllConnections();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose?.disconnect();
  await mongo?.stop();
  for (const file of copied) fs.unlinkSync(file);
  fs.rmSync(scratch, {recursive: true, force: true});
});
