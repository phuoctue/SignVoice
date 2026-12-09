// Render production: one public API listener, Next standalone on loopback, no AI service.
const path = require('node:path');
const util = require('node:util');
const { isIP } = require('node:net');
const { mongo } = require('mongoose');
const { redactConsole, formatTestAtlasError } = require('./test-atlas-target.cjs');
const { ensureSrvResolvable } = require('./test-dns-fallback.cjs');
const { nextOrigin, startWebsite } = require('./test-website.cjs');

const root = path.resolve(__dirname, '../..');
const fail = (key, detail) => { throw new Error(`${key}: ${detail}`); };
const normalizeHost = host => host.trim().toLowerCase().replace(/\.$/, '');
const productionHost = 'cluster0.mkxvifd.mongodb.net';
const productionOrigin = 'https://signvoice.id.vn';
const productionCors = new Set([productionOrigin, 'https://www.signvoice.id.vn']);

function httpsOrigin(value, key) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.origin === value && !url.hostname.includes('*')) return value;
  } catch { /* Report the variable name only. */ }
  fail(key, 'phải là origin https, không có đường dẫn, thông tin đăng nhập hoặc dấu / cuối.');
}

function renderProdEnvironment(source) {
  if (source.DEPLOY_TARGET !== 'render-prod') fail('DEPLOY_TARGET', 'yêu cầu render-prod.');
  if (source.NODE_ENV !== 'production') fail('NODE_ENV', 'yêu cầu production.');
  for (const key of ['SIGNVOICE_ENV_FILE', 'SIGNVOICE_LOCAL_ATLAS', 'AUTH_RATE_LIMIT_ENFORCE_IN_TEST', 'RENDER_TEST_ALLOW_HTTP']) {
    if (source[key] !== undefined) fail(key, 'không được đặt trong container production.');
  }
  const mailProvider = source.MAIL_PROVIDER || 'smtp';
  if (!['none', 'smtp', 'brevo'].includes(mailProvider)) fail('MAIL_PROVIDER', 'chỉ nhận none, smtp hoặc brevo.');
  const mailRequired = mailProvider === 'none' ? []
    : mailProvider === 'brevo' ? ['BREVO_API_KEY'] : ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
  for (const key of ['MONGODB_URI', 'PROD_ATLAS_CLUSTER_HOST', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET',
    ...mailRequired, 'PUBLIC_ORIGIN']) {
    if (!source[key]?.trim()) fail(key, 'thiếu biến bắt buộc cho production.');
  }
  if (mailProvider === 'brevo') {
    const fallback = /^(.*?)\s*<([^<>]+)>$/.exec((source.SMTP_FROM || '').trim());
    const sender = (source.MAIL_FROM_EMAIL || fallback?.[2] || source.SMTP_FROM || '').trim();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender)) fail('MAIL_FROM_EMAIL', 'cần địa chỉ gửi hợp lệ hoặc SMTP_FROM dự phòng.');
  }

  let target;
  try {
    const url = new URL(source.MONGODB_URI);
    // Only these options are needed; reject overrides of database, TLS, hosts or proxy settings.
    const allowed = new Set(['retrywrites', 'w', 'appname', 'authsource', 'maxpoolsize', 'readpreference',
      'wtimeoutms', 'serverselectiontimeoutms']);
    const seen = new Set();
    for (const [key, value] of url.searchParams) {
      const name = key.toLowerCase();
      if (!allowed.has(name) || seen.has(name) || (name === 'authsource' && value !== 'admin')) throw new Error();
      seen.add(name);
    }
    target = new mongo.MongoClient(source.MONGODB_URI).options;
    const database = decodeURIComponent(url.pathname.slice(1));
    if (url.protocol !== 'mongodb+srv:' || !target.srvHost?.endsWith('.mongodb.net') || target.tls !== true ||
        target.proxyHost || !/^[a-zA-Z0-9_-]+$/.test(database) || database !== target.dbName ||
        database !== 'signvoice') throw new Error();
  } catch {
    fail('MONGODB_URI', 'yêu cầu Atlas SRV/TLS với database production tường minh; từ chối database test và tham số không được phép.');
  }
  if (normalizeHost(source.PROD_ATLAS_CLUSTER_HOST) !== productionHost || normalizeHost(target.srvHost) !== productionHost) {
    fail('PROD_ATLAS_CLUSTER_HOST', 'cluster của MONGODB_URI không khớp cluster production đã duyệt.');
  }
  if (source.TEST_ATLAS_CLUSTER_HOST && normalizeHost(target.srvHost) === normalizeHost(source.TEST_ATLAS_CLUSTER_HOST)) {
    fail('TEST_ATLAS_CLUSTER_HOST', 'không được dùng cluster test cho production.');
  }
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (source[key].length < 32) fail(key, 'phải dài ít nhất 32 ký tự.');
  }
  if (source.JWT_ACCESS_SECRET === source.JWT_REFRESH_SECRET) fail('JWT_REFRESH_SECRET', 'phải khác JWT_ACCESS_SECRET.');
  if (source.ADMIN_PASSWORD && (source.ADMIN_PASSWORD.length < 12 ||
      ['admin123456', 'admin', 'password', 'changeme'].includes(source.ADMIN_PASSWORD.toLowerCase()))) {
    fail('ADMIN_PASSWORD', 'không được dùng mật khẩu yếu hoặc mặc định.');
  }
  const port = Number(source.PORT || '10000'), nextPort = Number(source.NEXT_INTERNAL_PORT || '3004');
  const proxy = {};
  for (const [key, fallback, min, max] of [
    ['NEXT_PROXY_MAX_ACTIVE', 4, 1, 16],
    ['NEXT_PROXY_QUEUE_WAIT_MS', 0, 0, 30000],
    ['NEXT_PROXY_QUEUE_MAX', 0, 0, 128],
  ]) {
    const raw = source[key] ?? String(fallback);
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value < min || value > max) fail(key, `phải là số nguyên trong khoảng ${min}..${max}.`);
    proxy[key] = String(value);
  }
  if (![port, nextPort].every(value => Number.isInteger(value) && value > 0 && value <= 65535) || port === nextPort) {
    fail('PORT/NEXT_INTERNAL_PORT', 'phải là hai cổng hợp lệ khác nhau.');
  }
  const publicOrigin = httpsOrigin(source.PUBLIC_ORIGIN, 'PUBLIC_ORIGIN');
  if (publicOrigin !== productionOrigin) fail('PUBLIC_ORIGIN', 'phải dùng domain production đã duyệt.');
  const origins = {};
  for (const key of ['WEB_ORIGIN', 'OAUTH_BACKEND_ORIGIN', 'OAUTH_FRONTEND_ORIGIN', 'PASSWORD_RESET_ORIGIN']) {
    origins[key] = httpsOrigin(source[key] || publicOrigin, key);
    if (origins[key] !== publicOrigin) fail(key, 'phải cùng PUBLIC_ORIGIN cho website/API dùng chung cookie.');
  }
  const cors = (source.CORS_ALLOWED_ORIGINS || publicOrigin).split(',').map(value => value.trim());
  cors.forEach(value => {
    httpsOrigin(value, 'CORS_ALLOWED_ORIGINS');
    if (!productionCors.has(value)) fail('CORS_ALLOWED_ORIGINS', 'chỉ cho phép domain production đã duyệt.');
  });
  const callbacks = {};
  for (const [provider, idKey, secretKey, callbackKey] of [
    ['google', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'],
    ['facebook', 'FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'FACEBOOK_CALLBACK_URL'],
  ]) {
    if (Boolean(source[idKey]) !== Boolean(source[secretKey])) fail(source[idKey] ? secretKey : idKey, 'cần đủ cặp thông tin OAuth.');
    const callback = `${publicOrigin}/api/v1/auth/oauth/${provider}/callback`;
    if (source[callbackKey] && source[callbackKey] !== callback) fail(callbackKey, 'phải là callback https đúng PUBLIC_ORIGIN và đường dẫn provider.');
    callbacks[callbackKey] = source[callbackKey] || callback;
  }
  if (source.FACEBOOK_APP_ID && !/^v\d+\.\d+$/.test(source.FACEBOOK_GRAPH_API_VERSION || '')) {
    fail('FACEBOOK_GRAPH_API_VERSION', 'cần phiên bản Graph API hợp lệ khi bật Facebook.');
  }
  const ttl = Number(source.OAUTH_STATE_TTL_SECONDS || '600');
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 900) fail('OAUTH_STATE_TTL_SECONDS', 'phải trong khoảng 60–900 giây.');
  if (mailProvider === 'smtp') {
    const smtpPort = Number(source.SMTP_PORT || '465');
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) fail('SMTP_PORT', 'cổng không hợp lệ.');
    if (source.SMTP_SECURE && !['true', 'false'].includes(source.SMTP_SECURE)) fail('SMTP_SECURE', 'chỉ nhận true/false.');
  }
  const trustProxy = source.TRUST_PROXY || '1';
  if (!(/^[1-9]\d*$/.test(trustProxy) && Number(trustProxy) <= 16) && !trustProxy.split(',').every(entry => {
    if (['loopback', 'linklocal', 'uniquelocal'].includes(entry.trim())) return true;
    const [ip, bits, extra] = entry.trim().split('/');
    const version = isIP(ip);
    return version && extra === undefined && (bits === undefined || /^\d+$/.test(bits) && Number(bits) > 0 && Number(bits) <= (version === 4 ? 32 : 128));
  })) fail('TRUST_PROXY', 'dùng số hop 1..16 hoặc IP/subnet proxy tường minh; không dùng true.');

  const mode = source.SESSION_CHAIN_MODE || 'compat';
  if (!['compat', 'enforcement'].includes(mode)) fail('SESSION_CHAIN_MODE', 'chỉ nhận compat hoặc enforcement.');
  const controlDb = source.SESSION_CHAIN_CONTROL_DB || 'signvoice_prod_control';
  if (!/^[a-zA-Z0-9_-]+$/.test(controlDb) || /test/i.test(controlDb) || controlDb.toLowerCase() === target.dbName.toLowerCase() ||
      ['admin', 'config', 'local'].includes(controlDb.toLowerCase())) fail('SESSION_CHAIN_CONTROL_DB', 'phải tách khỏi database ứng dụng và test.');
  const controlCollection = source.SESSION_CHAIN_CONTROL_COLLECTION || 'transitions';
  if (!/^[a-zA-Z0-9_-]+$/.test(controlCollection)) fail('SESSION_CHAIN_CONTROL_COLLECTION', 'tên collection không hợp lệ.');
  if (mode === 'enforcement') {
    for (const key of ['SESSION_CHAIN_TRANSITION_ID', 'SESSION_CHAIN_POLICY_VERSION', 'SESSION_CHAIN_DIGEST',
      'SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS']) {
      if (!source[key]?.trim()) fail(key, 'bắt buộc với SESSION_CHAIN_MODE=enforcement; giữ policy production hiện có.');
    }
    if (source.SESSION_CHAIN_POLICY_VERSION !== '1') fail('SESSION_CHAIN_POLICY_VERSION', 'chỉ hỗ trợ phiên bản 1.');
    for (const key of ['SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS']) {
      if (!/^\d+$/.test(source[key]) || !Number.isSafeInteger(Number(source[key])) || Number(source[key]) <= 0) fail(key, 'phải là số nguyên dương an toàn.');
    }
  } else if (['SESSION_CHAIN_DIGEST', 'SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS'].some(key => source[key])) {
    fail('SESSION_CHAIN_MODE', 'compat không nhận policy enforcement; không hạ chế độ production đang hoạt động.');
  }
  return { port, nextPort, publicOrigin, values: {
    NODE_ENV: 'production', PORT: String(port), PUBLIC_ORIGIN: publicOrigin, ...origins, ...callbacks, ...proxy,
    GUEST_GRANTS_PAUSED: source.GUEST_GRANTS_PAUSED ?? 'true',
    CORS_ALLOWED_ORIGINS: [...new Set([...cors, publicOrigin])].join(','), TRUST_PROXY: trustProxy,
    AI_PUBLIC_PROXY: 'false', SWAGGER_ENABLED: 'false', NEXT_PROXY_ENABLED: 'true', NEXT_PROXY_ORIGIN: nextOrigin(nextPort),
    SESSION_CHAIN_MODE: mode, SESSION_CHAIN_CONTROL_DB: controlDb, SESSION_CHAIN_CONTROL_COLLECTION: controlCollection,
  } };
}

