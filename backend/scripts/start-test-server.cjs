const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const util = require('node:util');
const { readTestAtlasConfig } = require('./test-atlas-target.cjs');
const envPath = path.resolve(__dirname, '../.env.test');
let config;
try { config = readTestAtlasConfig(); }
catch (error) { console.error(error.message); process.exit(1); }
const signingPath = path.resolve(__dirname, '../../.runtime/testing/android-app-links.json');
const signing = fs.existsSync(signingPath) ? JSON.parse(fs.readFileSync(signingPath, 'utf8').replace(/^\uFEFF/, '')) : null;
const { password } = new URL(config.MONGODB_URI);
const secrets = new Set([password, decodeURIComponent(password)].filter(Boolean));
for (const key of Object.keys(process.env)) {
  if (/^(SMTP_|GOOGLE_|FACEBOOK_|FIREBASE_|JWT_|MONGODB_|TEST_MONGODB_|ADMIN_|SIGNVOICE_ENV_FILE)/.test(key)) delete process.env[key];
}
Object.assign(process.env, config, {
  SIGNVOICE_ENV_FILE: envPath, NODE_ENV: 'test', PORT: '3003',
  JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET || crypto.randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET || crypto.randomBytes(48).toString('hex'),
  AI_PUBLIC_PROXY: 'true', AI_PROXY_TARGET: 'http://127.0.0.1:8002',
  ANDROID_APP_LINK_SHA256: config.ANDROID_APP_LINK_SHA256 || signing?.sha256 || '',
});
for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
  const original = console[method].bind(console);
  console[method] = (...args) => {
    let message = util.format(...args).replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, '[REDACTED_MONGODB_URI]');
    for (const secret of secrets) message = message.replaceAll(secret, '[REDACTED_PASSWORD]');
    original(message);
  };
}
require('../dist/server.js').startServer();
