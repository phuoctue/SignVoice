const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, mkdir, rm, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { testWebsitePort, startTestWebsite, checkTestWebsite } = require('./test-website.cjs');

async function serve(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return server.address().port;
}

test('the test website defaults to a separate port and supports explicit Flutter fallback', () => {
  assert.equal(testWebsitePort([]), 3004);
  assert.equal(testWebsitePort(['--website-port=3104']), 3104);
  assert.equal(testWebsitePort(['--flutter-web']), null);
  for (const port of ['0', '3003', '8002', '65536', '127.0.0.1:3104']) {
    assert.throws(() => testWebsitePort([`--website-port=${port}`]), /distinct/);
  }
  assert.throws(() => testWebsitePort(['--flutter-web', '--website-port=3104']), /distinct/);
});

test('the Public launcher gets the shared production environment with only its explicit origins', () => {
  const result = spawnSync(process.execPath, [require.resolve('./test-website.cjs'),
    '3101', 'https://fixture.conveyor.cloud'], {
    encoding: 'utf8',
    env: { ...process.env, MONGODB_URI: 'fixture-uri', JWT_ACCESS_SECRET: 'fixture-jwt',
      SMTP_PASSWORD: 'fixture-smtp', SIGNVOICE_ENV_FILE: 'fixture-file', NODE_OPTIONS: '--trace-warnings',
      WEBSITE_INDEXABLE: 'true', API_INTERNAL_ORIGIN: 'https://example.invalid' },
  });
  assert.equal(result.status, 0, result.stderr);
  const env = JSON.parse(result.stdout);
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(env.API_INTERNAL_ORIGIN, 'http://127.0.0.1:3101');
  assert.equal(env.WEBSITE_CANONICAL_ORIGIN, 'https://fixture.conveyor.cloud');
  assert.equal(env.WEBSITE_INDEXABLE, 'false');
  for (const key of ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'SMTP_PASSWORD', 'SIGNVOICE_ENV_FILE', 'NODE_OPTIONS']) {
    assert.equal(env[key], undefined);
  }
});

test('the Next check requires direct health and the proxied Next sign-in document', async t => {
  const requests = [];
  const websitePort = await serve(t, (req, res) => {
    requests.push(['next', req.url]);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: 'ok' }));
  });
  let signIn = '<script src="/_next/static/chunks/sign-in.js"></script>';
  const ingressPort = await serve(t, (req, res) => {
    requests.push(['ingress', req.url]);
    res.setHeader('content-type', 'text/html');
    res.setHeader('cache-control', 'no-store');
    res.end(signIn);
  });
  const ingress = `http://127.0.0.1:${ingressPort}`;
  await checkTestWebsite('', websitePort, ingress);
  assert.deepEqual(requests, [['next', '/health'], ['ingress', '/dang-nhap']]);
  signIn = '<script src="/main.dart.js"></script>';
  await assert.rejects(checkTestWebsite('', websitePort, ingress), /not served by Next/);
});

test('the Flutter fallback checks the actual JavaScript build digest', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'signvoice-test-website-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const flutter = path.join(root, 'build/web');
  await mkdir(flutter, { recursive: true });
  await writeFile(path.join(flutter, 'main.dart.js'), 'flutter fixture');
  const port = await serve(t, (req, res) => {
    assert.equal(req.url, '/main.dart.js');
    res.end('flutter fixture');
  });
  await checkTestWebsite(root, null, `http://127.0.0.1:${port}`);
});

test('startup rejects an occupied port and gives the Next child only the loopback settings', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'signvoice-test-next-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const build = path.join(root, 'apps/website/.next');
  const cli = path.join(root, 'node_modules/next/dist/bin');
  await mkdir(build, { recursive: true });
  await mkdir(cli, { recursive: true });
  await writeFile(path.join(build, 'BUILD_ID'), 'fixture');
  await writeFile(path.join(cli, 'next.js'), `
const assert = require('node:assert/strict');
assert.deepEqual(process.argv.slice(2, 6), ['start', '--hostname', '127.0.0.1', '--port']);
assert.equal(process.env.NODE_ENV, 'production');
assert.equal(process.env.API_INTERNAL_ORIGIN, 'http://127.0.0.1:3003');
assert.equal(process.env.WEBSITE_INDEXABLE, 'false');
for (const key of ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'SIGNVOICE_ENV_FILE']) assert.equal(process.env[key], undefined);
const server = require('node:http').createServer((req, res) => {
  assert.equal(req.url, '/health');
  res.end('{"status":"ok"}');
});
server.listen(Number(process.argv[6]), '127.0.0.1');
setTimeout(() => server.close(), 5000).unref();
`);
  const occupied = await serve(t, (_, res) => res.end('still running'));
  await assert.rejects(startTestWebsite(root, occupied), /port .* is unavailable/);
  assert.equal(await (await fetch(`http://127.0.0.1:${occupied}`)).text(), 'still running');
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const available = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['-e', `
    require(process.argv[1]).startTestWebsite(process.argv[2], Number(process.argv[3]))
      .then(() => process.exit(0), () => process.exit(1));
  `, require.resolve('./test-website.cjs'), root, String(available)], {
    env: { ...process.env, MONGODB_URI: 'fixture-uri', JWT_ACCESS_SECRET: 'fixture-key', SIGNVOICE_ENV_FILE: 'fixture-file' },
    stdio: 'ignore', windowsHide: true,
  });
  assert.equal((await once(child, 'exit'))[0], 0);
});
