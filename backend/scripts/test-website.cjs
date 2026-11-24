const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { createServer } = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const testOrigin = 'http://localhost:3003';
const defaultWebsitePort = 3004;
const nextOrigin = port => `http://127.0.0.1:${port}`;

function testWebsitePort(args) {
  if (!args.length) return defaultWebsitePort;
  if (args.length === 1 && args[0] === '--flutter-web') return null;
  const match = args.length === 1 && /^--website-port=([1-9]\d{0,4})$/.exec(args[0]);
  const port = match && Number(match[1]);
  if (!port || port > 65535 || port === 3003 || port === 8002) {
    throw new Error('Use --flutter-web or --website-port=<port distinct from 3003 and 8002>.');
  }
  return port;
}

function fetchDocument(url) {
  return fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
}

async function nextHealthy(port) {
  const response = await fetchDocument(nextOrigin(port) + '/health');
  return response.ok && (await response.json().catch(() => null))?.status === 'ok';
}

function websiteEnvironment(apiPort, canonicalOrigin) {
  // Pass OS settings and explicit website settings only, never backend credentials.
  const systemEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA)$/i.test(key)));
  return { ...systemEnv, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
    API_INTERNAL_ORIGIN: nextOrigin(apiPort), WEBSITE_CANONICAL_ORIGIN: canonicalOrigin, WEBSITE_INDEXABLE: 'false' };
}

async function startTestWebsite(root, port) {
  const website = path.join(root, 'apps/website');
  if (!fs.existsSync(path.join(website, '.next/BUILD_ID'))) {
    throw new Error('Next production build is missing. Run the test launcher without -SkipBuild.');
  }
  const cli = require.resolve('next/dist/bin/next', { paths: [website] });
  // Check again after the build and also protect direct invocations of the launcher.
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', () => reject(new Error(`Next port ${port} is unavailable; existing processes were left running.`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
  const next = spawn(process.execPath, [cli, 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: website, windowsHide: true, stdio: 'inherit',
    env: websiteEnvironment(3003, testOrigin),
  });
  let spawnFailed = false;
  next.once('error', () => { spawnFailed = true; });
  const stop = () => { if (next.pid && next.exitCode === null && next.signalCode === null) next.kill(); };
  process.once('exit', stop);
  try {
    const deadline = Date.now() + 60_000;
    do {
      if (spawnFailed || next.exitCode !== null || next.signalCode !== null) break;
      if (await nextHealthy(port).catch(() => false)) return;
      await delay(250);
    } while (Date.now() < deadline);
    throw new Error('Test Next website is not ready. See .runtime/testing/backend logs.');
  } catch (error) {
    stop();
    process.removeListener('exit', stop);
    throw error;
  }
}

async function checkTestWebsite(root, port, origin = testOrigin) {
  if (port === null) {
    const response = await fetchDocument(origin + '/main.dart.js');
    assert.equal(response.status, 200);
    const digest = value => createHash('sha256').update(value).digest('hex');
    assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(fs.readFileSync(path.join(root, 'build/web/main.dart.js'))));
    return;
  }
  assert.ok(await nextHealthy(port), 'Test Next /health is not ready');
  const response = await fetchDocument(origin + '/dang-nhap');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /^text\/html\b/i);
  assert.match(response.headers.get('cache-control') || '', /\bno-store\b/i);
  assert.ok((await response.text()).includes('/_next/static/'), 'Test sign-in is not served by Next');
}

module.exports = { testOrigin, testWebsitePort, nextOrigin, startTestWebsite, checkTestWebsite };

if (require.main === module) {
  const [apiPort, canonicalOrigin] = process.argv.slice(2);
  process.stdout.write(JSON.stringify(websiteEnvironment(apiPort, canonicalOrigin)));
}
