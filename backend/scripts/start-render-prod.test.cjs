const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const base = {
  DEPLOY_TARGET: 'render-prod', NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://fixture:fixture-password@cluster0.mkxvifd.mongodb.net/signvoice',
  PROD_ATLAS_CLUSTER_HOST: 'cluster0.mkxvifd.mongodb.net',
  JWT_ACCESS_SECRET: 'a'.repeat(48), JWT_REFRESH_SECRET: 'b'.repeat(48),
  SMTP_HOST: 'smtp.example.com', SMTP_USER: 'fixture@example.com', SMTP_PASS: 'fixture-smtp-secret',
  SMTP_FROM: 'fixture@example.com', PUBLIC_ORIGIN: 'https://signvoice.id.vn',
};

test('production launcher exists and accepts a fully fake production environment', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  const { port, nextPort, publicOrigin, values } = renderProdEnvironment(base);
  assert.deepEqual([port, nextPort, publicOrigin], [10000, 3004, base.PUBLIC_ORIGIN]);
  assert.equal(values.NODE_ENV, 'production');
  assert.equal(values.SWAGGER_ENABLED, 'false');
  assert.equal(values.AI_PUBLIC_PROXY, 'false');
  assert.equal(values.NEXT_PROXY_ORIGIN, 'http://127.0.0.1:3004');
  assert.equal(values.SESSION_CHAIN_CONTROL_DB, 'signvoice_prod_control');
  assert.equal(values.SESSION_CHAIN_MODE, 'compat');
  assert.equal(values.TRUST_PROXY, '1');
  assert.equal(values.AUTH_RATE_LIMIT_ENFORCE_IN_TEST, undefined);
  assert.equal(values.SIGNVOICE_LOCAL_ATLAS, undefined);
  assert.ok(!JSON.stringify(values).includes('fixture-password'));
  assert.deepEqual(base.NODE_ENV, 'production');
});

test('proxy admission settings default safely and preserve explicit production values', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  const keys = ['NEXT_PROXY_MAX_ACTIVE', 'NEXT_PROXY_QUEUE_WAIT_MS', 'NEXT_PROXY_QUEUE_MAX'];
  assert.deepEqual(keys.map(key => renderProdEnvironment(base).values[key]), ['4', '0', '0']);
  const overrides = { NEXT_PROXY_MAX_ACTIVE: '6', NEXT_PROXY_QUEUE_WAIT_MS: '10000', NEXT_PROXY_QUEUE_MAX: '32' };
  const { values } = renderProdEnvironment({ ...base, ...overrides });
  for (const key of keys) assert.equal(values[key], overrides[key]);
  for (const overrides of [
    { NEXT_PROXY_MAX_ACTIVE: '1', NEXT_PROXY_QUEUE_WAIT_MS: '0', NEXT_PROXY_QUEUE_MAX: '0' },
    { NEXT_PROXY_MAX_ACTIVE: '16', NEXT_PROXY_QUEUE_WAIT_MS: '30000', NEXT_PROXY_QUEUE_MAX: '128' },
  ]) assert.doesNotThrow(() => renderProdEnvironment({ ...base, ...overrides }));
});

test('production pauses guest grants by default and preserves an explicit operator override', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  assert.equal(renderProdEnvironment(base).values.GUEST_GRANTS_PAUSED, 'true');
  for (const value of ['true', 'false']) {
    assert.equal(renderProdEnvironment({ ...base, GUEST_GRANTS_PAUSED: value }).values.GUEST_GRANTS_PAUSED, value);
  }
});

for (const [key, invalid] of [
  ['NEXT_PROXY_MAX_ACTIVE', ['0', '17', '1.5', '4x', '', 'Infinity']],
  ['NEXT_PROXY_QUEUE_WAIT_MS', ['-1', '30001', '1.5', '', 'NaN']],
  ['NEXT_PROXY_QUEUE_MAX', ['-1', '129', '1.5', '', 'NaN']],
]) {
  test(`rejects invalid ${key}`, () => {
    const { renderProdEnvironment } = require('./start-render-prod.cjs');
    for (const value of invalid) assert.throws(() => renderProdEnvironment({ ...base, [key]: value }), new RegExp(key));
  });
}

