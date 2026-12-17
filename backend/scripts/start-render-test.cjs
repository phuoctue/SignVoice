// Cloud test launcher (Render, Docker): Next standalone on loopback, backend on $PORT, no AI service.
const path = require('node:path');
const { assertTestAtlasUri, redactConsole, formatTestAtlasError } = require('./test-atlas-target.cjs');
const { ensureSrvResolvable } = require('./test-dns-fallback.cjs');
const { nextOrigin, startWebsite } = require('./test-website.cjs');

const root = path.resolve(__dirname, '../..');

function renderTestEnvironment(source) {
  if (source.DEPLOY_TARGET !== 'render-test') throw new Error('Launcher này chỉ chạy với DEPLOY_TARGET=render-test.');
  if (source.SIGNVOICE_ENV_FILE !== undefined) throw new Error('Bản cloud test không dùng SIGNVOICE_ENV_FILE.');
  assertTestAtlasUri(source.MONGODB_URI ?? '');
  const port = Number(source.PORT || '10000');
  const nextPort = Number(source.NEXT_INTERNAL_PORT || '3004');
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(nextPort) || nextPort < 1 ||
      nextPort > 65535 || nextPort === port) {
    throw new Error('PORT và NEXT_INTERNAL_PORT phải là hai cổng khác nhau.');
  }
  // Render sets RENDER_EXTERNAL_URL; an explicit PUBLIC_ORIGIN (custom domain) takes precedence.
  const raw = source.PUBLIC_ORIGIN || source.RENDER_EXTERNAL_URL || '';
  const publicOrigin = URL.canParse(raw) ? new URL(raw).origin : '';
  const local = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(publicOrigin);
  if (!publicOrigin.startsWith('https://') && !(local && source.RENDER_TEST_ALLOW_HTTP === 'true')) {
    throw new Error('PUBLIC_ORIGIN (hoặc RENDER_EXTERNAL_URL) phải là origin https.');
  }
  // The onrender.com address stays usable (CORS only) while the custom domain's DNS/TLS is pending.
  const renderOrigin = URL.canParse(source.RENDER_EXTERNAL_URL ?? '') ? new URL(source.RENDER_EXTERNAL_URL).origin : '';
  const origins = [...new Set([publicOrigin, renderOrigin.startsWith('https://') ? renderOrigin : ''])].filter(Boolean);
  return { port, nextPort, publicOrigin, values: {
    NODE_ENV: 'test', PORT: String(port),
    PUBLIC_ORIGIN: publicOrigin, WEB_ORIGIN: publicOrigin, CORS_ALLOWED_ORIGINS: origins.join(','),
    OAUTH_BACKEND_ORIGIN: publicOrigin, OAUTH_FRONTEND_ORIGIN: publicOrigin,
    TRUST_PROXY: source.TRUST_PROXY || '1',
    // Owner 2026-12-09: guest trial removed from web/app; keep new grants paused on TEST too.
    GUEST_GRANTS_PAUSED: source.GUEST_GRANTS_PAUSED ?? 'true',
    // TEST only: public operator info so /privacy and /data-deletion render (same values as production pages).
    PRIVACY_OPERATOR_NAME: source.PRIVACY_OPERATOR_NAME || 'SignVoice — Phạm Phước Tuệ (bản thử nghiệm)',
    SUPPORT_EMAIL: source.SUPPORT_EMAIL || 'phuoctue0312@gmail.com',
    // Public deployment: keep production-strength auth limits even though NODE_ENV=test.
    AUTH_RATE_LIMIT_ENFORCE_IN_TEST: 'true',
    // Python stays on the separate host. Enable only after its acceptance gates pass.
    // 2026-12-17: Quay demo relays every take through Render (egress quota); paused until direct upload ships.
    DEMO_UPLOADS_PAUSED: source.DEMO_UPLOADS_PAUSED === 'false' ? 'false' : 'true',
    AI_PUBLIC_PROXY: source.AI_PUBLIC_PROXY === 'true' ? 'true' : 'false',
    NEXT_PROXY_ENABLED: 'true', NEXT_PROXY_ORIGIN: nextOrigin(nextPort),
    SWAGGER_ENABLED: 'false',
    SESSION_CHAIN_MODE: source.SESSION_CHAIN_MODE || 'compat',
    SESSION_CHAIN_CONTROL_DB: source.SESSION_CHAIN_CONTROL_DB || 'signvoice_test_control',
    SESSION_CHAIN_CONTROL_COLLECTION: source.SESSION_CHAIN_CONTROL_COLLECTION || 'transitions',
  } };
}

module.exports = { renderTestEnvironment };

if (require.main === module) {
  let config;
  try { config = renderTestEnvironment(process.env); }
  catch (error) { console.error(error.message); process.exit(1); }
  redactConsole(process.env.MONGODB_URI);
  Object.assign(process.env, config.values);
  let stopWebsite;
  ensureSrvResolvable(new URL(process.env.MONGODB_URI).hostname)
    .then(async () => {
      stopWebsite = await startWebsite(root, config.nextPort, config.port, config.publicOrigin);
      process.env.SIGNVOICE_LOCAL_ATLAS = 'true';
      await require('../dist/server.js').startServer();
      // At 0.1 CPU the first render of a public page takes ~30 s; warm them once, after the port is open.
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
