import dotenv from 'dotenv';
import { isIP } from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { isAllowedAtlasHost, isAtlasMongoUri, isTestAtlasDatabase, localMongoClient } from './local-mongo';

// Resolve source and compiled config paths from the backend root, never cwd.
const backendRoot = path.resolve(__dirname, '../..');
const explicitEnvFile = process.env.SIGNVOICE_ENV_FILE;
if (explicitEnvFile !== undefined && !explicitEnvFile.trim()) {
  throw new Error('SIGNVOICE_ENV_FILE must not be blank; no fallback is allowed');
}
// The test Atlas opt-in must come from the launcher's process environment, never from an env file.
const localAtlasFromProcess = process.env.SIGNVOICE_LOCAL_ATLAS === 'true';
// Likewise the cloud target: an env file must never widen the listen address.
const deployTarget = process.env.DEPLOY_TARGET;
// Process environment wins; dotenv fills missing variables without overriding them.
const loaded = dotenv.config({ path: path.resolve(backendRoot, explicitEnvFile || '.env') });
if (explicitEnvFile && loaded.error) {
  throw new Error('Unable to load explicit SIGNVOICE_ENV_FILE; no fallback is allowed');
}

export function parseDemoRecorders(value: string): Map<string, string> {
  return new Map(value.split(';').flatMap(entry => {
    const separator = entry.indexOf('=');
    const email = entry.slice(0, separator).trim().toLowerCase(), person = entry.slice(separator + 1).trim();
    return separator > 0 && email && person ? [[email, person] as [string, string]] : [];
  }));
}

const DEV_MONGODB_URI = 'mongodb://signvoice:dev_password@localhost:27017/signvoice?authSource=admin';
// Apply guarded defaults before constructing env, including on direct server invocation.
if (deployTarget === 'render-prod' && process.env.NODE_ENV === 'production') {
  Object.assign(process.env, createRequire(__filename)('../../scripts/start-render-prod.cjs').renderProdEnvironment(process.env).values);
}
const localAtlasRequested = process.env.SIGNVOICE_LOCAL_ATLAS === 'true';
const webOrigin = process.env.WEB_ORIGIN || 'http://localhost:3002';
const isLocalAtlas = process.env.NODE_ENV === 'development' ? localAtlasRequested
  : process.env.NODE_ENV === 'test' ? localAtlasFromProcess : false;
// Cloud test (Render) has no env files; its launcher sets the Atlas flag only after the URI guard.
const isRenderTest = deployTarget === 'render-test' && process.env.NODE_ENV === 'test' && isLocalAtlas;
const isRenderProd = deployTarget === 'render-prod' && process.env.NODE_ENV === 'production';
const WEAK_ADMIN_PASSWORDS = new Set(['admin123456', 'admin', 'password', 'changeme']);

export function parseTrustProxy(raw: string | undefined): false | number | string {
  const value = raw?.trim() || 'false';
  if (value === 'false') return false;
  if (/^[1-9]\d*$/.test(value) && Number(value) <= 16) return Number(value);
  const entries = value.split(',').map(part => part.trim());
  if (entries.every(entry => {
    if (['loopback', 'linklocal', 'uniquelocal'].includes(entry)) return true;
    const [ip, bits, extra] = entry.split('/');
    const version = isIP(ip);
    return !!version && extra === undefined && (bits === undefined ||
      /^\d+$/.test(bits) && Number(bits) > 0 && Number(bits) <= (version === 4 ? 32 : 128));
  })) return entries.join(',');
  throw new Error('Invalid or unsafe TRUST_PROXY; use false, 1..16, or explicit proxy IP/subnet names');
}

