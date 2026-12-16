const assert = require('node:assert/strict');
const { test } = require('node:test');
const { renderTestEnvironment } = require('./start-render-test.cjs');

const uri = 'mongodb+srv://u:fixture-secret@cluster-x.example.mongodb.net/signvoice_test';
const base = { DEPLOY_TARGET: 'render-test', MONGODB_URI: uri, PORT: '10000',
  RENDER_EXTERNAL_URL: 'https://signvoice-test.onrender.com' };

test('enables the separate AI proxy only for an explicit true opt-in', () => {
  assert.equal(renderTestEnvironment({...base, AI_PUBLIC_PROXY: 'true'}).values.AI_PUBLIC_PROXY, 'true');
  assert.equal(renderTestEnvironment({...base, AI_PUBLIC_PROXY: '1'}).values.AI_PUBLIC_PROXY, 'false');
});

test('derives one public origin and forces the cloud-test safety settings', () => {
  const { port, nextPort, publicOrigin, values } = renderTestEnvironment(base);
  assert.deepEqual([port, nextPort, publicOrigin], [10000, 3004, 'https://signvoice-test.onrender.com']);
  for (const key of ['PUBLIC_ORIGIN', 'WEB_ORIGIN', 'CORS_ALLOWED_ORIGINS', 'OAUTH_BACKEND_ORIGIN', 'OAUTH_FRONTEND_ORIGIN']) {
    assert.equal(values[key], publicOrigin, key);
  }
  assert.equal(values.NODE_ENV, 'test');
  assert.equal(values.AUTH_RATE_LIMIT_ENFORCE_IN_TEST, 'true');
  assert.equal(values.AI_PUBLIC_PROXY, 'false');
  assert.equal(values.SWAGGER_ENABLED, 'false');
  assert.equal(values.NEXT_PROXY_ORIGIN, 'http://127.0.0.1:3004');
  assert.equal(values.TRUST_PROXY, '1');
  assert.equal(values.SIGNVOICE_LOCAL_ATLAS, undefined, 'the Atlas flag is set only after the DNS check');
  assert.ok(!JSON.stringify(values).includes('fixture-secret'));
});

test('a custom domain wins; the onrender.com address stays only as an extra CORS origin', () => {
  const { publicOrigin, values } = renderTestEnvironment({ ...base, PUBLIC_ORIGIN: 'https://test.signvoice.id.vn/app/' });
  assert.equal(publicOrigin, 'https://test.signvoice.id.vn');
  assert.equal(values.CORS_ALLOWED_ORIGINS, 'https://test.signvoice.id.vn,https://signvoice-test.onrender.com');
  assert.equal(values.OAUTH_FRONTEND_ORIGIN, 'https://test.signvoice.id.vn');
  assert.equal(values.OAUTH_BACKEND_ORIGIN, 'https://test.signvoice.id.vn');
});

for (const [name, overrides, pattern] of [
  ['a missing target', { DEPLOY_TARGET: undefined }, /DEPLOY_TARGET/],
  ['another target', { DEPLOY_TARGET: 'production' }, /DEPLOY_TARGET/],
  ['an env file', { SIGNVOICE_ENV_FILE: '/app/backend/.env' }, /SIGNVOICE_ENV_FILE/],
  ['a missing URI', { MONGODB_URI: undefined }, /mongodb\+srv/],
  ['the main database', { MONGODB_URI: uri.replace('signvoice_test', 'signvoice') }, /signvoice_test/],
  ['a non-Atlas host', { MONGODB_URI: 'mongodb+srv://u:p@db.example.com/signvoice_test' }, /Atlas/],
  ['a TLS opt-out', { MONGODB_URI: `${uri}?tls=false` }, /tls/],
  ['an http origin', { RENDER_EXTERNAL_URL: 'http://signvoice-test.onrender.com' }, /https/],
  ['no origin', { RENDER_EXTERNAL_URL: undefined }, /https/],
  ['plain-http loopback without the local opt-in', { RENDER_EXTERNAL_URL: 'http://localhost:10000' }, /https/],
  ['a shared Next port', { NEXT_INTERNAL_PORT: '10000' }, /cổng/],
  ['an invalid port', { PORT: '99999' }, /cổng/],
]) {
  test(`rejects ${name}`, () => {
    const source = { ...base, ...overrides };
    for (const [key, value] of Object.entries(overrides)) if (value === undefined) delete source[key];
    assert.throws(() => renderTestEnvironment(source), error => {
      assert.match(error.message, pattern);
      assert.doesNotMatch(error.message, /fixture-secret|cluster-x/);
      return true;
    });
  });
}

test('allows plain-http loopback only with the explicit local opt-in', () => {
  const { publicOrigin } = renderTestEnvironment({ ...base, RENDER_EXTERNAL_URL: 'http://localhost:10000',
    RENDER_TEST_ALLOW_HTTP: 'true' });
  assert.equal(publicOrigin, 'http://localhost:10000');
});
