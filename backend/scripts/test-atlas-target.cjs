const { readFileSync } = require('node:fs');
const { isIPv4 } = require('node:net');
const path = require('node:path');
const util = require('node:util');
const { parse } = require('dotenv');
const { mongo } = require('mongoose');
const { ensureSrvResolvable, SrvResolutionError } = require('./test-dns-fallback.cjs');

const connectionOptions = { serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000, waitQueueTimeoutMS: 9000, socketTimeoutMS: 9000 };
const allowedQueryOptions = new Set([
  'retrywrites', 'w', 'appname', 'authsource', 'maxpoolsize', 'readpreference',
  'wtimeoutms', 'serverselectiontimeoutms',
]);
const normalizeHost = host => host.toLowerCase().replace(/\.$/, '');
const clusterHost = host => normalizeHost(host).replace(/-shard-\d{2}-\d{2}(?=\.)/, '');
const accessListHint = 'Kiểm tra Internet và IP hiện tại tại Database & Network Access > IP Access List trong Atlas.';
const timeoutMessage = `Kết nối Atlas quá thời hạn. ${accessListHint}`;

function isLoopback(address) {
  try {
    const host = normalizeHost(new URL(`http://${address}`).hostname);
    return host === 'localhost' || host.endsWith('.localhost') || (isIPv4(host) && host.startsWith('127.')) ||
      host === '[::1]' || /^\[::ffff:7f[\da-f]{2}:/.test(host);
  } catch {
    return false;
  }
}

function readConfig(root, file, optional = false) {
  try {
    return parse(readFileSync(path.join(root, file)));
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Không đọc được backend/${file}.`);
  }
}

function readTestAtlasConfig(root = path.resolve(__dirname, '..')) {
  const config = readConfig(root, '.env.test');
  assertTestAtlasUri(config.MONGODB_URI ?? '', root);
  return config;
}

// Shared by the local launcher (.env.test) and the cloud launcher (process env, no env files in the image).
function assertTestAtlasUri(uri, root = path.resolve(__dirname, '..')) {
  const authority = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]+)/i)?.[1] ?? '';
  const hosts = authority.split('@').at(-1).split(',');
  if (hosts.some(isLoopback)) {
    throw new Error('Môi trường test chỉ dùng Atlas. Địa chỉ loopback bị từ chối.');
  }
  if (!uri.startsWith('mongodb+srv://')) throw new Error('MONGODB_URI của test phải dùng mongodb+srv:// của Atlas.');
  if (hosts.length !== 1) throw new Error('MONGODB_URI của test phải có đúng một host Atlas.');

  let url;
  try {
    url = new URL(uri);
  } catch {
    throw new Error('MONGODB_URI trong backend/.env.test không hợp lệ.');
  }
  const seenOptions = new Set();
  for (const [key, value] of url.searchParams) {
    const name = key.toLowerCase();
    if (!allowedQueryOptions.has(name) || (name === 'authsource' && value !== 'admin') || seenOptions.has(name)) {
      const label = /^[a-z][a-z0-9_]*$/i.test(key) ? key : '[tên không hợp lệ]';
      throw new Error('MONGODB_URI của test từ chối tham số ' + label + '.');
    }
    seenOptions.add(name);
  }
  let target;
  try {
    target = new mongo.MongoClient(uri).options;
  } catch {
    throw new Error('MONGODB_URI trong backend/.env.test không hợp lệ.');
  }
  if (url.pathname !== '/signvoice_test' || target.dbName !== 'signvoice_test') {
    throw new Error('Môi trường test yêu cầu database signvoice_test trong MONGODB_URI.');
  }
  const host = normalizeHost(target.srvHost);
  if (!host.endsWith('.mongodb.net') || target.tls !== true) {
    throw new Error('Môi trường test yêu cầu một host Atlas (*.mongodb.net) và TLS.');
  }

  for (const file of ['.env', '.env.production.local']) {
    const protectedUri = readConfig(root, file, true).MONGODB_URI;
    if (!protectedUri) continue;
    let protectedHosts;
    try {
      const { srvHost, hosts } = new mongo.MongoClient(protectedUri).options;
      protectedHosts = srvHost ? [srvHost] : hosts.map(address => address.host).filter(Boolean);
    } catch {
      throw new Error(`Không xác minh được cluster chính trong backend/${file}.`);
    }
    if (protectedHosts.some(value => clusterHost(value) === clusterHost(host))) {
      throw new Error(`Cluster Atlas của test trùng với backend/${file}. Hãy dùng cluster SignVoice_Testing riêng.`);
    }
  }
  return host;
}

function redactConsole(uri) {
  const { password } = new URL(uri);
  const secrets = new Set([password, decodeURIComponent(password)].filter(Boolean));
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      let message = util.format(...args).replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, '[REDACTED_MONGODB_URI]');
      for (const secret of secrets) message = message.replaceAll(secret, '[REDACTED_PASSWORD]');
      original(message);
    };
  }
}

function atlasConnectionError(error) {
  const failures = [error, error?.cause, ...Array.from(error?.reason?.servers?.values() ?? [], server => server.error)];
  if (failures.some(item => item?.code === 18 || item?.codeName === 'AuthenticationFailed' ||
      /authentication failed|bad auth/i.test(item?.message ?? ''))) {
    return 'Atlas từ chối xác thực. Kiểm tra tên người dùng và mật khẩu database.';
  }
  if (failures.some(item => /^(ENOTFOUND|ENODATA|EAI_AGAIN|EREFUSED|ESERVFAIL)$/.test(item?.code))) {
    return 'Không phân giải được DNS của Atlas. Kiểm tra Internet, DNS và cấu hình cluster test.';
  }
  if (failures.some(item => /^(ENETUNREACH|ENETDOWN|EHOSTUNREACH)$/.test(item?.code ?? item?.cause?.code))) {
    return `Không có đường kết nối đến Atlas. ${accessListHint}`;
  }
  if (failures.some(item => /ServerSelectionError|TimeoutError/.test(item?.name))) return timeoutMessage;
  return `Không kết nối được Atlas. ${accessListHint}`;
}

function formatTestAtlasError(error, uri) {
  const name = error?.name || 'Error';
  const detail = error?.message || 'Không chuẩn bị được dữ liệu mẫu.';
  let message = (name + ': ' + detail)
    .replace(/mongodb(?:\+srv)?:\/\/\S*/gi, '[redacted]')
    .replace(/(?:[a-z0-9-]+\.)+mongodb\.net\.?/gi, '[redacted]')
    .replace(/(\b(?:password(?:hash)?|pwd)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;]+)/gi, '$1[redacted]');
  const encoded = new URL(uri).password;
  const decoded = decodeURIComponent(encoded);
  for (const password of new Set([encoded, decoded, encodeURIComponent(decoded), JSON.stringify(decoded).slice(1, -1)])) {
    if (password) message = message.replaceAll(password, '[redacted]');
  }
  return message;
}

if (require.main === module) {
  let probingSrv = false;
  const deadline = setTimeout(() => {
    console.error(probingSrv ? new SrvResolutionError('Truy vấn quá thời hạn.').message : timeoutMessage);
    process.exit(probingSrv ? 2 : 1);
  }, 10000);
  (async () => {
    const { MONGODB_URI } = readTestAtlasConfig();
    probingSrv = true;
    await ensureSrvResolvable(new URL(MONGODB_URI).hostname);
    probingSrv = false;
    try {
      const client = new mongo.MongoClient(MONGODB_URI, connectionOptions);
      try { await client.db().command({ ping: 1 }); }
      finally { await client.close(); }
    } catch (error) {
      if (error.syscall === 'querySrv') throw new SrvResolutionError('Truy vấn SRV của MongoDB thất bại.');
      throw new Error(atlasConnectionError(error));
    }
  })().catch(error => {
    console.error(error.message);
    process.exitCode = error instanceof SrvResolutionError ? 2 : 1;
  }).finally(() => clearTimeout(deadline));
}

module.exports = { readTestAtlasConfig, assertTestAtlasUri, redactConsole, atlasConnectionError, connectionOptions, formatTestAtlasError };