function proxyInteger(key: string, fallback: number, min: number, max: number): number {
  const raw = process.env[key] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${key} must be an integer in ${min}..${max}`);
  }
  return value;
}

/** Environment configuration with validated proxy admission limits. */
export const env = {
  // Environment
  NODE_ENV: process.env.NODE_ENV || 'development',
  isDevelopment: process.env.NODE_ENV === 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  isLocalAtlas,
  isRenderTest,
  isRenderProd,

  // Server
  PORT: parseInt(process.env.PORT || '3000', 10),
  // Render routes public traffic to the container interface; every other Atlas mode stays on loopback.
  LISTEN_HOST: (process.env.NODE_ENV === 'production' && !isRenderProd) || (isLocalAtlas && !isRenderTest) ? '127.0.0.1' : '0.0.0.0',
  NEXT_PROXY_ENABLED: process.env.NEXT_PROXY_ENABLED === 'true',
  NEXT_PROXY_ORIGIN: process.env.NEXT_PROXY_ORIGIN,
  NEXT_PROXY_MAX_ACTIVE: proxyInteger('NEXT_PROXY_MAX_ACTIVE', 4, 1, 16),
  NEXT_PROXY_QUEUE_WAIT_MS: proxyInteger('NEXT_PROXY_QUEUE_WAIT_MS', 0, 0, 30_000),
  NEXT_PROXY_QUEUE_MAX: proxyInteger('NEXT_PROXY_QUEUE_MAX', 0, 0, 128),
  PUBLIC_ORIGIN: process.env.PUBLIC_ORIGIN || '',
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),

  // Providers: none (disabled), smtp (default), brevo. Credentials stay on the server.
  MAIL_PROVIDER: process.env.MAIL_PROVIDER || 'smtp',
  BREVO_API_KEY: process.env.BREVO_API_KEY || '',
  MAIL_FROM_EMAIL: process.env.MAIL_FROM_EMAIL || '',
  MAIL_FROM_NAME: process.env.MAIL_FROM_NAME || '',
  SMTP_HOST: process.env.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '465', 10),
  SMTP_SECURE: process.env.SMTP_SECURE !== 'false',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  PASSWORD_RESET_ORIGIN: process.env.PASSWORD_RESET_ORIGIN || process.env.PUBLIC_ORIGIN || webOrigin,

  // Database (the local credential fallback is never used in production)
  MONGODB_URI: process.env.MONGODB_URI || (process.env.NODE_ENV === 'production' ? '' : DEV_MONGODB_URI),

  // JWT
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || '',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || '',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  // CORS
  WEB_ORIGIN: webOrigin,
  CORS_ALLOWED_ORIGINS: [
    ...(process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3002,http://localhost:3000').split(','),
    process.env.PUBLIC_ORIGIN || '',
  ].map(origin => origin.trim()).filter(Boolean),

  // OAuth (optional for now)
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  FACEBOOK_APP_ID: process.env.FACEBOOK_APP_ID || '',
  FACEBOOK_APP_SECRET: process.env.FACEBOOK_APP_SECRET || '',
  OAUTH_BACKEND_ORIGIN: process.env.OAUTH_BACKEND_ORIGIN || '',
  OAUTH_FRONTEND_ORIGIN: process.env.OAUTH_FRONTEND_ORIGIN || '',
  GOOGLE_CALLBACK_URL: process.env.GOOGLE_CALLBACK_URL || '',

  // "Quay demo": recordings go to the owner's Google Drive through an Apps Script web app (docs/quay-demo).
  DEMO_DRIVE_URL: process.env.DEMO_DRIVE_URL || '',
  DEMO_DRIVE_SECRET: process.env.DEMO_DRIVE_SECRET || '',
  DEMO_RECORDERS: parseDemoRecorders(process.env.DEMO_RECORDERS || ''),
  FACEBOOK_CALLBACK_URL: process.env.FACEBOOK_CALLBACK_URL || '',
  FACEBOOK_GRAPH_API_VERSION: process.env.FACEBOOK_GRAPH_API_VERSION || '',
  OAUTH_STATE_TTL_SECONDS: Number(process.env.OAUTH_STATE_TTL_SECONDS || '600'),

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  GUEST_LEDGER_DIRECTORY: process.env.GUEST_LEDGER_DIRECTORY || '',
  GUEST_LEDGER_HMAC_KEY: process.env.GUEST_LEDGER_HMAC_KEY || '',
  GUEST_CLEANUP_ENABLED: process.env.GUEST_CLEANUP_ENABLED === 'true',
  // Invalid values keep the recovery gate closed; only absent or literal false opens it.
  GUEST_GRANTS_PAUSED: process.env.GUEST_GRANTS_PAUSED !== undefined && process.env.GUEST_GRANTS_PAUSED !== 'false',

  // Development
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@signvoice.local',
  // No usable default: an admin password must be supplied explicitly.
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  SWAGGER_ENABLED: process.env.SWAGGER_ENABLED === 'true',
};

if (env.isProduction && localAtlasRequested) {
  throw new Error('SIGNVOICE_LOCAL_ATLAS=true is not allowed in production.');
} else if (deployTarget !== undefined && !isRenderTest && !isRenderProd) {
  throw new Error('DEPLOY_TARGET requires the matching Render launcher and NODE_ENV.');
} else if (env.isLocalAtlas) {
  if (!isAtlasMongoUri(env.MONGODB_URI)) throw new Error('Local Atlas requires a valid Atlas SRV URI with TLS and no SOCKS proxy.');
  if (env.isTest && !isTestAtlasDatabase(new URL(env.MONGODB_URI).pathname.slice(1))) {
    throw new Error('Test Atlas requires the database signvoice_test in MONGODB_URI.');
  }
  // No protected env files exist in the image: pin the one allowed test cluster instead (fail closed).
  if (isRenderTest && !isAllowedAtlasHost(env.MONGODB_URI, process.env.TEST_ATLAS_CLUSTER_HOST)) {
    throw new Error('Render test requires MONGODB_URI on the cluster named by TEST_ATLAS_CLUSTER_HOST.');
  }
} else if (!env.isProduction) {
  localMongoClient(env.MONGODB_URI);
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function validateNextProxyConfig(): URL | undefined {
  if (!env.NEXT_PROXY_ENABLED) return;
  const origin = env.NEXT_PROXY_ORIGIN;
  if (!origin || origin !== origin.trim() ||
      !/^http:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/?$/.test(origin) || !URL.canParse(origin)) {
    throw new Error('NEXT_PROXY_ORIGIN must be an HTTP origin on a loopback IP with an explicit port');
  }
  const target = new URL(origin);
  const port = Number(target.port || '80');
  if (!port || port === env.PORT) throw new Error('NEXT_PROXY_ORIGIN must use a separate Next port');
  return target;
}

/**
 * Production-only checks: fail closed instead of running with
 * development defaults or permissive debug settings.
 */
function validateProductionEnv(): void {
  const errors: string[] = [];

  if (env.MONGODB_URI === DEV_MONGODB_URI || env.MONGODB_URI.includes('dev_password')) {
    errors.push('MONGODB_URI must not use the development credential in production');
  }
  if (env.ADMIN_PASSWORD && (env.ADMIN_PASSWORD.length < 12 || WEAK_ADMIN_PASSWORDS.has(env.ADMIN_PASSWORD.toLowerCase()))) {
    errors.push('ADMIN_PASSWORD must not be a default/weak value in production');
  }
  if (env.SWAGGER_ENABLED) {
    errors.push('SWAGGER_ENABLED=true is not allowed in production');
  }

  for (const origin of env.CORS_ALLOWED_ORIGINS) {
    if (origin.includes('*')) {
      errors.push(`CORS origin must not contain a wildcard: ${origin}`);
      continue;
    }
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      errors.push(`CORS origin is malformed: ${origin}`);
      continue;
    }
    if (url.origin !== origin.replace(/\/$/, '')) {
      errors.push(`CORS origin must be a bare origin without path/credentials: ${origin}`);
    } else if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
      errors.push(`CORS origin must use https in production: ${origin}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration:\n${errors.join('\n')}`);
  }
}

/**
 * Validate required environment variables
 * Throws error if critical variables are missing
 */
export function validateEnv(): void {
  validateNextProxyConfig();
  const required: (keyof typeof env)[] = [
    'MONGODB_URI',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
  ];

  const missing = required.filter(key => !env[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables:\n${missing.join('\n')}\n\n` +
      'Please copy .env.example to .env and configure the variables.'
    );
  }

  // Validate JWT secrets are strong enough
  if (!env.isTest || env.isRenderTest) {
    if (env.JWT_ACCESS_SECRET.length < 32) {
      throw new Error('JWT_ACCESS_SECRET must be at least 32 characters long');
    }
    if (env.JWT_REFRESH_SECRET.length < 32) {
      throw new Error('JWT_REFRESH_SECRET must be at least 32 characters long');
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
    }
  }

  // Warn about production-only checks
  if (env.isProduction) {
    validateProductionEnv();
    if (env.NODE_ENV !== 'production') {
      console.warn('⚠️  NODE_ENV should be "production" in production environment');
    }
    if (env.MONGODB_URI.includes('localhost')) {
      console.warn('⚠️  Using localhost MongoDB in production is not recommended');
    }
  }
}
