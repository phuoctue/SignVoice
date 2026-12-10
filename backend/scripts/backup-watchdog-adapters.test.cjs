const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const now = '2026-12-10T12:00:00Z';
const {evaluate} = require('./backup-watchdog.cjs');
const adapters = () => require('./backup-watchdog-adapters.cjs');

async function setup(t, handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({url: req.url, token: req.headers['private-token']});
    handler(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchdog-adapters-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const config = {watchId: 'qa-backup', monitorSince: '2026-12-01T00:00:00Z',
    gitlabUrl: origin, projectId: '17', ref: 'dev', jobName: 'db-backup',
    statusFile: path.join(dir, 'status.json'), stateFile: path.join(dir, 'state.json'),
    sinkFile: path.join(dir, 'alerts.jsonl'), timeoutMs: 500, retryDelayMs: 1};
  return {config, requests, origin, dir};
}
function json(res, body, next = '') {
  res.writeHead(200, {'content-type': 'application/json', 'x-next-page': next});
  res.end(JSON.stringify(body));
}
function job(id, status = 'success', finished = '2026-12-10T10:00:00Z') {
  return {id, name: 'db-backup', ref: 'dev', status, finished_at: finished,
    artifacts_file: {filename: 'artifacts.zip', size: 4}, artifacts_expire_at: '2027-01-09T00:00:00Z',
    web_url: 'https://secret.invalid/token', trace: 'secret-token'};
}
function normal(req, res, jobs = [job(31)]) {
  if (req.url.includes('/pipelines?')) return json(res, [{id: 21, ref: 'dev'}]);
  if (req.url.includes('/jobs?')) return json(res, jobs);
  if (req.url.endsWith('/artifacts')) return res.end('data');
  res.writeHead(404); res.end();
}
const status = snapshot => evaluate(snapshot, {now, watchId: 'qa-backup'}).status;

test('collector follows both pagination levels and retains newest completed failure behind running jobs', async t => {
  const {config, requests} = await setup(t, (req, res) => {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.endsWith('/pipelines')) {
      assert.equal(url.searchParams.get('ref'), 'dev');
      return url.searchParams.get('page') === '1' ? json(res, [{id: 22, ref: 'dev'}], '2') : json(res, [{id: 21, ref: 'dev'}]);
    }
    if (url.pathname.endsWith('/22/jobs')) return url.searchParams.get('page') === '1'
      ? json(res, [job(33, 'running', null)], '2') : json(res, [job(32, 'failed', '2026-12-10T11:00:00Z')]);
    if (url.pathname.endsWith('/21/jobs')) return json(res, [job(31), {...job(99), name: 'restore'}]);
    res.end('data');
  });
  const snapshot = await adapters().collect(config, 'secret-token', now);
  assert.equal(status(snapshot), 'failed');
  assert.equal(snapshot.jobs.length, 2);
  assert.equal(requests.length, 5);
  assert.ok(requests.every(req => req.token === 'secret-token'));
  assert.doesNotMatch(JSON.stringify(snapshot), /secret|https?:|web_url|trace/);
});

test('later completed success recovers while wrong branches/jobs cannot turn a failed backup green', async t => {
  let jobs = [job(31, 'failed'), {...job(32, 'success', '2026-12-10T11:00:00Z'), ref: 'other'}];
  const {config} = await setup(t, (req, res) => normal(req, res, jobs));
  assert.equal(status(await adapters().collect(config, 'token', now)), 'failed');
  jobs = [job(31, 'failed'), job(32, 'success', '2026-12-10T11:00:00Z')];
  assert.equal(status(await adapters().collect(config, 'token', now)), 'ok');
});