for (const key of ['MONGODB_URI', 'PROD_ATLAS_CLUSTER_HOST', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET',
  'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'PUBLIC_ORIGIN']) {
  test(`rejects missing ${key} by name without exposing credentials`, () => {
    const { renderProdEnvironment } = require('./start-render-prod.cjs');
    assert.throws(() => renderProdEnvironment({ ...base, [key]: '' }), error => {
      assert.ok(error.message.includes(key));
      assert.doesNotMatch(error.message, /fixture-password|fixture-smtp-secret|cluster-prod/);
      return true;
    });
  });
}

for (const [label, overrides, pattern] of [
  ['wrong target', { DEPLOY_TARGET: 'render-test' }, /DEPLOY_TARGET/],
  ['wrong mode', { NODE_ENV: 'test' }, /NODE_ENV/],
  ['env file', { SIGNVOICE_ENV_FILE: 'fixture' }, /SIGNVOICE_ENV_FILE/],
  ['local Atlas bypass', { SIGNVOICE_LOCAL_ATLAS: 'true' }, /SIGNVOICE_LOCAL_ATLAS/],
  ['test rate flag', { AUTH_RATE_LIMIT_ENFORCE_IN_TEST: 'true' }, /AUTH_RATE_LIMIT/],
  ['test database', { MONGODB_URI: base.MONGODB_URI.replace('/signvoice', '/signvoice_test') }, /MONGODB_URI/],
  ['encoded test database', { MONGODB_URI: base.MONGODB_URI.replace('/signvoice', '/signvoice%5ftest') }, /MONGODB_URI/],
  ['test database suffix', { MONGODB_URI: base.MONGODB_URI.replace('/signvoice', '/signvoice_test_fixture') }, /MONGODB_URI/],
  ['unapproved DB', { MONGODB_URI: base.MONGODB_URI.replace('/signvoice', '/other_live') }, /MONGODB_URI/],
  ['repinned test cluster', { MONGODB_URI: base.MONGODB_URI.replace('mkxvifd', 'nxr34vk'), PROD_ATLAS_CLUSTER_HOST: 'cluster0.nxr34vk.mongodb.net' }, /PROD_ATLAS_CLUSTER_HOST/],
  ['unapproved origin', { PUBLIC_ORIGIN: 'https://other.example.com' }, /PUBLIC_ORIGIN/],
  ['unapproved CORS', { CORS_ALLOWED_ORIGINS: 'https://other.example.com' }, /CORS_ALLOWED_ORIGINS/],
  ['different cluster', { PROD_ATLAS_CLUSTER_HOST: 'other.example.mongodb.net' }, /PROD_ATLAS_CLUSTER_HOST/],
  ['known test cluster', { TEST_ATLAS_CLUSTER_HOST: base.PROD_ATLAS_CLUSTER_HOST }, /TEST_ATLAS_CLUSTER_HOST/],
  ['TLS disabled', { MONGODB_URI: base.MONGODB_URI + '?tls=false' }, /MONGODB_URI/],
  ['database override', { MONGODB_URI: base.MONGODB_URI + '?dbName=signvoice_test' }, /MONGODB_URI/],
  ['non Atlas', { MONGODB_URI: 'mongodb://127.0.0.1/signvoice' }, /MONGODB_URI/],
  ['weak JWT', { JWT_ACCESS_SECRET: 'short' }, /JWT_ACCESS_SECRET/],
  ['same JWTs', { JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET }, /JWT_REFRESH_SECRET/],
  ['http origin', { PUBLIC_ORIGIN: 'http://signvoice.example.com' }, /PUBLIC_ORIGIN/],
  ['origin credentials', { PUBLIC_ORIGIN: 'https://user:secret@example.com' }, /PUBLIC_ORIGIN/],
  ['origin path', { PUBLIC_ORIGIN: base.PUBLIC_ORIGIN + '/app' }, /PUBLIC_ORIGIN/],
  ['http CORS', { CORS_ALLOWED_ORIGINS: 'http://localhost:3000' }, /CORS_ALLOWED_ORIGINS/],
  ['wildcard CORS', { CORS_ALLOWED_ORIGINS: 'https://*.example.com' }, /CORS_ALLOWED_ORIGINS/],
  ['different OAuth site', { OAUTH_FRONTEND_ORIGIN: 'https://other.example.com' }, /OAUTH_FRONTEND_ORIGIN/],
  ['http web origin', { WEB_ORIGIN: 'http://localhost:3000' }, /WEB_ORIGIN/],
  ['http password reset', { PASSWORD_RESET_ORIGIN: 'http://localhost:3000' }, /PASSWORD_RESET_ORIGIN/],
  ['bad Google callback', { GOOGLE_CALLBACK_URL: base.PUBLIC_ORIGIN + '/wrong' }, /GOOGLE_CALLBACK_URL/],
  ['partial Google', { GOOGLE_CLIENT_ID: 'fixture' }, /GOOGLE_CLIENT_SECRET/],
  ['partial Facebook', { FACEBOOK_APP_ID: 'fixture' }, /FACEBOOK_APP_SECRET/],
  ['unsafe proxy', { TRUST_PROXY: 'true' }, /TRUST_PROXY/],
  ['same ports', { PORT: '3004' }, /PORT/],
  ['bad port', { PORT: '65536' }, /PORT/],
  ['test control', { SESSION_CHAIN_CONTROL_DB: 'signvoice_test_control' }, /SESSION_CHAIN_CONTROL_DB/],
  ['same control', { SESSION_CHAIN_CONTROL_DB: 'signvoice' }, /SESSION_CHAIN_CONTROL_DB/],
  ['unknown chain mode', { SESSION_CHAIN_MODE: 'off' }, /SESSION_CHAIN_MODE/],
  ['incomplete enforcement', { SESSION_CHAIN_MODE: 'enforcement' }, /SESSION_CHAIN_TRANSITION_ID/],
  ['weak admin', { ADMIN_EMAIL: 'fixture@example.com', ADMIN_PASSWORD: 'admin' }, /ADMIN_PASSWORD/],
]) {
  test(`rejects ${label}`, () => {
    const { renderProdEnvironment } = require('./start-render-prod.cjs');
    assert.throws(() => renderProdEnvironment({ ...base, ...overrides }), error => {
      assert.match(error.message, pattern);
      assert.doesNotMatch(error.message, /fixture-password|fixture-smtp-secret|cluster-prod/);
      return true;
    });
  });
}

test('preserves explicit production origins and session policy', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  const { values } = renderProdEnvironment({ ...base, CORS_ALLOWED_ORIGINS: `${base.PUBLIC_ORIGIN},https://www.signvoice.id.vn`,
    SESSION_CHAIN_CONTROL_DB: 'production_control', SESSION_CHAIN_CONTROL_COLLECTION: 'policy',
    GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture-secret',
    GOOGLE_CALLBACK_URL: `${base.PUBLIC_ORIGIN}/api/v1/auth/oauth/google/callback` });
  assert.equal(values.CORS_ALLOWED_ORIGINS, `${base.PUBLIC_ORIGIN},https://www.signvoice.id.vn`);
  assert.equal(values.SESSION_CHAIN_CONTROL_DB, 'production_control');
  assert.equal(values.SESSION_CHAIN_CONTROL_COLLECTION, 'policy');
});

