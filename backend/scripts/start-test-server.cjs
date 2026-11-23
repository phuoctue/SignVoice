const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const util = require('node:util');
const { readTestAtlasConfig, formatTestAtlasError } = require('./test-atlas-target.cjs');
const { ensureSrvResolvable } = require('./test-dns-fallback.cjs');
const { testWebsitePort, nextOrigin, startTestWebsite } = require('./test-website.cjs');
const root = path.resolve(__dirname, '../..');
const envPath = path.resolve(__dirname, '../.env.test');
let config;
let websitePort;
try {
  websitePort = testWebsitePort(process.argv.slice(2));
  config = readTestAtlasConfig();
}
catch (error) { console.error(error.message); process.exit(1); }
const signingPath = path.resolve(__dirname, '../../.runtime/testing/android-app-links.json');
const signing = fs.existsSync(signingPath) ? JSON.parse(fs.readFileSync(signingPath, 'utf8').replace(/^\uFEFF/, '')) : null;
const { password } = new URL(config.MONGODB_URI);
const secrets = new Set([password, decodeURIComponent(password)].filter(Boolean));
for (const key of Object.keys(process.env)) {
  if (/^(SMTP_|GOOGLE_|FACEBOOK_|FIREBASE_|JWT_|MONGODB_|TEST_MONGODB_|ADMIN_|SESSION_CHAIN_|SIGNVOICE_ENV_FILE)/.test(key)) delete process.env[key];
}
Object.assign(process.env, config, {
  SIGNVOICE_ENV_FILE: envPath, NODE_ENV: 'test', PORT: '3003',
  JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET || crypto.randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET || crypto.randomBytes(48).toString('hex'),
  AI_PUBLIC_PROXY: 'true', AI_PROXY_TARGET: 'http://127.0.0.1:8002',
  SERVE_WEB: 'true', WEB_BUILD_DIR: path.join(root, 'build/web'),
  NEXT_PROXY_ENABLED: websitePort === null ? 'false' : 'true',
  NEXT_PROXY_ORIGIN: websitePort === null ? '' : nextOrigin(websitePort),
  ANDROID_APP_LINK_SHA256: config.ANDROID_APP_LINK_SHA256 || signing?.sha256 || '',
  SESSION_CHAIN_MODE: config.SESSION_CHAIN_MODE || 'compat',
  SESSION_CHAIN_CONTROL_DB: config.SESSION_CHAIN_CONTROL_DB || 'signvoice_test_control',
  SESSION_CHAIN_CONTROL_COLLECTION: config.SESSION_CHAIN_CONTROL_COLLECTION || 'transitions',
});
for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
  const original = console[method].bind(console);
  console[method] = (...args) => {
    let message = util.format(...args).replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, '[REDACTED_MONGODB_URI]');
    for (const secret of secrets) message = message.replaceAll(secret, '[REDACTED_PASSWORD]');
    original(message);
  };
}
ensureSrvResolvable(new URL(config.MONGODB_URI).hostname)
  .then(async () => {
    if (websitePort !== null) {
      await startTestWebsite(root, websitePort);
      const { warmNextDocuments } = require('../dist/next-document-warmup.js');
      await warmNextDocuments(new URL(nextOrigin(websitePort)));
    }
    process.env.SIGNVOICE_LOCAL_ATLAS = 'true';
    return require('../dist/server.js').startServer();
  })
  .catch(error => {
    console.error(formatTestAtlasError(error, config.MONGODB_URI));
    process.exitCode = 1;
  });