for (const mode of ['expired', 'missing', 'empty', 'truncated', 'auth', 'forbidden', 'rate', 'timeout', 'malformed', 'pagination']) {
  test(`collector fails closed for ${mode}`, async t => {
    const {config} = await setup(t, (req, res) => {
      if (mode === 'auth' || mode === 'forbidden' || mode === 'rate') { res.writeHead(mode === 'auth' ? 401 : mode === 'forbidden' ? 403 : 429); return res.end('secret-token'); }
      if (mode === 'timeout') return;
      if (mode === 'malformed') return res.end('{broken secret-token');
      if (mode === 'pagination') return json(res, [{id: 21, ref: 'dev'}], '1');
      if (req.url.endsWith('/artifacts')) {
        if (mode === 'missing') { res.writeHead(404); return res.end(); }
        return res.end(mode === 'truncated' ? 'x' : 'data');
      }
      const current = job(31);
      if (mode === 'expired') current.artifacts_expire_at = now;
      if (mode === 'empty') current.artifacts_file.size = 0;
      normal(req, res, [current]);
    });
    const snapshot = await adapters().collect(config, 'secret-token', now);
    assert.equal(status(snapshot), ['expired', 'missing', 'empty'].includes(mode) ? 'failed' : 'unknown');
    assert.doesNotMatch(JSON.stringify(snapshot), /secret-token|https?:/);
  });
}

test('complete empty query is stale; malformed jobs and bounded scans are unknown', async t => {
  let mode = 'empty';
  const {config} = await setup(t, (req, res) => {
    if (mode === 'empty') return json(res, []);
    if (mode === 'bound') return json(res, [{id: 21, ref: 'dev'}], '2');
    normal(req, res, [{id: 1, name: 'db-backup', ref: 'dev', status: 'new-status'}]);
  });
  assert.equal(status(await adapters().collect(config, 'token', now)), 'stale');
  mode = 'invalid';
  assert.equal(status(await adapters().collect(config, 'token', now)), 'unknown');
  mode = 'bound';
  assert.equal(status(await adapters().collect({...config, maxPages: 1}, 'token', now)), 'unknown');
});

test('runner retries webhook, dedupes across restarts and sends recovery/recurrence without leaking credentials', async t => {
  let jobs = [job(31, 'failed')];
  const received = [];
  const {config, origin} = await setup(t, (req, res) => {
    if (req.url === '/hook?secret-url') {
      let body = ''; req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        received.push({body: JSON.parse(body), id: req.headers['idempotency-key'], token: req.headers['private-token']});
        res.writeHead(received.length === 1 ? 503 : 204); res.end();
      });
      return;
    }
    normal(req, res, jobs);
  });
  const env = {BACKUP_WATCHDOG_GITLAB_TOKEN: 'secret-token', BACKUP_WATCHDOG_WEBHOOK_URL: `${origin}/hook?secret-url`};
  assert.equal((await adapters().run(config, env, {now})).exitCode, 1);
  assert.equal((await adapters().run(config, env, {now})).exitCode, 1);
  jobs = [job(32)];
  assert.equal((await adapters().run(config, env, {now})).exitCode, 0);
  jobs = [job(33, 'failed')];
  await adapters().run(config, env, {now});
  assert.deepEqual(received.map(x => x.body.status), ['failed', 'failed', 'ok', 'failed']);
  assert.equal(received[0].id, received[1].id);
  assert.notEqual(received[0].id, received[3].id);
  assert.ok(received.every(x => !x.token));
  const disk = fs.readFileSync(config.statusFile, 'utf8') + fs.readFileSync(config.stateFile, 'utf8');
  assert.doesNotMatch(disk + JSON.stringify(received), /secret-token|secret-url|https?:/);
});