const brevo = { ...base, MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fixture-brevo-secret',
  MAIL_FROM_EMAIL: 'no-reply@signvoice.id.vn', MAIL_FROM_NAME: 'SignVoice' };
for (const key of Object.keys(brevo).filter(key => key.startsWith('SMTP_'))) delete brevo[key];

const noMail = { ...base, MAIL_PROVIDER: 'none' };
for (const key of Object.keys(noMail).filter(key => key.startsWith('SMTP_'))) delete noMail[key];

test('disabled production mail needs no mail credentials and still requires PUBLIC_ORIGIN', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  assert.doesNotThrow(() => renderProdEnvironment(noMail));
  assert.doesNotThrow(() => renderProdEnvironment({ ...noMail, SMTP_PORT: 'invalid', SMTP_SECURE: 'invalid' }));
  assert.throws(() => renderProdEnvironment({ ...noMail, PUBLIC_ORIGIN: '' }), /PUBLIC_ORIGIN/);
});

for (const key of ['SESSION_CHAIN_TRANSITION_ID', 'SESSION_CHAIN_POLICY_VERSION', 'SESSION_CHAIN_DIGEST',
  'SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS']) {
  test(`disabled mail does not bypass enforcement requirement ${key}`, () => {
    const { renderProdEnvironment } = require('./start-render-prod.cjs');
    const source = { ...noMail, SESSION_CHAIN_MODE: 'enforcement',
      SESSION_CHAIN_TRANSITION_ID: 'fixture-transition', SESSION_CHAIN_POLICY_VERSION: '1',
      SESSION_CHAIN_DIGEST: 'c'.repeat(64), SESSION_CHAIN_WINDOW_MS: '60000', SESSION_CHAIN_CLOCK_BUDGET_MS: '1000' };
    assert.doesNotThrow(() => renderProdEnvironment(source));
    assert.throws(() => renderProdEnvironment({ ...source, [key]: undefined }), new RegExp(key));
  });
}

