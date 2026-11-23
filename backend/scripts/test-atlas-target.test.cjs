const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const dns = require('node:dns');
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { readTestAtlasConfig, atlasConnectionError, formatTestAtlasError } = require('./test-atlas-target.cjs');

const host = 'cluster-x.example.mongodb.net';
const valid = `mongodb+srv://u:fixture-secret@${host}/signvoice_test`;

for (const [label, codes, override, expectedServers] of [
  ['keeps working local DNS', [], undefined, null],
  ['retries a refused lookup', ['ECONNREFUSED'], undefined, ['1.1.1.1', '8.8.8.8']],
  ['uses the configured resolvers', ['ETIMEOUT'], ' 9.9.9.9, 149.112.112.112 ', ['9.9.9.9', '149.112.112.112']],
  ['reports both DNS failures safely', ['ENOTFOUND', 'ESERVFAIL'], undefined, ['1.1.1.1', '8.8.8.8']],
  ['reports a non-retryable DNS failure', ['ENODATA'], undefined, null],
]) {
  test(label, async t => {
    const { ensureSrvResolvable } = require('./test-dns-fallback.cjs');
    const previousOverride = process.env.TEST_DNS_SERVERS;
    if (override === undefined) delete process.env.TEST_DNS_SERVERS;
    else process.env.TEST_DNS_SERVERS = override;
    t.after(() => {
      if (previousOverride === undefined) delete process.env.TEST_DNS_SERVERS;
      else process.env.TEST_DNS_SERVERS = previousOverride;
    });

    let attempt = 0;
    const resolveSrv = t.mock.method(dns.promises.Resolver.prototype, 'resolveSrv', async () => {
      const code = codes[attempt++];
      if (code) throw Object.assign(new Error(valid), { code });
      return [{ name: 'sample-node.example', port: 27017 }];
    });
    t.mock.method(dns, 'getServers', () => ['127.0.0.1']);
    const probeServers = t.mock.method(dns.promises.Resolver.prototype, 'setServers', () => {});
    const setServers = t.mock.method(dns, 'setServers', () => {});
    const log = t.mock.method(console, 'log', () => {});
    if (codes.length === 2 || codes[0] === 'ENODATA') {
      await assert.rejects(ensureSrvResolvable(host), error => {
        assert.match(error.message, /DNS SRV.*WARP\/VPN/);
        for (const code of codes) assert.ok(error.message.includes(code));
        assert.doesNotMatch(error.message, /fixture-secret|mongodb\.net|mongodb\+srv:\/\//);
        assert.equal(error.cause, undefined);
        return true;
      });
      assert.equal(log.mock.callCount(), 0);
    } else {
      await ensureSrvResolvable(host);
      const notices = log.mock.calls.map(call => call.arguments);
      assert.deepEqual(notices, expectedServers
        ? [['DNS cục bộ chặn truy vấn SRV; dùng DNS công cộng cho kết nối Atlas']]
        : []);
    }
    assert.deepEqual(resolveSrv.mock.calls.map(call => call.arguments),
      Array.from({ length: expectedServers ? 2 : 1 }, () => [`_mongodb._tcp.${host}`]));
    assert.deepEqual(probeServers.mock.calls.map(call => call.arguments),
      expectedServers ? [[['127.0.0.1']], [expectedServers]] : [[['127.0.0.1']]]);
    assert.deepEqual(setServers.mock.calls.map(call => call.arguments),
      expectedServers ? [[expectedServers]] : []);
  });
}

function writeFixture(t, uri, protectedConfig = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'signvoice-atlas-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, value] of Object.entries({ '.env.test': uri, ...protectedConfig })) {
    writeFileSync(path.join(root, file), `MONGODB_URI=${value}\n`);
  }
  return root;
}

const readFixture = (t, uri, protectedConfig) => readTestAtlasConfig(writeFixture(t, uri, protectedConfig));

test('accepts a single Atlas SRV host with the exact database', t => {
  assert.equal(readFixture(t, valid, { '.env': 'mongodb://127.0.0.1/signvoice' }).MONGODB_URI, valid);
});

for (const [name, uri, reason] of [
  ['local MongoDB', 'mongodb://u:fixture-secret@127.0.0.1:27017/signvoice_test', /loopback/],
  ['loopback SRV', 'mongodb+srv://u:fixture-secret@localhost/signvoice_test', /loopback/],
  ['IPv6 loopback', 'mongodb://[::1]:27017/signvoice_test', /loopback/],
  ['IPv6-mapped loopback', 'mongodb://[::ffff:127.0.0.1]:27017/signvoice_test', /loopback/],
  ['a different database', valid.replace('signvoice_test', 'signvoice'), /signvoice_test/],
  ['a missing database', valid.replace('/signvoice_test', ''), /signvoice_test/],
  ['a standard connection string', valid.replace('+srv', ''), /mongodb\+srv/],
  ['multiple hosts', valid.replace(host, `${host},other.example.mongodb.net`), /một host/],
  ['a non-Atlas SRV host', valid.replace(host, 'example.invalid'), /Atlas/],
  ['an invalid escaped password', valid.replace('fixture-secret', '%ZZfixture-secret'), /MONGODB_URI/],
]) {
  test(`rejects ${name} without disclosing the test URI`, t => {
    assert.throws(() => readFixture(t, uri), error =>
      reason.test(error.message) && !error.message.includes('fixture-secret') && !error.message.includes(host));
  });
}

