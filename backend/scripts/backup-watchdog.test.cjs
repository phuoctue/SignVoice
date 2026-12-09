const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const fixtures = require('./fixtures/backup-watchdog.json');
const now = '2026-12-10T12:00:00Z';
const evaluate = snapshot => require('./backup-watchdog.cjs').evaluate(snapshot, {now, watchId: 'qa-backup'});

for (const [name, fixture] of Object.entries(fixtures)) {
  test(name, () => assert.equal(evaluate(fixture.snapshot).status, fixture.expected));
}

test('exactly 26 hours is fresh; older is stale', () => {
  const snapshot = structuredClone(fixtures.fresh.snapshot);
  snapshot.jobs[0].finishedAt = '2026-12-09T10:00:00Z';
  assert.equal(evaluate(snapshot).status, 'ok');
  snapshot.jobs[0].finishedAt = '2026-12-09T09:59:59Z';
  assert.equal(evaluate(snapshot).status, 'stale');
});

test('expired or empty uploads fail even with a recent successful job', () => {
  for (const patch of [{expiresAt: now}, {bytes: 0}, {available: false}]) {
    const snapshot = structuredClone(fixtures.fresh.snapshot);
    Object.assign(snapshot.jobs[0].artifact, patch);
    assert.equal(evaluate(snapshot).status, 'failed');
  }
});

test('running job cannot refresh an old backup; later success clears a failed job', () => {
  const snapshot = structuredClone(fixtures.restored_old_job.snapshot);
  snapshot.jobs.push({id: '102', status: 'running'});
  assert.equal(evaluate(snapshot).status, 'stale');
  snapshot.jobs.push(fixtures.failed.snapshot.jobs[0]);
  assert.equal(evaluate(snapshot).status, 'unknown'); // Duplicate IDs are an adapter error.
  snapshot.jobs = [fixtures.failed.snapshot.jobs[0], {...fixtures.fresh.snapshot.jobs[0], finishedAt: '2026-12-10T11:30:00Z'}];
  assert.equal(evaluate(snapshot).status, 'ok');
});

test('source error overrides cached success and initial monitoring is unknown', () => {
  for (const sourceStatus of ['auth_error', 'error']) {
    assert.equal(evaluate({...fixtures.fresh.snapshot, sourceStatus}).status, 'unknown');
  }
  assert.equal(evaluate({...fixtures.stale.snapshot, monitorSince: now}).status, 'unknown');
});

test('invalid, future, mismatched and stale observations fail closed', () => {
  for (const patch of [{watchId: 'other'}, {observedAt: '2026-12-11T00:00:00Z'},
    {observedAt: '2026-12-10T10:59:59Z'}, {jobs: [{}]}, {jobs: 'invalid'},
    {monitorSince: 'bad'}, {jobs: [{...fixtures.fresh.snapshot.jobs[0], finishedAt: '2026-12-11T00:00:00Z'}]}]) {
    assert.equal(evaluate({...fixtures.fresh.snapshot, ...patch}).status, 'unknown');
  }
  assert.equal(evaluate(null).status, 'unknown');
});

test('CLI fixture sink dedupes, emits recovery and alerts again after recurrence', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signvoice-watchdog-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({watchId: 'qa-backup', statusFile: 'status.json', stateFile: 'state.json', sinkFile: 'alerts.jsonl'}));
  const run = fixture => {
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(fixture));
    return spawnSync(process.execPath, [path.join(__dirname, 'backup-watchdog.cjs'), '--config', config, '--now', now], {encoding: 'utf8'});
  };
  assert.equal(run(fixtures.stale.snapshot).status, 1);
  assert.equal(run(fixtures.stale.snapshot).status, 1);
  let alerts = fs.readFileSync(path.join(dir, 'alerts.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(alerts.map(x => x.status), ['stale']);
  assert.equal(run(fixtures.fresh.snapshot).status, 0);
  assert.equal(run(fixtures.stale.snapshot).status, 1);
  alerts = fs.readFileSync(path.join(dir, 'alerts.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(alerts.map(x => x.status), ['stale', 'ok', 'stale']);
  fs.writeFileSync(path.join(dir, 'status.json'), '{broken');
  const result = spawnSync(process.execPath, [path.join(__dirname, 'backup-watchdog.cjs'), '--config', config, '--now', now], {encoding: 'utf8'});
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).status, 'unknown');
  fs.unlinkSync(path.join(dir, 'status.json'));
  const missing = spawnSync(process.execPath, [path.join(__dirname, 'backup-watchdog.cjs'), '--config', config, '--now', now], {encoding: 'utf8'});
  assert.equal(missing.status, 2);
  assert.equal(JSON.parse(missing.stdout).status, 'unknown');
});

test('sink failure does not acknowledge notification and errors do not expose input', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signvoice-watchdog-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({...fixtures.stale.snapshot, secret: 'must-not-appear'}));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({watchId: 'qa-backup', statusFile: 'status.json', stateFile: 'state.json', sinkFile: 'missing/alerts.jsonl'}));
  const result = spawnSync(process.execPath, [path.join(__dirname, 'backup-watchdog.cjs'), '--config', path.join(dir, 'config.json'), '--now', now], {encoding: 'utf8'});
  assert.equal(result.status, 2);
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), false);
  assert.doesNotMatch(result.stdout + result.stderr, /must-not-appear/);
});