test('failed delivery retains pending ID for next run and local JSONL adapter dedupes alerts', async t => {
  let accept = false;
  const ids = [];
  const {config, origin} = await setup(t, (req, res) => {
    if (req.url === '/hook') { ids.push(req.headers['idempotency-key']); res.writeHead(accept ? 204 : 429, {'retry-after': '0'}); return res.end(); }
    normal(req, res, [job(31, 'failed')]);
  });
  const env = {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token', BACKUP_WATCHDOG_WEBHOOK_URL: `${origin}/hook`};
  assert.equal((await adapters().run(config, env, {now})).exitCode, 2);
  assert.equal(JSON.parse(fs.readFileSync(config.stateFile)).status, undefined);
  accept = true;
  assert.equal((await adapters().run(config, env, {now})).exitCode, 1);
  assert.equal(new Set(ids).size, 1);
  const local = {...config, stateFile: path.join(path.dirname(config.stateFile), 'local-state.json')};
  await adapters().run(local, {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token'}, {now});
  await adapters().run(local, {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token'}, {now});
  assert.equal(fs.readFileSync(config.sinkFile, 'utf8').trim().split('\n').length, 1);
});

test('CLI dry-run loads env/file config without network or disk mutations; errors are sanitized', async t => {
  const {config, requests, dir} = await setup(t, (req, res) => normal(req, res, [job(31, 'success', '2026-12-01T10:00:00Z')]));
  config.timeoutMs = 2000;
  const configFile = path.join(dir, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify(config));
  async function cli(args, extraEnv = {}) {
    const child = spawn(process.execPath, [path.join(__dirname, 'backup-watchdog-adapters.cjs'), ...args],
      {env: {...process.env, BACKUP_WATCHDOG_GITLAB_TOKEN: 'secret-token', BACKUP_WATCHDOG_WEBHOOK_URL: '', ...extraEnv}});
    let output = ''; child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { output += chunk; });
    const code = await new Promise(resolve => child.on('close', resolve));
    return {code, output};
  }
  const dry = await cli(['--config', configFile, '--dry-run']);
  assert.equal(dry.code, 0);
  assert.equal(requests.length, 0);
  assert.equal(fs.existsSync(config.statusFile), false);
  assert.equal(fs.existsSync(config.stateFile), false);
  const envOnly = await cli(['--dry-run'], {BACKUP_WATCHDOG_GITLAB_URL: config.gitlabUrl,
    BACKUP_WATCHDOG_PROJECT_ID: '17', BACKUP_WATCHDOG_REF: 'dev', BACKUP_WATCHDOG_JOB_NAME: 'db-backup',
    BACKUP_WATCHDOG_WATCH_ID: 'qa-backup', BACKUP_WATCHDOG_MONITOR_SINCE: config.monitorSince,
    BACKUP_WATCHDOG_STATUS_FILE: config.statusFile, BACKUP_WATCHDOG_STATE_FILE: config.stateFile,
    BACKUP_WATCHDOG_SINK_FILE: config.sinkFile});
  assert.equal(envOnly.code, 0);
  const real = await cli(['--config', configFile]);
  assert.equal(real.code, 1); // Fixed December fixture is now overdue.
  assert.equal(JSON.parse(fs.readFileSync(config.statusFile)).sourceStatus, 'ok');
  const bad = await cli(['--config', configFile], {BACKUP_WATCHDOG_GITLAB_URL: 'https://user:secret-token@host.invalid'});
  assert.equal(bad.code, 2);
  assert.doesNotMatch(bad.output, /secret-token|host.invalid/);
});

test('only newest completed backup needs an artifact check; unavailable old artifacts cannot mask it', async t => {
  const {config, requests} = await setup(t, (req, res) => {
    if (req.url.includes('/31/artifacts')) { res.writeHead(403); return res.end(); }
    normal(req, res, [job(31), job(32, 'success', '2026-12-10T11:00:00Z')]);
  });
  assert.equal(status(await adapters().collect(config, 'token', now)), 'ok');
  assert.equal(requests.filter(req => req.url.endsWith('/artifacts')).length, 1);
});

test('missing upload metadata means failed; malformed expiry or artifact body timeout is unknown', async t => {
  let mode = 'missing';
  const {config} = await setup(t, (req, res) => {
    if (mode === 'timeout' && req.url.endsWith('/artifacts')) { res.writeHead(200); res.write('d'); return; }
    const current = job(31);
    if (mode === 'missing') { delete current.artifacts_file; delete current.artifacts_expire_at; }
    if (mode === 'expiry') delete current.artifacts_expire_at;
    normal(req, res, [current]);
  });
  assert.equal(status(await adapters().collect(config, 'token', now)), 'failed');
  mode = 'expiry';
  assert.equal(status(await adapters().collect(config, 'token', now)), 'unknown');
  mode = 'timeout';
  assert.equal(status(await adapters().collect(config, 'token', now)), 'unknown');
});

test('artifact redirect requires explicit destination allowlist and never forwards GitLab token', async t => {
  const target = await setup(t, (req, res) => res.end('data'));
  const source = await setup(t, (req, res) => {
    if (req.url.endsWith('/artifacts')) { res.writeHead(302, {location: `${target.origin}/signed?private`}); return res.end(); }
    normal(req, res);
  });
  assert.equal(status(await adapters().collect(source.config, 'token', now)), 'unknown');
  assert.equal(target.requests.length, 0);
  assert.equal(status(await adapters().collect({...source.config, artifactOrigins: [target.origin]}, 'token', now)), 'ok');
  assert.equal(target.requests[0].token, undefined);
});

test('lock/path collisions, corrupt state and failed snapshot replacement never report healthy', async t => {
  const {config} = await setup(t, (req, res) => normal(req, res));
  const env = {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token'};
  assert.equal((await adapters().run({...config, statusFile: `${config.stateFile}.lock`}, env, {now})).exitCode, 2);
  fs.writeFileSync(config.stateFile, '{corrupt secret-token');
  const corrupt = await adapters().run(config, env, {now});
  assert.equal(corrupt.exitCode, 2);
  assert.equal(corrupt.event.reason, 'state_unreadable');
  fs.writeFileSync(`${config.stateFile}.lock`, 'held');
  assert.equal((await adapters().run(config, env, {now})).exitCode, 2);
  fs.unlinkSync(`${config.stateFile}.lock`);
  const original = fs.readFileSync(config.statusFile, 'utf8');
  const unavailable = {...config, statusFile: path.join(config.statusFile, 'missing.json')};
  assert.equal((await adapters().run(unavailable, env, {now})).exitCode, 2);
  assert.equal(fs.readFileSync(config.statusFile, 'utf8'), original);
});

test('source failure atomically replaces previous healthy observation; total collection timeout is bounded', async t => {
  let fail = false;
  const {config, dir} = await setup(t, (req, res) => {
    if (fail) { res.writeHead(429); return res.end('private response'); }
    normal(req, res);
  });
  const env = {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token'};
  assert.equal((await adapters().run(config, env, {now})).exitCode, 0);
  fail = true;
  assert.equal((await adapters().run(config, env, {now})).exitCode, 2);
  const snapshot = JSON.parse(fs.readFileSync(config.statusFile));
  assert.equal(snapshot.sourceStatus, 'error');
  assert.deepEqual(snapshot.jobs, []);
  assert.ok(fs.readdirSync(dir).every(file => !file.endsWith('.tmp')));
  fail = false;
  assert.equal(status(await adapters().collect({...config, collectionTimeoutMs: 1}, 'token', now)), 'unknown');
});

test('webhook auth failure is not retried and never acknowledges a failed alert', async t => {
  let calls = 0;
  const {config, origin} = await setup(t, (req, res) => {
    if (req.url === '/hook') { calls++; res.writeHead(401); return res.end('secret token'); }
    normal(req, res, [job(31, 'failed')]);
  });
  assert.equal((await adapters().run(config, {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token',
    BACKUP_WATCHDOG_WEBHOOK_URL: `${origin}/hook`}, {now})).exitCode, 2);
  assert.equal(calls, 1);
  assert.ok(JSON.parse(fs.readFileSync(config.stateFile)).pending);
});

test('equal completion times select newest job ID even with different UTC precision', async t => {
  const {config} = await setup(t, (req, res) => normal(req, res,
    [job(31), job(32, 'failed', '2026-12-10T10:00:00.000Z')]));
  assert.equal(status(await adapters().collect(config, 'token', now)), 'failed');
});

test('webhook timeout retries same event and refuses redirects without sending credentials', async t => {
  let mode = 'timeout';
  const received = [];
  const {config, origin} = await setup(t, (req, res) => {
    if (req.url === '/hook') {
      received.push(req.headers['idempotency-key']);
      if (mode === 'timeout') return;
      res.writeHead(302, {location: '/untrusted'}); return res.end();
    }
    assert.notEqual(req.url, '/untrusted');
    normal(req, res, [job(31, 'failed')]);
  });
  const env = {BACKUP_WATCHDOG_GITLAB_TOKEN: 'token', BACKUP_WATCHDOG_WEBHOOK_URL: `${origin}/hook`};
  assert.equal((await adapters().run(config, env, {now})).exitCode, 2);
  assert.equal(received.length, 3);
  assert.equal(new Set(received).size, 1);
  mode = 'redirect';
  assert.equal((await adapters().run(config, env, {now})).exitCode, 2);
  assert.equal(received.length, 4);
});