test('accepts only the supported Atlas query options, regardless of key casing or encoding', t => {
  const uri = `${valid}?RetryWrites=true&W=majority&app%4Eame=fixture&authSource=%61dmin&` +
    'maxPoolSize=10&readPreference=primary&wtimeoutMS=1000&serverSelectionTimeoutMS=8000';
  assert.ok(readFixture(t, uri).MONGODB_URI === uri);
});

for (const [key, value, reportedKey = key] of [
  ['tlsInsecure', 'true'],
  ['tlsAllowInvalidCertificates', 'true'],
  ['tlsAllowInvalidHostnames', 'true'],
  ['tls', 'false'],
  ['ssl', 'false'],
  ['srvServiceName', 'fixture-option-value'],
  ['authMechanism', 'SCRAM-SHA-256'],
  ['directConnection', 'true'],
  ['replicaSet', 'fixture-option-value'],
  ['PrOxYhOsT', 'fixture-option-value'],
  ['proxyPort', '12345'],
  ['proxyUsername', 'fixture-option-value'],
  ['proxyPassword', 'fixture-option-value'],
  ['proxyOther', 'fixture-option-value'],
  ['authSource', 'fixture-option-value'],
  ['authSource', 'ADMIN'],
  ['retryWrites', 'true&retryWrites=false'],
  ['retryWrites', 'true&ReTrYwRiTeS=false', 'ReTrYwRiTeS'],
  ['w', 'majority&%77=1', 'w'],
  ['%74lsInsecure', 'true', 'tlsInsecure'],
]) {
  test(`rejects Atlas option ${key} and reports only its name`, t => {
    const uri = `${valid}?${key}=${value}`;
    assert.throws(() => readFixture(t, uri), error =>
      error.message.includes(reportedKey) &&
      !error.message.includes(value) &&
      !error.message.includes('fixture-secret') &&
      !error.message.includes(host));
  });
}

test('redacts MongoDB URIs, credentials and Atlas hosts while keeping the error type and context', () => {
  const password = ['fixture', 'pass word!'].join('@');
  const encodedPassword = encodeURIComponent(password);
  const uri = valid.replace('fixture-secret', encodedPassword);
  const shard = host.replace('cluster-x', 'cluster-x-shard-00-01');
  const standaloneUri = 'mongodb:' + '//sample@separate.invalid/db';
  const message = formatTestAtlasError({
    name: 'MongoServerSelectionError',
    message: `DNS validation failed for ${host.toUpperCase()}. and ${shard}:27017. ` +
      `Tried ${uri} and ${standaloneUri}. Input (${password}, ${encodedPassword}); password: "separate fixture".`,
  }, uri);
  assert.match(message, /^MongoServerSelectionError: DNS validation failed/);
  for (const secret of [password, encodedPassword, host, shard, 'separate.invalid', 'separate fixture']) {
    assert.ok(!message.toLowerCase().includes(secret.toLowerCase()), 'A sample secret or host was exposed.');
  }
  assert.doesNotMatch(message, /mongodb(?:\+srv)?:\/\//i);
});

for (const script of ['test-atlas-target.cjs', 'start-test-server.cjs', 'prepare-test-data.cjs', 'check-test-environment.cjs']) {
  test(`${script} refuses a loopback config before startup`, t => {
    const root = writeFixture(t, 'mongodb://u:fixture-secret@localhost/signvoice_test');
    const scripts = path.join(root, 'scripts');
    mkdirSync(scripts);
    for (const file of new Set(['test-atlas-target.cjs', 'test-dns-fallback.cjs', 'test-website.cjs', script])) {
      copyFileSync(path.join(__dirname, file), path.join(scripts, file));
    }
    const result = spawnSync(process.execPath, [path.join(scripts, script)], {
      env: { ...process.env, NODE_PATH: path.resolve(__dirname, '../node_modules') },
      encoding: 'utf8', timeout: 10000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /loopback/);
    assert.doesNotMatch(result.stdout + result.stderr, /fixture-secret|mongodb:\/\//);
  });
}

for (const [file, uri] of [
  ['.env', `mongodb+srv://u:main-fixture-secret@${host.toUpperCase()}./signvoice`],
  ['.env.production.local', 'mongodb://u:main-fixture-secret@cluster-x-shard-00-00.example.mongodb.net:27017,cluster-x-shard-00-01.example.mongodb.net:27017/signvoice'],
]) {
  test(`rejects the same Atlas cluster in ${file}`, t => {
    assert.throws(() => readFixture(t, valid, { [file]: uri }), error =>
      error.message.includes(file) && /trùng/.test(error.message) &&
      !error.message.includes('main-fixture-secret') && !error.message.includes(host));
  });
}

for (const [error, hint] of [
  [{ code: 8000, message: 'bad auth fixture-secret' }, /mật khẩu/],
  [{ code: 'ENETUNREACH', message: 'fixture-secret' }, /Internet/],
  [{ code: 'ENOTFOUND', message: 'fixture-secret' }, /DNS/],
  [{ name: 'MongoServerSelectionError', message: 'fixture-secret' }, /quá thời hạn.*Database & Network Access > IP Access List/],
]) {
  test(`reports ${error.code ?? error.name} with a safe hint`, () => {
    const message = atlasConnectionError(error);
    assert.match(message, hint);
    assert.doesNotMatch(message, /fixture-secret/);
  });
}