test('production Blueprint starts without optional mail, admin or enforcement inputs', () => {
  const { readFileSync } = require('node:fs');
  const { parse } = require('yaml');
  const blueprint = parse(readFileSync(path.resolve(__dirname, '../../render.prod.yaml'), 'utf8'));
  const vars = blueprint.services[0].envVars;
  assert.equal(vars.find(variable => variable.key === 'MAIL_PROVIDER').value, 'none');
  for (const key of ['BREVO_API_KEY', 'MAIL_FROM_EMAIL', 'ADMIN_EMAIL', 'ADMIN_PASSWORD',
    'SESSION_CHAIN_TRANSITION_ID', 'SESSION_CHAIN_POLICY_VERSION', 'SESSION_CHAIN_DIGEST',
    'SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS']) {
    assert.ok(!vars.some(variable => variable.key === key), `${key} must not force a Blueprint creation prompt`);
  }
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  const source = { ...noMail };
  for (const variable of vars) if (variable.value !== undefined) source[variable.key] = String(variable.value);
  const { values } = renderProdEnvironment(source);
  assert.equal(values.SESSION_CHAIN_MODE, 'compat');
  assert.equal(values.NEXT_PROXY_MAX_ACTIVE, '6');
  assert.equal(values.NEXT_PROXY_QUEUE_WAIT_MS, '10000');
  assert.equal(values.NEXT_PROXY_QUEUE_MAX, '32');
});

test('Brevo production requires no SMTP settings', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  assert.doesNotThrow(() => renderProdEnvironment(brevo));
  assert.doesNotThrow(() => renderProdEnvironment({ ...brevo, MAIL_FROM_EMAIL: '', SMTP_FROM: 'SignVoice <sender@signvoice.id.vn>' }));
  assert.doesNotThrow(() => renderProdEnvironment({ ...brevo, SMTP_PORT: 'invalid', SMTP_SECURE: 'invalid' }));
});

for (const [overrides, pattern] of [
  [{ BREVO_API_KEY: '' }, /BREVO_API_KEY/],
  [{ BREVO_API_KEY: '   ' }, /BREVO_API_KEY/],
  [{ MAIL_FROM_EMAIL: '' }, /MAIL_FROM_EMAIL/],
  [{ MAIL_FROM_EMAIL: 'bad-sender' }, /MAIL_FROM_EMAIL/],
  [{ MAIL_PROVIDER: 'other' }, /MAIL_PROVIDER/],
]) {
  test(`Brevo production rejects invalid ${Object.keys(overrides)[0]}`, () => {
    const { renderProdEnvironment } = require('./start-render-prod.cjs');
    assert.throws(() => renderProdEnvironment({ ...brevo, ...overrides }), pattern);
  });
}

test('production console redacts the Brevo API key', () => {
  const { redactProductionConsole } = require('./start-render-prod.cjs');
  const methods = ['log', 'info', 'warn', 'error', 'debug'];
  const originals = Object.fromEntries(methods.map(method => [method, console[method]]));
  const messages = [];
  try {
    for (const method of methods) console[method] = message => messages.push(message);
    redactProductionConsole(brevo);
    for (const method of methods) console[method]('%s', brevo.BREVO_API_KEY);
  } finally { Object.assign(console, originals); }
  assert.equal(messages.length, 5);
  for (const message of messages) assert.ok(!message.includes(brevo.BREVO_API_KEY));
});

