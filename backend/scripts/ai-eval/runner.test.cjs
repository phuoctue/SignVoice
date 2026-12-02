const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {spawn} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const cases = require('./cases.json');
const {options} = require('./index.cjs');
const run = (args, env) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(__dirname, 'index.cjs'), ...args], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let output = '';
  child.stdout.on('data', data => {output += data;});
  child.stderr.on('data', data => {output += data;});
  child.once('error', reject);
  child.once('exit', code => resolve({code, output}));
});
const safeEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  ['SYSTEMROOT', 'WINDIR', 'PATH', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA'].includes(key.toUpperCase())));
test('rejects invalid CLI options', () => {
  assert.throws(() => options(['--mode', 'cloud']));
  assert.throws(() => options(['--out']));
});
test('auto stub and unavailable required real model are explicitly unverified', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ai-eval-test-'));
  try {
    for (const mode of ['auto', 'real']) {
      const result = await run(['--mode', mode, '--out', dir], safeEnv());
      assert.equal(result.code, mode === 'real' ? 1 : 0);
      const report = JSON.parse(readFileSync(path.join(dir, 'report.json')));
      assert.equal(report.realModelQuality, 'UNVERIFIED');
      assert.equal(report.summary.generated, 0);
      assert.equal(report.rows.length, 40);
    }
  } finally {rmSync(dir, {recursive: true, force: true});}
});
test('synthetic HTTP fixture exercises the shared provider for all 40 cases (not real-model evidence)', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ai-eval-test-'));
  let requests = 0;
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/v1/models') return res.end(JSON.stringify({data: [{id: 'fixture'}]}));
    let body = '';
    req.on('data', chunk => {body += chunk;});
    req.on('end', () => {
      requests++;
      const sent = JSON.parse(body);
      assert.equal(sent.messages[0].role, 'system');
      assert.ok(!body.includes('learner@example.test'));
      const data = JSON.parse(sent.messages.at(-1).content);
      const reference = cases.find(c => c.scoreReason === data.scoreReason).reference;
      res.end(JSON.stringify({choices: [{finish_reason: 'stop', message: {content: reference}}]}));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const env = {...safeEnv(), SIGNVOICE_LM_STUDIO_URL: `http://127.0.0.1:${server.address().port}/v1`};
    const result = await run(['--mode', 'real', '--out', dir], env);
    assert.equal(result.code, 0, result.output);
    const report = JSON.parse(readFileSync(path.join(dir, 'report.json')));
    assert.equal(report.summary.generated, 40);
    assert.equal(report.summary.rawAutomaticPass, 40);
    assert.equal(requests, 40);
    assert.equal(report.realModelQuality, 'PENDING_HUMAN_REVIEW');
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, {recursive: true, force: true});
  }
});