function redactProductionConsole(source) {
  redactConsole(source.MONGODB_URI);
  const secrets = Object.entries(source).filter(([key, value]) => value &&
    /SECRET|PASSWORD|SMTP_PASS|API_TOKEN|API_KEY|HMAC_KEY/.test(key)).flatMap(([, value]) => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)]);
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      let message = util.format(...args);
      for (const secret of secrets.sort((a, b) => b.length - a.length)) message = message.replaceAll(secret, '[REDACTED_SECRET]');
      original(message);
    };
  }
}

module.exports = { renderProdEnvironment, redactProductionConsole };

if (require.main === module) {
  let config;
  try { config = renderProdEnvironment(process.env); }
  catch (error) { console.error(error.message); process.exit(1); }
  redactProductionConsole(process.env);
  Object.assign(process.env, config.values);
  let stopWebsite;
  ensureSrvResolvable(new URL(process.env.MONGODB_URI).hostname)
    .then(async () => {
      stopWebsite = await startWebsite(root, config.nextPort, config.port, config.publicOrigin, '--max-old-space-size=128');
      await require('../dist/server.js').startServer();
      for (const page of ['/', '/tu-dien']) {
        await fetch(nextOrigin(config.nextPort) + page, { signal: AbortSignal.timeout(120_000) })
          .then(response => response.body?.cancel(), () => {});
      }
    })
    .catch(error => {
      stopWebsite?.();
      console.error(formatTestAtlasError(error, process.env.MONGODB_URI));
      process.exitCode = 1;
    });
}