test('accepts a complete enforcement policy without replacing its control namespace', () => {
  const { renderProdEnvironment } = require('./start-render-prod.cjs');
  const { values } = renderProdEnvironment({ ...base, SESSION_CHAIN_MODE: 'enforcement',
    SESSION_CHAIN_CONTROL_DB: 'existing_production_control', SESSION_CHAIN_TRANSITION_ID: 'fixture-transition',
    SESSION_CHAIN_POLICY_VERSION: '1', SESSION_CHAIN_DIGEST: 'c'.repeat(64),
    SESSION_CHAIN_WINDOW_MS: '60000', SESSION_CHAIN_CLOCK_BUDGET_MS: '1000' });
  assert.equal(values.SESSION_CHAIN_MODE, 'enforcement');
  assert.equal(values.SESSION_CHAIN_CONTROL_DB, 'existing_production_control');
});

test('redacts URI and production credentials from console output', () => {
  const { redactProductionConsole } = require('./start-render-prod.cjs');
  const methods = ['log', 'info', 'warn', 'error', 'debug'];
  const originals = Object.fromEntries(methods.map(method => [method, console[method]]));
  const messages = [];
  try {
    for (const method of methods) console[method] = message => messages.push(message);
    redactProductionConsole(base);
    for (const method of methods) console[method]('%s %s %s', base.MONGODB_URI, base.JWT_ACCESS_SECRET, base.SMTP_PASS);
  } finally { Object.assign(console, originals); }
  assert.equal(messages.length, 5);
  for (const message of messages) {
    assert.doesNotMatch(message, /fixture-password|fixture-smtp-secret|mongodb\+srv:/);
    assert.ok(!message.includes(base.JWT_ACCESS_SECRET));
  }
});

test('backend config admits guarded Render production ingress and retains ordinary production loopback', () => {
  const system = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA)$/i.test(key)));
  const run = overrides => spawnSync(process.execPath, ['--require', 'tsx/cjs', '-e',
    "const {env,validateEnv}=require('./src/config/env.ts');validateEnv();process.stdout.write(env.LISTEN_HOST)"], {
    cwd: path.resolve(__dirname, '..'), env: { ...system, ...base, CORS_ALLOWED_ORIGINS: base.PUBLIC_ORIGIN, ...overrides }, encoding: 'utf8',
  });
  const cloud = run({});
  assert.equal(cloud.status, 0, cloud.stderr);
  assert.equal(cloud.stdout, '0.0.0.0');
  const cloudBrevo = run({ ...brevo,
    ...Object.fromEntries(Object.keys(base).filter(key => key.startsWith('SMTP_')).map(key => [key, undefined])) });
  assert.equal(cloudBrevo.status, 0, cloudBrevo.stderr);
  assert.equal(cloudBrevo.stdout, '0.0.0.0');
  const cloudNone = run({ ...noMail,
    ...Object.fromEntries(Object.keys(base).filter(key => key.startsWith('SMTP_')).map(key => [key, undefined])) });
  assert.equal(cloudNone.status, 0, cloudNone.stderr);
  assert.equal(cloudNone.stdout, '0.0.0.0');
  const local = run({ DEPLOY_TARGET: undefined });
  assert.equal(local.status, 0, local.stderr);
  assert.equal(local.stdout, '127.0.0.1');
  for (const overrides of [{ PROD_ATLAS_CLUSTER_HOST: 'other.example.mongodb.net' },
    { MONGODB_URI: base.MONGODB_URI.replace('/signvoice', '/signvoice_test') }]) {
    assert.notEqual(run(overrides).status, 0);
  }
});

 test('direct config invocation applies the same safe defaults as the production launcher', () => {
  const system = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA)$/i.test(key)));
  const result = spawnSync(process.execPath, ['--require', 'tsx/cjs', '-e',
    "const {env,validateEnv}=require('./src/config/env.ts');validateEnv();process.stdout.write(JSON.stringify({cors:env.CORS_ALLOWED_ORIGINS,web:env.WEB_ORIGIN,ai:process.env.AI_PUBLIC_PROXY,swagger:env.SWAGGER_ENABLED,proxy:env.NEXT_PROXY_ORIGIN}))"], {
    cwd: path.resolve(__dirname, '..'), env: {...system, ...base, AI_PUBLIC_PROXY:'true', SWAGGER_ENABLED:'true'}, encoding:'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {cors:['https://signvoice.id.vn','https://signvoice.id.vn'],web:'https://signvoice.id.vn',ai:'false',swagger:false,proxy:'http://127.0.0.1:3004'});
});
