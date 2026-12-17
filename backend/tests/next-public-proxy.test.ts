import { once } from 'node:events';
import { createServer, IncomingHttpHeaders, IncomingMessage, request as httpRequest, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import type { Application } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import {gzipSync, gunzipSync} from 'node:zlib';
import { createApp } from '../src/app';
import { env } from '../src/config/env';

const previous = {
  origins: env.CORS_ALLOWED_ORIGINS,
  swagger: env.SWAGGER_ENABLED,
  proxyEnabled: env.NEXT_PROXY_ENABLED,
  proxyOrigin: env.NEXT_PROXY_ORIGIN,
};
const previewOrigin = 'http://127.0.0.1:43210';
const authPaths = ['/dang-nhap', '/dang-ky', '/quen-mat-khau', '/dat-lai-mat-khau'];
const authRedirects = new Map([
  ['/dang-nhap?redirect=allowed', '/dang-ky?from=login#form'],
  ['/dang-nhap?redirect=nested', '/dang-ky/details'],
  ['/dang-nhap?redirect=external', 'https://other.example/dang-ky'],
]);
const hits: { url?: string; method?: string; headers: IncomingHttpHeaders }[] = [];
const held: ServerResponse[] = [];
let heldSitemap: ServerResponse | undefined;
let upstream: Server;
let stalled: Server;
let ai: Server;
let enabled: Application;
let disabled: Application;

it('leaves private realtime authentication in Express instead of forwarding it to Next', async () => {
  const before = hits.length;
  await request(enabled).get('/api/v1/realtime').expect(401);
  expect(hits).toHaveLength(before);
});

it('keeps public presentation events in Express and never widens the Next page allowlist', async () => {
  const before = hits.length;
  await request(enabled).get('/api/v1/shared-collections/bad/presentations/bad/events').expect(400);
  await request(enabled).get(`/en/api/v1/shared-collections/${'a'.repeat(32)}/presentations/${'b'.repeat(32)}/events`).expect(404);
  await request(enabled).post(`/api/v1/shared-collections/${'a'.repeat(32)}/presentations/${'b'.repeat(32)}/events`).expect(404);
  expect(hits).toHaveLength(before);
});

async function listen(server: Server): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

function rawRequest(origin: string, url: string, method = 'GET', headers: IncomingHttpHeaders = {}): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    httpRequest(new URL(origin), { path: url, method, headers }, resolve).once('error', reject).end();
  });
}

async function readBody(response: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

beforeAll(async () => {
  env.CORS_ALLOWED_ORIGINS = [previewOrigin];
  env.SWAGGER_ENABLED = true;
  vi.stubEnv('PRIVACY_OPERATOR_NAME', 'Test operator');
  vi.stubEnv('SUPPORT_EMAIL', 'support@example.test');
  upstream = createServer((req, res) => {
    hits.push({ url: req.url, method: req.method, headers: req.headers });
    if (req.url === '/_next/static/encoded.js') {
      res.writeHead(200, {'Content-Type': 'text/javascript', 'Content-Encoding': 'gzip',
        'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding', ETag: '"compressed-asset"'});
      res.end(gzipSync('window.learning = true;')); return;
    }
    const location = authRedirects.get(req.url ?? '');
    if (location) {
      res.writeHead(307, { Location: location });
      res.end();
      return;
    }
    res.writeHead(req.url === '/tu-dien/missing' ? 404 : 200, {
      'Content-Type': req.headers.rsc === '1' && req.url?.includes('ky-hieu-thanh-giong-noi') ? 'text/x-component' : 'text/html',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Set-Cookie': 'private=value',
      'Content-Security-Policy': 'default-src *',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Credentials': 'true',
      'Vary': 'RSC',
    });
    if (req.url === '/tu-dien?search=slow') {
      const timer = setTimeout(() => res.end('Complete catalog'), 2150);
      res.once('close', () => clearTimeout(timer));
      return;
    }
    if (req.url === '/_next/static/slow.js') {
      res.flushHeaders();
      let remaining = 6;
      const interval = setInterval(() => {
        const chunk = 'x'.repeat(1000);
        if (--remaining === 0) res.end(chunk);
        else res.write(chunk);
      }, 500);
      res.once('close', () => clearInterval(interval));
      return;
    }
    if (req.url === '/sitemap.xml?hold') {
      heldSitemap = res;
      res.flushHeaders();
      return;
    }
    if (req.url === '/tu-dien/hold') {
      held.push(res);
      res.flushHeaders();
      return;
    }
    res.end(req.url === '/sign-practice/asset.json' ? '{}' : 'Next shell');
  });
  stalled = createServer(() => {});
  ai = createServer((_req, res) => res.end('AI health'));
  vi.stubEnv('AI_PUBLIC_PROXY', 'true');
  vi.stubEnv('AI_PROXY_TARGET', await listen(ai));
  env.NEXT_PROXY_ENABLED = false;
  env.NEXT_PROXY_ORIGIN = 'ignored unless enabled';
  disabled = await createApp();
  env.NEXT_PROXY_ENABLED = true;
  env.NEXT_PROXY_ORIGIN = await listen(upstream);
  enabled = await createApp();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  env.CORS_ALLOWED_ORIGINS = previous.origins;
  env.SWAGGER_ENABLED = previous.swagger;
  env.NEXT_PROXY_ENABLED = previous.proxyEnabled;
  env.NEXT_PROXY_ORIGIN = previous.proxyOrigin;
  await Promise.all([close(upstream), close(ai), ...(stalled.listening ? [close(stalled)] : [])]);
});

describe('opt-in Next public routing', () => {
  it('keeps Express routes and returns 404 for website paths with the proxy disabled', async () => {
    await request(disabled).get('/').expect(404);
    await request(disabled).get('/tu-dien').expect(404);
    await request(disabled).get('/_next/static/test.js').expect(404);
    await request(disabled).get('/health/live').expect(200);
    expect(hits).toHaveLength(0);
  });

  it('serves the self-hosted reconciler on every Express public document without changing CSP', async () => {
    for (const app of [disabled, enabled]) {
      const baseline = await request(app).get('/health/live');
      for (const url of ['/privacy', '/data-deletion', '/en/privacy', '/en/data-deletion', '/auth/reset-password']) {
        const page = await request(app).get(url).expect(200);
        expect(page.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
        expect(page.headers['content-security-policy']).toBe(baseline.headers['content-security-policy']);
        expect(page.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
      }
      const script = await request(app).get('/public-assets/learning-session.js').expect(200);
      expect(script.headers['content-type']).toMatch(/javascript/);
      expect(script.headers['cache-control']).toBe('no-store');
      expect(script.text).toContain('watchLearningSession();');
      expect(script.headers['content-security-policy']).toBe(baseline.headers['content-security-policy']);
    }
    const fallback = await request(enabled).get('/tu-dien/missing').expect(404);
    expect(fallback.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
    const policy = fallback.headers['content-security-policy'];
    expect(policy).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(policy.split(';').find((rule: string) => rule.trim().startsWith('script-src'))).not.toContain('unsafe-inline');
  });

  it('forwards only approved public GET and HEAD paths and preserves upstream status', async () => {
    for (const url of [
      '/', '/tu-dien', '/tu-dien/entry?search=hello', '/_next/static/main.js', '/robots.txt', '/sitemap.xml', '/favicon.ico',
      '/website-assets/signvoice-mark.svg', '/website-assets/be-vietnam-pro-400.woff2',
      '/website-assets/be-vietnam-pro-600.woff2', '/website-assets/be-vietnam-pro-800.woff2', '/library-captions.json', '/themes/sen-hong.svg', '/themes/motif-dong.svg',
    ]) {
      await request(enabled).get(url).expect(200, /Next shell/);
      expect(hits.at(-1)?.url).toBe(url);
    }
    await request(enabled).get('/tu-dien/missing').expect(404, /Không tìm thấy ký hiệu/);
    await request(enabled).get('/tu-dien/missing').set('RSC', '1').expect(404, /Next shell/);
    await request(enabled).head('/tu-dien').expect(200);
    expect(hits.at(-1)?.method).toBe('HEAD');
    const count = hits.length;
    await request(enabled).post('/tu-dien').send({ private: true }).expect(405);
    await request(enabled).get('/tu-dien/%2fapi/v1').expect(400);
    expect(hits).toHaveLength(count);
  });

  it('allows same-origin and blob media replay on proxied demo pages', async () => {
    const app = await createApp();
    const page = await request(app).get('/app/quay-demo').expect(200);
    expect(page.headers['content-security-policy'].split(';')).toContain("media-src 'self' blob:");
  });

  it('serves teacher workspace routes through ingress with no caching and rejects unknown siblings', async () => {
    const app = await createApp();
    for (const prefix of ['', '/en']) {
      for (const page of ['/app/giao-vien', '/app/giao-vien/chuan-bi', '/app/giao-vien/trinh-chieu', '/app/giao-vien/huong-dan']) {
        const path = prefix + page;
        await request(app).get(path).expect(200).expect('Cache-Control', 'no-store');
        expect(hits.at(-1)?.url).toBe(path);
        await request(app).head(path).expect(200);
        await request(app).post(path).expect(405);
      }
      const count = hits.length;
      for (const page of ['/app/giao-vien-khac', '/app/giao-vien/', '/app/giao-vien/unknown', '/app/giao-vien/huong-dan/extra']) {
        await request(app).get(prefix + page).expect(404);
      }
      expect(hits).toHaveLength(count);
    }
  });

  it('serves both teacher guide locales through ingress without allowing unknown sibling pages', async () => {
    const app = await createApp();
    for (const path of ['/huong-dan-giao-vien', '/en/huong-dan-giao-vien']) {
      for (const method of ['get', 'head'] as const) {
        const page = await request(app)[method](path).expect(200).expect('Cache-Control', 'no-store');
        expect(hits.at(-1)).toMatchObject({ url: path, method: method.toUpperCase() });
        if (method === 'get') expect(page.text).toBe('Next shell');
        expect(page.headers['x-robots-tag']).toBe(path.startsWith('/en/') ? 'noindex, nofollow' : undefined);
        expect(page.headers['permissions-policy']).toBe('camera=(), microphone=()');
      }
      await request(app).post(path).expect(405);
    }
    const count = hits.length;
    for (const path of ['/huong-dan-giao-vien-khac', '/huong-dan-giao-vien/unknown', '/en/huong-dan-giao-vien-khac', '/en/huong-dan-giao-vien/unknown']) {
      await request(app).get(path).expect(404);
    }
    expect(hits).toHaveLength(count);
  });

  it('resolves the remaining Phase 0 links through the same public ingress', async () => {
    const app = await createApp();
    const id = '0123456789abcdef01234567';
    const code = '0123456789abcdef0123456789abcdef';
    for (const prefix of ['', '/en']) {
      for (const path of ['/tu-dien', '/app/tu-dien/bo-suu-tap', `/tu-dien?categoryId=${id}`,
        `/tu-dien/trinh-chieu?categoryId=${id}`, `/bo-suu-tap/chia-se/${code}`, `/bo-suu-tap/chia-se/${code}?present=1`]) {
        const url = prefix + path;
        await request(app).get(url).expect(200, /Next shell/);
        expect(hits.at(-1)?.url).toBe(url);
      }
    }
  });

  it('shares the public HTML rate limit with the Vietnamese teacher guide', async () => {
    const app = await createApp();
    for (let i = 0; i < 60; i++) await request(app).get('/huong-dan-giao-vien').expect(200);
    await request(app).get('/huong-dan-giao-vien').expect(429);
    await request(app).get('/tu-dien').expect(429);
  });

  it('allows WebAssembly only for worker scripts, never for documents', async () => {
    // Its own app keeps these documents out of the shared rate limit.
    const app = await createApp();
    const asset = await request(app).get('/_next/static/chunks/worker.js').expect(200);
    expect(asset.headers['content-security-policy']).toMatch(/script-src 'self' 'wasm-unsafe-eval' 'nonce-[^']+';/);
    for (const path of ['/', '/tu-dien', '/app', '/app/giao-tiep/ky-hieu-thanh-giong-noi', '/_next/data/page.json']) {
      const page = await request(app).get(path).expect(200);
      expect(page.headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+';/);
      expect(page.headers['content-security-policy']).not.toContain('wasm-unsafe-eval');
    }
  });

  it('serves the ASL runtime and models only at their pinned paths', async () => {
    const app = await createApp();
    await request(app).get('/asl/models/model.original.onnx').expect(200).expect('Content-Type', 'application/octet-stream');
    await request(app).get('/asl/vendor/mediapipe/wasm/vision_wasm_internal.js').expect(200).expect('Content-Type', /javascript/);
    await request(app).get('/asl/vendor/ort/ort-wasm-simd-threaded.wasm').expect(200).expect('Content-Type', 'application/wasm');
    await request(app).get('/asl/vendor/ort/other.js').expect(404);
  });

  it('serves only approved practice assets with safe types and caching', async () => {
    const app = await createApp();
    for (const name of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm']) {
      for (const method of ['get', 'head'] as const) {
        const response = await request(app)[method](`/sign-practice/wasm/${name}`).expect(200);
        expect(response.headers['content-type']).toMatch(name.endsWith('.wasm') ? /^application\/wasm/ : /javascript/);
        expect(response.headers['cache-control']).toBe('public, max-age=3600');
      }
    }
    for (const name of ['model.task', 'asset.js', 'asset.mjs', 'asset.json', 'asset.txt', 'LICENSE', 'NOTICE']) {
      await request(app).get(`/sign-practice/${name}`).expect(200).expect('Cache-Control', 'public, max-age=3600');
    }
    await request(app).get('/sign-practice/model.abcdef123456.wasm').expect(200)
      .expect('Cache-Control', 'public, max-age=31536000, immutable').expect('Content-Type', 'application/wasm');
    for (const path of ['/sign-practice/wasm/other.js', '/sign-practice/wasm/%2e%2e/x.js', '/sign-practice/sub/sub.js', '/sign-practice/x.html', `/sign-practice/${'a'.repeat(256)}.js`]) {
      await request(app).get(path).expect(404);
    }
    await request(app).post('/sign-practice/model.task').expect(405);
  });

  it('V126 allows camera on app HTML documents used for client navigation', async () => {
    const app = await createApp();
    const topic = '/app/tu-dien/chu-de/abcdef123456abcdef123456';
    for (const path of ['/app/tu-dien/dang-hoc', `${topic}?study=1`]) {
      for (const method of ['get', 'head'] as const) {
        await request(app)[method](path).expect(200).expect('Permissions-Policy', 'camera=(self), microphone=(self)');
        await request(app)[method](path).set('RSC', '1').expect(200).expect('Permissions-Policy', 'camera=(), microphone=(self)');
      }
    }
    for (const path of ['/app', '/app/tu-dien', '/app/tu-dien/kham-pha', '/app/tu-dien/on-tap']) {
      await request(app).get(path).expect(200).expect('Permissions-Policy', 'camera=(self), microphone=(self)');
    }
  });

  it('forwards the exact auth documents and keeps them uncached', async () => {
    for (const path of authPaths) {
      await request(enabled).get(path).expect(200, /Next shell/).expect('Cache-Control', 'no-store').expect('Referrer-Policy', 'no-referrer');
      expect(hits.at(-1)).toMatchObject({ url: path, method: 'GET' });
      await request(enabled).head(`${path}/`).expect(200).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)).toMatchObject({ url: `${path}/`, method: 'HEAD' });
    }
  });

  it('allows the microphone only for signed-in app documents', async () => {
    for (const path of ['/app/giao-tiep/giong-noi-thanh-ky-hieu']) {
      await request(enabled).get(path).expect(200).expect('Permissions-Policy', 'camera=(self), microphone=(self)');
    }
    for (const path of ['/tu-dien']) {
      await request(enabled).get(path).expect(200).expect('Permissions-Policy', 'camera=(), microphone=()');
    }
  });

  it('V126 grants same-origin camera on HTML app documents, never RSC or mutations', async () => {
    const cameraApp = await createApp();
    const camera = '/app/giao-tiep/ky-hieu-thanh-giong-noi';
    for (const method of ['get', 'head'] as const) {
      await request(cameraApp)[method](camera).expect(200)
        .expect('Permissions-Policy', 'camera=(self), microphone=(self)');
      await request(cameraApp)[method](camera + '?from=home').expect(200)
        .expect('Permissions-Policy', 'camera=(self), microphone=(self)');
      await request(cameraApp)[method](camera).set('RSC', '1').expect(200)
        .expect('Permissions-Policy', 'camera=(), microphone=(self)');
    }
    await request(cameraApp).get('/app/giao-tiep').expect(200)
      .expect('Permissions-Policy', 'camera=(self), microphone=(self)');
    await request(cameraApp).post(camera).expect(405)
      .expect('Permissions-Policy', 'camera=(), microphone=(self)');
    const count = hits.length;
    for (const path of [
      camera + '/extra', camera + '/', camera.toUpperCase(), camera + '%2f', camera.replace('/ky-', '%2fky-'),
    ]) {
      for (const method of ['get', 'head'] as const) {
        const response = await request(cameraApp)[method](path);
        expect(response.headers['permissions-policy']).toBeUndefined();
      }
    }
    expect(hits).toHaveLength(count);
  });

  it('returns 404 for removed Flutter routes', async () => {
    const count = hits.length;
    for (const path of ['/legacy-web', '/legacy-web/', '/fallback-flutter-route']) {
      const html = await request(enabled).get(path).expect(404);
      const head = await request(enabled).head(path).expect(404);
      expect(html.headers['permissions-policy']).toBeUndefined();
      expect(head.headers['permissions-policy']).toBeUndefined();
    }
    expect(hits).toHaveLength(count);
  });

  it('keeps neighboring paths and auth document POSTs away from Next', async () => {
    const count = hits.length;
    for (const path of ['/dang-nhap/x', '/dang-ky-extra', '/QUEN-MAT-KHAU', '/dat-lai-mat-khau/x', '/dat-lai-mat-khau%2f', '/DAT-LAI-MAT-KHAU']) {
      await request(enabled).get(path).expect(404);
    }
    for (const path of authPaths) {
      await request(enabled).post(path).send({ test: true }).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    }
    expect(hits).toHaveLength(count);
  });

  it('admits only the exact app documents and keeps them uncached', async () => {
    for (const path of ['/app', '/app/', '/app/tu-dien', '/app/tu-dien/', '/app/tu-dien/kham-pha', '/app/tu-dien/0123456789abcdef01234567']) {
      await request(enabled).get(path).expect(200, /Next shell/).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)).toMatchObject({ url: path, method: 'GET' });
    }
    await request(enabled).head('/app/').expect(200).expect('Cache-Control', 'no-store');
    expect(hits.at(-1)).toMatchObject({ url: '/app/', method: 'HEAD' });
    await request(enabled).head('/app/tu-dien/0123456789ABCDEF01234567/').expect(200).expect('Cache-Control', 'no-store');
    expect(hits.at(-1)).toMatchObject({ url: '/app/tu-dien/0123456789ABCDEF01234567/', method: 'HEAD' });
    const count = hits.length;
    for (const path of [
      '/app/unknown', '/App', '/app-extra', '/app/%2fapi', '/app//',
      '/app/tu-dien/unknown', '/app/tu-dien/0123456789abcdef01234567/extra', '/app/tu-dien-extra', '/app/tu-dien/%2e%2e',
      '/app/tu-dien/kham-pha/', '/app/tu-dien/kham-pha/extra', '/app/tu-dien/kham-pha-other', '/app/tu-dien/%6bham-pha',
    ]) {
      await request(enabled).get(path).expect(404);
    }
    for (const path of ['/app', '/app/tu-dien', '/app/tu-dien/kham-pha', '/app/tu-dien/0123456789abcdef01234567']) {
      await request(enabled).post(path).send({ test: true }).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    }
    expect(hits).toHaveLength(count);
  });

  it('forwards review and moderation documents without widening the app allowlist', async () => {
    const app = await createApp();
    for (const path of [
      '/app/quan-tri/duyet-noi-dung', '/app/tu-dien/on-tap',
      '/app/tu-dien/on-tap/hom-nay', '/app/tu-dien/so-loi',
      '/app/tu-dien/on-tap/0123456789abcdef01234567',
      '/app/tu-dien/on-tap/0123456789ABCDEF01234567?mode=recall',
      '/app/tu-dien/on-tap/cau', '/app/tu-dien/chu-de/0123456789abcdef01234567/cau',
    ]) {
      await request(app).get(path).expect(200, /Next shell/).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)?.url).toBe(path);
      await request(app).head(path).expect(200).expect('Cache-Control', 'no-store');
      await request(app).post(path).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    }
    const count = hits.length;
    for (const path of [
      '/app/quan-tri/duyet-noi-dung/', '/app/quan-tri/duyet-noi-dung-extra',
      '/app/quan-tri/duyet-noi-dung/0123456789abcdef01234567', '/app/quan-tri/unknown',
      '/app/tu-dien/on-tap/cau/', '/app/tu-dien/chu-de/0123456789abcdef01234567/cau/x', '/app/tu-dien/chu-de/not-an-id/cau',
      '/app/tu-dien/on-tap/', '/app/tu-dien/on-tap-extra', '/app/tu-dien/on-tap/not-an-id',
      '/app/tu-dien/on-tap/hom-nay/', '/app/tu-dien/on-tap/hom-nay-extra', '/app/tu-dien/on-tap/hom-nay/x',
      '/app/tu-dien/so-loi/', '/app/tu-dien/so-loi-extra', '/app/tu-dien/so-loi/x',
      '/app/tu-dien/on-tap/0123456789abcdef0123456', '/app/tu-dien/on-tap/0123456789abcdef012345670',
      '/app/tu-dien/on-tap/0123456789abcdef0123456g', '/app/tu-dien/on-tap/0123456789abcdef01234567/extra',
      '/app/tu-dien/on-tap/0123456789abcdef0123456%37', '/app/tu-dien/on-tap%2f0123456789abcdef01234567',
    ]) {
      await request(app).get(path).expect(404);
      await request(app).head(path).expect(404);
    }
    const server = createServer(app);
    const origin = await listen(server);
    try {
      for (const path of ['/app/tu-dien/on-tap/%2e%2e/tien-do', '/app/quan-tri/duyet-noi-dung/../tai-khoan']) {
        const response = await rawRequest(origin, path);
        expect(response.statusCode).toBe(404);
        expect(await readBody(response)).not.toBe('Next shell');
      }
    } finally { await close(server); }
    expect(hits).toHaveLength(count);
  });

  it('serves exact studying and topic documents for GET and HEAD only', async () => {
    const studying = '/app/tu-dien/dang-hoc';
    const topic = '/app/tu-dien/chu-de/0123456789ABCDEF01234567';
    const history = '/app/tu-dien/lich-su-hoc-tap';
    const insights = '/app/tu-dien/tien-do';
    const collections = '/app/tu-dien/bo-suu-tap';
    const save = `${collections}/them/0123456789ABCDEF01234567`;
    for (const path of [studying, topic, `${topic}?study=1`, history, `${history}?entryId=0123456789ABCDEF01234567`, insights, collections, save]) {
      await request(enabled).get(path).expect(200, /Next shell/).expect('Cache-Control', 'no-store');
      await request(enabled).head(path).expect(200).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)).toMatchObject({ url: path, method: 'HEAD' });
      await request(enabled).post(path).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    }
    const count = hits.length;
    for (const path of [
      `${studying}/`, `${studying}/extra`, `${studying}-extra`, `${topic}/`, `${topic}/extra`,
      `${topic}0`, `${topic.slice(0, -1)}g`, `${topic.slice(0, -1)}%37`,
      `${topic.replace('/chu-de/', '/chu-de%2f')}`, '/app/tu-dien/%64ang-hoc',
      `${history}/`, `${history}/extra`, `${history}-extra`, '/app/tu-dien/%6Cich-su-hoc-tap',
      `${insights}/`, `${insights}/extra`, `${insights}-extra`, '/app/tu-dien/%74ien-do',
        `${collections}/`, `${collections}-extra`, `${collections}/0123456789abcdef01234567/extra`,
        `${save}/`, `${save}/extra`, `${save}0`, `${save.slice(0, -1)}g`,
        `${save.replace('/them/', '/them%2f')}`, `${save.slice(0, -1)}%37`,
    ]) {
      await request(enabled).get(path).expect(404);
    }
    expect(hits).toHaveLength(count);
  });

  it('forwards only the newly migrated collection, account and library documents', async () => {
    const app = await createApp();
    const id = '0123456789abcdef01234567';
    const shareCode = '0123456789abcdef0123456789abcdef';
    const collection = `/app/tu-dien/bo-suu-tap/${id}`;
    for (const path of [
      collection, `${collection}/them`, `${collection}/tu-rieng`,
      '/app/tu-dien/bo-suu-tap/kham-pha', `/app/tu-dien/bo-suu-tap/chia-se/${shareCode}`,
      '/app/tu-dien/so-loi', '/app/tu-dien/on-tap/hom-nay', '/app/quan-tri/hoc-tap',
      '/app/tu-dien/yeu-thich', '/app/tu-dien/on-tap', `/app/tu-dien/on-tap/${id}`,
      '/app/ho-so/giao-vien', '/en/app/ho-so/giao-vien', '/app/quan-tri/giao-vien', '/en/app/quan-tri/giao-vien', '/app/ho-so', '/app/ho-so/chuyen-tai-khoan', '/app/ho-so/chinh-sua', '/app/ho-so/mat-khau', '/app/ho-so/quyen-rieng-tu', '/app/ho-so/giong-doc', '/app/ho-so/giao-dien', '/app/ho-so/dong-bo', '/app/ho-so/lich-hoc', '/app/ho-so/thong-tin', '/app/thong-bao',
      '/app/giao-tiep', '/app/giao-tiep/ky-hieu-thanh-giong-noi', '/app/giao-tiep/giong-noi-thanh-ky-hieu', '/app/hoi-thoai', `/app/hoi-thoai/${id}`,
      '/app/quay-demo',
      '/app/quan-tri', '/app/quan-tri/noi-dung', `/app/quan-tri/noi-dung/${id}`, '/app/quan-tri/nguoi-dung', `/app/quan-tri/nguoi-dung/${id}`,
      '/app/quan-tri/tai-khoan', '/app/quan-tri/vai-tro', '/app/quan-tri/tu-dien', '/app/quan-tri/danh-muc', '/app/quan-tri/phien-dang-nhap',
      '/app/quan-tri/bo-suu-tap', `/app/quan-tri/bo-suu-tap/${id}`,
    ]) {
      await request(app).get(path).set('Cookie', 'signvoice_refresh=fixture').expect(200, /Next shell/).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)).toMatchObject({ url: path, method: 'GET' });
      expect(hits.at(-1)?.headers.cookie).toBeUndefined();
    }
    await request(app).post(collection).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).post('/app/tu-dien/bo-suu-tap/kham-pha').expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).post(`/app/tu-dien/bo-suu-tap/chia-se/${shareCode}`).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).post(`${collection}/tu-rieng`).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).post('/app/ho-so/chuyen-tai-khoan').expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).head('/app/ho-so/chuyen-tai-khoan').expect(200).expect('Cache-Control', 'no-store');
    await request(app).post('/app/quan-tri/tai-khoan').expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    const count = hits.length;
    for (const path of [`${collection}g`, `${collection}/them/extra`, `${collection}/tu-rieng/`, `${collection}/tu-rieng/extra`,
      '/app/tu-dien/bo-suu-tap/kham-pha/', '/app/tu-dien/bo-suu-tap/kham-pha/extra', '/app/tu-dien/bo-suu-tap/chia-se',
      `/app/tu-dien/bo-suu-tap/chia-se/${shareCode.toUpperCase()}`, `/app/tu-dien/bo-suu-tap/chia-se/${shareCode.slice(1)}`,
      `/app/tu-dien/bo-suu-tap/chia-se/${shareCode}0`, `/app/tu-dien/bo-suu-tap/chia-se/${shareCode}/extra`,
      `/app/tu-dien/bo-suu-tap/chia-se/${shareCode.slice(0, -1)}g`, '/app/ho-so/giao-vien/', '/app/ho-so/giao-vien/extra', '/app/quan-tri/giao-vien/', '/app/quan-tri/giao-vien/extra', '/app/quan-tri/giao-vienx', '/app/ho-so/other', '/app/ho-so/chuyen-tai-khoan/', '/app/ho-so/chuyen-tai-khoan/extra', '/app/ho-so/chuyen-tai-khoanx', '/app/ho-so/xchuyen-tai-khoan', '/app/ho-so/%63huyen-tai-khoan', '/x/app/ho-so/chuyen-tai-khoan', '/app/ho-so/giong-doc/extra', '/app/ho-so/dong-bo/', '/app/ho-so/lich-hoc/', '/app/ho-so/thong-tin/x', '/app/thong-bao/extra', '/app/tu-dien/on-tap/unknown',
      '/app/giao-tiep/extra', '/app/giao-tiep/ky-hieu-thanh-giong-noi/', '/app/giao-tiep/giong-noi-thanh-ky-hieu/extra', '/app/hoi-thoai/unknown', `/app/hoi-thoai/${id}/extra`,
      '/app/quay-demo/x', '/app/quay-demo/', '/app/quay-demox', '/app/%71uay-demo',
      '/app/quan-tri/', '/app/quan-tri/extra', '/app/quan-tri/noi-dung/', `/app/quan-tri/noi-dung/${id}/extra`, '/app/quan-tri/nguoi-dung/unknown',
      '/app/quan-tri/tai-khoan/', `/app/quan-tri/tai-khoan/${id}`, '/app/quan-tri/vai-tro/extra', '/app/quan-tri/tu-dien/', '/app/quan-tri/danh-muc/extra',
      '/app/quan-tri/phien-dang-nhap/', '/app/quan-tri/bo-suu-tap/', '/app/quan-tri/bo-suu-tap/unknown', `/app/quan-tri/bo-suu-tap/${id}/extra`, `/app/quan-tri/bo-suu-tap/${id}0`,
      '/app/ho-so/giao-dien/extra', '/app/ho-so/giao-dien/', `/app/hoi-thoai/${id.slice(1)}`, `/app/hoi-thoai/${id}0`,
      `/app/quan-tri/noi-dung/${id.slice(1)}`, `/app/quan-tri/nguoi-dung/${id}0`, `/app/hoi-thoai/${id.slice(0, -2)}%2f1`, '/app/quan-tri%2fnoi-dung']) {
      await request(app).get(path).expect(404);
    }
    expect(hits).toHaveLength(count);
  });

  it('serves the public shared collection page only for an exact code and keeps it out of indexes', async () => {
    const app = await createApp();
    app.set('trust proxy', 'loopback');
    const code = '0123456789abcdef0123456789abcdef';
    const shared = `/bo-suu-tap/chia-se/${code}`;
    for (const method of ['get', 'head'] as const) {
      const page = await request(app)[method](shared).set('Cookie', 'signvoice_refresh=fixture').set('Authorization', 'Bearer fixture')
        .expect(200).expect('Cache-Control', 'no-store').expect('X-Robots-Tag', 'noindex, nofollow').expect('Referrer-Policy', 'no-referrer')
        .expect('Permissions-Policy', 'camera=(), microphone=()');
      expect(page.headers['set-cookie']).toBeUndefined();
      expect(page.headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+';/);
      expect(page.headers['content-security-policy']).toContain("img-src 'self';");
      expect(hits.at(-1)).toMatchObject({ url: shared, method: method.toUpperCase() });
      expect(hits.at(-1)?.headers.cookie).toBeUndefined();
      expect(hits.at(-1)?.headers.authorization).toBeUndefined();
    }
    const count = hits.length;
    await request(app).post(shared).send({ test: true }).expect(405).expect('Allow', 'GET, HEAD, OPTIONS');
    await request(app).options(shared).set('Origin', 'https://other.example').expect(405);
    for (const path of [
      '/bo-suu-tap', '/bo-suu-tap/chia-se', '/bo-suu-tap/chia-se/', '/bo-suu-tap/kham-pha', `${shared}/`, `${shared}/extra`, `${shared}0`,
      shared.slice(0, -1), `${shared.slice(0, -1)}g`, `${shared.slice(0, -1)}%66`, `/bo-suu-tap/chia-se/${code.toUpperCase()}`,
      `/BO-SUU-TAP/chia-se/${code}`, `/bo-suu-tap%2fchia-se/${code}`, `/x/bo-suu-tap/chia-se/${code}`, `${shared}%0a`, `/chia-se/${code}`,
      `/bo-suu-tap/chia-se/${code.slice(0, 24)}`,
    ]) {
      const response = await request(app).get(path).expect(404);
      expect(response.headers['x-robots-tag'], path).toBeUndefined();
    }
    expect(hits).toHaveLength(count);
    expect((await request(app).get('/tu-dien')).headers['x-robots-tag']).toBeUndefined();

    for (let i = 0; i < 60; i++) await request(app).get(shared).set('X-Forwarded-For', '192.0.2.44').expect(200);
    await request(app).get(shared).set('X-Forwarded-For', '192.0.2.44').expect(429);
    await request(app).get('/tu-dien').set('X-Forwarded-For', '192.0.2.44').expect(429);
  });

  it('redirects only exact old shared collection paths to the public page', async () => {
    const code = '0123456789abcdef0123456789abcdef';
    const count = hits.length;
    for (const path of [`/collections/shared/${code}`, `/collections/shared/${code}/`, `/collections/shared/${code}?next=https://elsewhere.test`]) {
      await request(enabled).get(path).expect(308).expect('Location', `/bo-suu-tap/chia-se/${code}`)
        .expect('Cache-Control', 'no-store').expect('X-Robots-Tag', 'noindex, nofollow');
      await request(enabled).head(path).expect(308).expect('Location', `/bo-suu-tap/chia-se/${code}`);
    }
    for (const path of [`/collections/shared/${code.toUpperCase()}`, `/collections/shared/${code}0`, `/collections/shared/${code}/x`,
      `/collections/shared/${code.slice(1)}`, '/collections/shared', '/collections/discover', `/collections/shared//${code}`]) {
      const response = await request(enabled).get(path);
      expect(response.headers.location, path).toBeUndefined();
    }
    expect((await request(enabled).post(`/collections/shared/${code}`)).headers.location).toBeUndefined();
    expect((await request(disabled).get(`/collections/shared/${code}`)).headers.location).toBeUndefined();
    expect(hits).toHaveLength(count);
  });

  it('preserves only redirects to allowed same-origin auth documents', async () => {
    await request(enabled).get('/dang-nhap?redirect=allowed').expect(307)
      .expect('Location', '/dang-ky?from=login#form');
    for (const target of ['nested', 'external']) {
      const response = await request(enabled).get(`/dang-nhap?redirect=${target}`).expect(307);
      expect(response.headers.location).toBeUndefined();
    }
  });

  it('rejects malformed Next paths and leaves differently spelled routes with Express', async () => {
    const count = hits.length;
    const server = createServer(enabled);
    const origin = await listen(server);
    try {
      for (const url of ['/tu-dien/%2e%2e', '/tu-dien/%2E%2e', '/tu-dien/..%2f',
        '/tu-dien/a/../..', '/tu-dien//x', '/tu-dien/%5c', '/tu-dien/%00', '/tu-dien/end%']) {
        const res = await rawRequest(origin, url);
        await readBody(res);
        expect(res.statusCode, url).toBe(400);
      }
      for (const url of ['//tu-dien', '/TU-DIEN']) {
        const res = await rawRequest(origin, url);
        await readBody(res);
        expect(res.statusCode, url).toBe(404);
      }
    } finally {
      await close(server);
    }
    expect(hits).toHaveLength(count);
  });

  it('proxies Conveyor absolute-form targets under the same document and path protections', async () => {
    const server = createServer(await createApp());
    const origin = await listen(server);
    try {
      const cameraPath = '/app/giao-tiep/ky-hieu-thanh-giong-noi';
      const response = await rawRequest(origin, `https://fixture.conveyor.cloud${cameraPath}?from=fixture`);
      expect(await readBody(response)).toBe('Next shell');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['content-security-policy']).toContain("'nonce-");
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers.ratelimit).toBeDefined();
      expect(response.headers['permissions-policy']).toBe('camera=(self), microphone=(self)');
      expect(hits.at(-1)?.url).toBe(`${cameraPath}?from=fixture`);
      const count = hits.length;
      for (const [target, status] of [
        [`${origin}/tu-dien/%2e%2e/tu-dien`, 400],
        ['http://x/api/v1/not-a-next-page', 404],
        ['http://x//', 404],
        ['http://x/app/unknown', 404],
      ] as const) {
        const rejected = await rawRequest(origin, target);
        const body = await readBody(rejected);
        expect(rejected.statusCode, target).toBe(status);
        expect(body, target).not.toBe('Next shell');
      }
      const post = await rawRequest(origin, 'http://x/tu-dien', 'POST');
      await readBody(post);
      expect(post.statusCode).toBe(405);
      expect(post.headers.allow).toBe('GET, HEAD, OPTIONS');
      expect(hits).toHaveLength(count);

      const root = await rawRequest(origin, 'http://x?q');
      expect(await readBody(root)).toBe('Next shell');
      expect(root.statusCode).toBe(200);
      expect(root.headers.ratelimit).toBeDefined();
      expect(hits.at(-1)?.url).toBe('/?q');
    } finally {
      await close(server);
    }
  });

  it('streams the entire 6 KB response after timely headers and preserves static caching', async () => {
    const res = await request(enabled).get('/_next/static/slow.js').timeout({ deadline: 7000 }).expect(200);
    expect(res.text).toBe('x'.repeat(6000));
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    await request(enabled).get('/tu-dien').expect('Cache-Control', 'no-store');
    await request(enabled).get('/_next/image').expect('Cache-Control', 'no-store');
  });

  it('passes compressed static bytes, negotiation and validators through unchanged', async () => {
    const server = enabled.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const incoming = await rawRequest(`http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        '/_next/static/encoded.js', 'GET', {'Accept-Encoding': 'gzip'});
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
      expect(gunzipSync(Buffer.concat(chunks)).toString()).toBe('window.learning = true;');
      expect(incoming.headers['content-encoding']).toBe('gzip');
      expect(incoming.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(incoming.headers.etag).toBe('"compressed-asset"');
      expect(incoming.headers.vary).toContain('Accept-Encoding');
      expect(hits.at(-1)?.headers['accept-encoding']).toBe('gzip');
    } finally {await close(server);}
  });

  it('assigns a request ID and logs one access line without query or headers', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const res = await request(enabled).get('/tu-dien?token=private-query').set({
        'X-Request-ID': 'client-id', Authorization: 'Bearer private-header',
      }).expect(200);
      expect(res.headers['x-request-id']).toMatch(/^req_/);
      expect(hits.at(-1)?.headers['x-request-id']).toBe(res.headers['x-request-id']);
      const lines = log.mock.calls.flat();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(res.headers['x-request-id']);
      expect(lines[0]).toContain('GET');
      expect(lines[0]).toContain('/tu-dien');
      expect(lines[0]).toContain('200');
      expect(lines[0]).not.toMatch(/token|private-query|private-header|client-id/);
    } finally {
      log.mockRestore();
    }
  });

  it('shares the 60-request per-client HTML budget across auth pages and the public site', async () => {
    const app = await createApp();
    app.set('trust proxy', 'loopback');
    const protectedPaths = [...authPaths, '/app'];
    for (const path of protectedPaths) {
      await request(app).get(path).set('X-Forwarded-For', '192.0.2.10').expect(200, /Next shell/);
    }
    for (let i = protectedPaths.length; i < 60; i++) {
      await request(app).get('/tu-dien').set('X-Forwarded-For', '192.0.2.10').expect(200);
    }
    const count = hits.length;
    for (const path of ['/', ...protectedPaths]) {
      const limited = await request(app).get(path).set('X-Forwarded-For', '192.0.2.10').expect(429);
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    }
    await request(app).get('/api/v1/auth/me').set('X-Forwarded-For', '192.0.2.10').expect(401);
    expect(hits).toHaveLength(count);
    await request(app).get('/_next/static/main.js').set('X-Forwarded-For', '192.0.2.10').expect(200);
    await request(app).get('/').set('X-Forwarded-For', '192.0.2.11').expect(200);
  });

  it('rejects a fifth upstream request and releases capacity when streams finish', async () => {
    const server = createServer(enabled);
    const origin = await listen(server);
    try {
      const active = await Promise.all(Array.from({ length: 4 }, () => rawRequest(origin, '/tu-dien/hold')));
      const saturated = await rawRequest(origin, '/tu-dien');
      await readBody(saturated);
      expect(saturated.statusCode).toBe(503);
      expect(held).toHaveLength(4);
      const assets = await Promise.all(Array.from({ length: 10 }, (_, index) =>
        rawRequest(origin, `/_next/static/chunk-${index}.js`)));
      expect(assets.map(response => response.statusCode)).toEqual(Array<number>(10).fill(200));
      await Promise.all(assets.map(readBody));
      await request(enabled).get('/health/live').expect(200);
      held.forEach(response => response.end('released'));
      expect(await Promise.all(active.map(readBody))).toEqual(Array<string>(4).fill('released'));
      await request(enabled).get('/tu-dien').expect(200);
    } finally {
      held.splice(0).forEach(response => response.end());
      await close(server);
    }
  });

  it('gives sitemap requests one slot independent of the four document slots', async () => {
    const server = createServer(enabled);
    const origin = await listen(server);
    try {
      const sitemap = await rawRequest(origin, '/sitemap.xml?hold');
      expect(sitemap.statusCode).toBe(200);
      await request(enabled).get('/sitemap.xml').expect(503);
      const docs = await Promise.all(Array.from({ length: 4 }, () => rawRequest(origin, '/tu-dien/hold')));
      expect(docs.map(response => response.statusCode)).toEqual([200, 200, 200, 200]);
      heldSitemap?.end('sitemap');
      expect(await readBody(sitemap)).toBe('sitemap');
      await request(enabled).get('/sitemap.xml').expect(200);
      held.forEach(response => response.end('released'));
      await Promise.all(docs.map(readBody));
    } finally {
      heldSitemap?.end();
      heldSitemap = undefined;
      held.splice(0).forEach(response => response.end());
      await close(server);
    }
  });

  it('redirects only recognized legacy dictionary URLs when Next is enabled', async () => {
    await request(enabled).get('/dictionary?next=https://elsewhere.test').expect(308).expect('Location', '/tu-dien').expect('Cache-Control', 'no-store');
    await request(enabled).head('/dictionary/').expect(308).expect('Location', '/tu-dien');
    for (const url of ['/dictionaryx', '/x/dictionary', '/dictionary%2f', '/Dictionary']) {
      const response = await request(enabled).get(url);
      expect(response.headers.location, url).toBeUndefined();
    }
    const posted = await request(enabled).post('/dictionary');
    expect(posted.headers.location).toBeUndefined();
    await request(enabled).get('/dictionary/browse?search=xin+chao&next=https://elsewhere.test')
      .expect(308).expect('Location', '/tu-dien?search=xin+chao');
    await request(enabled).get('/dictionary/0123456789ABCDEF01234567')
      .expect(308).expect('Location', '/tu-dien/0123456789abcdef01234567');
    await request(enabled).get('/dictionary/elsewhere').expect(404);
    await request(disabled).get('/dictionary/browse').expect(404);
  });

  it.each(['development', 'test', 'production'])('rejects unknown app paths in %s', async mode => {
    const previous = { isDevelopment: env.isDevelopment, isProduction: env.isProduction, isTest: env.isTest };
    try {
      Object.assign(env, { isDevelopment: mode === 'development', isProduction: mode === 'production', isTest: mode === 'test' });
      const app = await createApp();
      for (const url of ['/app/unknown', '/app/tu-dien/unknown', '/app/giao-tiep/ky-hieu-thanh-giong-noi/extra']) {
        await request(app).get(url).expect(404);
        await request(app).head(url).expect(404);
      }
      await request(app).options('/app/unknown').set('Origin', previewOrigin).expect(404);
    } finally { Object.assign(env, previous); }
  });

  it('keeps API, AI, media, health, docs, chooser, and policies with Express', async () => {
    const count = hits.length;
    for (const url of [
      '/api/v1', '/api/v1/auth/me', '/sign-ai/health', '/sign-ai/v1/stream',
      '/sign-media/no-match.mp4', '/user-media/avatars/not-a-user/file.jpg',
      '/health', '/health/live', '/health/ready', '/api-docs', '/api-docs.json',
      '/.well-known/assetlinks.json', '/auth/reset-password',
      '/api/v1/auth/oauth/google/callback', '/api/v1/auth/oauth/facebook/callback',
      '/oauth-complete', '/privacy', '/data-deletion', '/legacy-web',
      '/tu-dien-extra', '/_next-extra/main.js',
    ]) {
      const headers = url.startsWith('/sign-media/') ? { Range: 'bytes=0-5' } : {};
      const baseline = await request(disabled).get(url).set(headers);
      const proxied = await request(enabled).get(url).set(headers);
      expect(proxied.status, url).toBe(baseline.status);
      expect(proxied.text, url).not.toContain('Next shell');
    }
    await request(enabled).get('/data-deletion').expect(200, /href="\/dang-nhap"/);
    for (const url of ['/api-docs/', '/privacy', '/auth/reset-password']) {
      const document = await request(enabled).get(url).expect(200).expect('Content-Type', /html/);
      expect(document.headers['content-security-policy']).toContain("'unsafe-inline'");
      expect(document.headers['content-security-policy']).not.toMatch(/wasm-unsafe-eval|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com/);
    }
    await request(enabled).get('/api-docs/').expect(200, /SignVoice API Documentation/);
    await request(enabled).get('/legacy-web').expect(404);

    const server = createServer(enabled);
    enabled.locals.attachAiUpgrade(server);
    const address = await listen(server);
    try {
      const socket = new WebSocket(address.replace(/^http/, 'ws') + '/sign-ai/v1/stream');
      const [error] = await once(socket, 'error');
      expect(String(error)).toContain('403');
    } finally {
      await close(server);
    }
    expect(hits).toHaveLength(count);
  });

  it('strips credentials, forwarding metadata and hop headers and gives Next its own CORS and CSP', async () => {
    const res = await request(enabled).get('/tu-dien').set({
      Cookie: 'refreshToken=private',
      Authorization: 'Bearer private',
      'Proxy-Authorization': 'Basic private',
      Forwarded: 'for=127.0.0.2',
      'X-Forwarded-For': '127.0.0.2',
      'X-Forwarded-Host': 'client.example',
      'X-Forwarded-Proto': 'https',
      'X-Real-IP': '127.0.0.2',
      'CF-Connecting-IP': '127.0.0.2',
      'X-Middleware-Subrequest': 'middleware',
      'X-Nonce': 'client-supplied',
      Origin: previewOrigin,
      Connection: 'next-url',
      'Next-Url': '/private',
      RSC: '1',
    }).expect(200);
    const headers = hits.at(-1)?.headers;
    expect(headers).toMatchObject({ rsc: '1', host: new URL(env.NEXT_PROXY_ORIGIN!).host });
    for (const header of ['cookie', 'authorization', 'proxy-authorization', 'forwarded', 'x-forwarded-for',
      'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'cf-connecting-ip', 'origin', 'next-url', 'x-middleware-subrequest']) {
      expect(headers).not.toHaveProperty(header);
    }
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBe(previewOrigin);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers.vary.toLowerCase()).toContain('origin');
    expect(res.headers.vary.toLowerCase()).toContain('rsc');
    expect(res.headers['content-security-policy']).toContain("connect-src 'self'");
    expect(res.headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(res.headers['content-security-policy']).not.toMatch(/script-src [^;]*unsafe-inline|wasm-unsafe-eval|upgrade-insecure-requests|default-src \*/);
    expect(headers?.['x-nonce']).not.toBe('client-supplied');
    expect(res.headers['content-security-policy']).toContain(`'nonce-${headers?.['x-nonce']}'`);
    expect(headers?.['content-security-policy']).toBe(res.headers['content-security-policy']);
    expect(res.headers['permissions-policy']).toBe('camera=(), microphone=()');
    expect(res.headers['cache-control']).toBe('no-store');
    const count = hits.length;
    const preflight = await request(enabled).options('/tu-dien').set({
      Origin: previewOrigin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'RSC',
    }).expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(previewOrigin);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/rsc/i);
    expect(hits).toHaveLength(count);
    const foreign = await request(enabled).get('/tu-dien').set('Origin', 'https://other.example').expect(200);
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
    const api = await request(enabled).get('/health/live').set('Origin', previewOrigin).expect(200);
    expect(api.headers['access-control-allow-credentials']).toBe('true');
    expect(api.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
  });

  it('returns bounded 503 for Next failures while leaving Express live', async () => {
    const stalledOrigin = await listen(stalled);
    env.NEXT_PROXY_ORIGIN = stalledOrigin;
    const app = await createApp();
    const outage = request(app).get('/tu-dien').timeout({ deadline: 3500 }).expect(503);
    await Promise.all([outage, request(app).get('/health/live').expect(200)]);
    await close(stalled);
    await request(app).get('/').timeout({ deadline: 3500 }).expect(503);
    await request(app).get('/legacy-web').expect(404);
  });

  it('bounds stalled public catalog documents and client transitions to the regular header deadline', async () => {
    await Promise.all([
      request(enabled).get('/tu-dien?search=slow').expect(503, /Không tải được kết quả/),
      request(enabled).get('/tu-dien?search=slow').set('RSC', '1').expect(503),
    ]);
  });

  it('fails closed for an invalid configured origin', async () => {
    for (const target of ['', 'http://192.0.2.1:3002', 'http://127.0.0.1:99999', 'http://127.0.0.1:3002/tu-dien',
      'https://127.0.0.1:3002', 'http://name:secret@127.0.0.1:3002', `http://127.0.0.1:${env.PORT}`]) {
      env.NEXT_PROXY_ORIGIN = target;
      await expect(createApp()).rejects.toThrow(/NEXT_PROXY_ORIGIN/);
    }
  });

  it('redirects the legacy admin sessions document at the container ingress', async () => {
    const response = await request(enabled).get('/admin/sessions').expect(302);
    expect(response.headers.location).toBe('/app/quan-tri/phien-dang-nhap');
    await request(enabled).post('/admin/sessions').expect(404);
  });
  it('forwards only an allowlisted locale cookie, never auth or spoofed locale headers', async () => {
    const { default: express } = await import('express');
    const { createNextPublicProxy } = await import('../src/next-public-proxy');
    const app = express();
    app.use(createNextPublicProxy(new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`), [previewOrigin]));
    for (const locale of ['vi', 'en']) {
      const page = await request(app).get('/en').set('Cookie', `auth=secret; signvoice-locale=${locale}; signvoice_refresh=secret`)
        .set('X-Next-Intl-Locale', 'fr').set('X-Forwarded-Host', 'evil.example').expect(200);
      expect(hits.at(-1)?.headers.cookie).toBe(`signvoice-locale=${locale}`);
      expect(hits.at(-1)?.headers['x-next-intl-locale']).toBeUndefined();
      expect(hits.at(-1)?.headers['x-forwarded-host']).toBeUndefined();
      expect(page.headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+';/);
      expect(page.headers['set-cookie']).toBeUndefined();
    }
    for (const cookie of ['signvoice-locale=fr', 'signvoice-locale=', 'signvoice-locale=EN', 'signvoice-locale=en%3Bsecret', 'signvoice-locale=en; signvoice-locale=vi']) {
      await request(app).get('/en').set('Cookie', cookie).expect(200);
      expect(hits.at(-1)?.headers.cookie).toBeUndefined();
    }
  });

  it('admits English public, auth and allowlisted app documents, with no prefixed API or assets', async () => {
    const { default: express } = await import('express');
    const { createNextPublicProxy } = await import('../src/next-public-proxy');
    const app = express();
    app.use(createNextPublicProxy(new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`), [previewOrigin]));
    for (const path of ['/en', '/en/', '/en/app', '/en/app/ho-so', '/en/app/thong-bao', '/en/app/tu-dien/on-tap/hom-nay', '/en/app/quan-tri', '/en/tu-dien', '/en/tu-dien/0123456789abcdef01234567', ...authPaths.map(path => `/en${path}`)]) {
      await request(app).get(path).expect(200, /Next shell/).expect('Cache-Control', 'no-store');
      expect(hits.at(-1)?.url).toBe(path);
      await request(app).head(path).expect(200);
      await request(app).post(path).expect(405);
    }
    const count = hits.length;
    for (const path of ['/en/app/unknown', '/en/app/ho-so/unknown', '/en/api/v1/users/settings', '/en/_next/static/x.js', '/en/dang-nhap/x', '/EN', '/en-extra', '/en//', '/en/robots.txt']) {
      await request(app).get(path).expect(404);
    }
    expect(hits).toHaveLength(count);
  });
});

describe('Next proxy admission queue', () => {
  async function fixture(maxActive = 4, queueMax = 4, queueWaitMs = 1000) {
    const held: ServerResponse[] = [];
    const paths: string[] = [];
    const upstream = createServer((req, res) => {
      paths.push(req.url!);
      held.push(res);
      res.writeHead(200).flushHeaders();
    });
    const previous = { ...env };
    Object.assign(env, { NEXT_PROXY_ENABLED: true, NEXT_PROXY_ORIGIN: await listen(upstream),
      NEXT_PROXY_MAX_ACTIVE: maxActive, NEXT_PROXY_QUEUE_MAX: queueMax, NEXT_PROXY_QUEUE_WAIT_MS: queueWaitMs });
    let app: Application;
    try { app = await createApp(); } finally { Object.assign(env, previous); }
    let received = 0;
    let closed = 0;
    const server = createServer((req, res) => {
      received++;
      res.once('close', () => closed++);
      app(req, res);
    });
    const origin = await listen(server);
    const start = (index: number) => {
      let client: ReturnType<typeof httpRequest>;
      const response = new Promise<IncomingMessage>((resolve, reject) => {
        client = httpRequest(`${origin}/app/quan-tri?i=${index}`, {
          headers: index % 2 ? { RSC: '1', 'Next-Router-Prefetch': '1' } : {},
        }, resolve).once('error', reject);
        client.end();
      });
      void response.catch(() => {});
      return { response, abort: () => client.destroy() };
    };
    return { held, paths, start,
      received: (count: number) => vi.waitFor(() => expect(received).toBe(count)),
      closed: (count: number) => vi.waitFor(() => expect(closed).toBe(count)),
      close: async () => { await close(server); await close(upstream); },
    };
  }

  it('serves eight concurrent requests in FIFO order with only four active upstreams', async () => {
    const f = await fixture();
    try {
      const clients = Array.from({ length: 8 }, (_, index) => f.start(index));
      await f.received(8);
      await vi.waitFor(() => expect(f.held).toHaveLength(4));
      for (let index = 0; index < 8; index++) {
        const response = await clients[index].response;
        expect(response.statusCode).toBe(200);
        f.held[index].end(`done-${index}`);
        expect(await readBody(response)).toBe(`done-${index}`);
        if (index < 4) await vi.waitFor(() => expect(f.held).toHaveLength(5 + index));
      }
      expect(f.paths).toEqual(Array.from({ length: 8 }, (_, index) => `/app/quan-tri?i=${index}`));
    } finally { await f.close(); }
  });

  it('rejects a full queue with Retry-After and releases its slot after completion', async () => {
    const f = await fixture(1, 1);
    try {
      const first = await f.start(0).response;
      const second = f.start(1);
      await f.received(2);
      const full = await f.start(2).response;
      expect(full.statusCode).toBe(503);
      expect(full.headers['retry-after']).toBe('1');
      await readBody(full);
      expect(f.paths).toEqual(['/app/quan-tri?i=0']);
      f.held[0].end();
      await readBody(first);
      const next = await second.response;
      expect(next.statusCode).toBe(200);
      f.held[1].end();
      await readBody(next);
    } finally { await f.close(); }
  });

  it('expires a queued request without forwarding it or retaining its entry', async () => {
    const f = await fixture(1, 1, 80);
    try {
      const first = await f.start(0).response;
      const expired = await f.start(1).response;
      expect(expired.statusCode).toBe(503);
      expect(expired.headers['retry-after']).toBe('1');
      await readBody(expired);
      const replacement = f.start(2);
      await f.received(3);
      f.held[0].end();
      await readBody(first);
      const response = await replacement.response;
      expect(response.statusCode).toBe(200);
      f.held[1].end();
      await readBody(response);
      expect(f.paths).toEqual(['/app/quan-tri?i=0', '/app/quan-tri?i=2']);
    } finally { await f.close(); }
  });

  it('removes aborted queued clients and never releases an active slot for them', async () => {
    const f = await fixture(1, 1);
    try {
      const first = await f.start(0).response;
      const queued = f.start(1);
      await f.received(2);
      queued.abort();
      expect(await queued.response.then(() => false, () => true)).toBe(true);
      await f.closed(1);
      const replacement = f.start(3);
      await f.received(3);
      expect(f.paths).toEqual(['/app/quan-tri?i=0']);
      f.held[0].end();
      await readBody(first);
      const response = await replacement.response;
      expect(response.statusCode).toBe(200);
      f.held[1].end();
      await readBody(response);
      expect(f.paths).toEqual(['/app/quan-tri?i=0', '/app/quan-tri?i=3']);
    } finally { await f.close(); }
  });
});

describe('Next header deadline on a slow host', () => {
  it('waits past the 2 s production deadline only when the host is marked slow (Render Free)', async () => {
    const { default: express } = await import('express');
    const { createNextPublicProxy } = await import('../src/next-public-proxy');
    const late = createServer((_req, res) => {
      setTimeout(() => res.writeHead(200, { 'content-type': 'text/html' }).end('<html>late</html>'), 2500);
    });
    const target = new URL(await listen(late));
    try {
      for (const [slowHost, status] of [[false, 503], [true, 200]] as const) {
        const app = express();
        app.use(createNextPublicProxy(target, [], false, slowHost));
        await request(app).get('/dang-nhap').expect(status);
      }
    } finally {
      await close(late);
    }
  }, 15_000);
});

describe('Next image optimizer burst queueing and caching (TOPICFIX)', () => {
  it('queues 14 concurrent /_next/image requests without 503, preserves cache on 200/304, keeps no-store on errors, and isolates HTML slots', async () => {
    const { default: express } = await import('express');
    const { createNextPublicProxy } = await import('../src/next-public-proxy');
    let maxSeen = 0;
    let inFlight = 0;
    const missingImg = encodeURIComponent(`/sign-media/${'b'.repeat(64)}-1.jpg`);
    const cachedImg = encodeURIComponent(`/sign-media/${'c'.repeat(64)}-1.jpg`);
    const imgUpstream = createServer((req, res) => {
      if (req.url?.includes(missingImg)) {
        res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'public, max-age=86400' }).end('Not found');
        return;
      }
      if (req.url?.includes(cachedImg)) {
        res.writeHead(304, { 'cache-control': 'public, max-age=86400, must-revalidate' }).end();
        return;
      }
      if (req.url === '/dang-nhap') {
        res.writeHead(200, { 'content-type': 'text/html' }).end('<html>ok</html>');
        return;
      }
      inFlight++;
      maxSeen = Math.max(maxSeen, inFlight);
      setTimeout(() => {
        inFlight--;
        res.writeHead(200, {
          'content-type': 'image/webp',
          'cache-control': 'public, max-age=86400, must-revalidate',
        }).end(Buffer.from('webp'));
      }, 40);
    });
    const target = new URL(await listen(imgUpstream));
    const app = express();
    // Default SSR gate: maxActive=4, queueWaitMs=0, queueMax=0 (same as Render TEST).
    app.use(createNextPublicProxy(target, [], false, false));
    const frontend = createServer(app);
    const origin = await listen(frontend);
    try {
      const burst = await Promise.all([
        ...Array.from({ length: 14 }, (_, i) => rawRequest(origin, `/_next/image?url=%2Fsign-media%2F${String(i).padStart(64, 'a')}-1.jpg&w=96&q=75`)),
        rawRequest(origin, '/dang-nhap'),
      ]);
      const imgResponses = burst.slice(0, 14);
      const htmlResponse = burst[14];
      for (const response of imgResponses) {
        expect(response.statusCode).toBe(200);
        expect(response.headers['cache-control']).toBe('public, max-age=86400, must-revalidate');
        await readBody(response);
      }
      expect(htmlResponse.statusCode).toBe(200);
      expect(htmlResponse.headers['cache-control']).toBe('no-store');
      await readBody(htmlResponse);
      expect(maxSeen).toBeLessThanOrEqual(4);

      const missing = await request(app).get(`/_next/image?url=${missingImg}&w=96&q=75`).expect(404);
      expect(missing.headers['cache-control']).toBe('no-store');
      const notModified = await request(app).get(`/_next/image?url=${cachedImg}&w=96&q=75`).expect(304);
      expect(notModified.headers['cache-control']).toBe('public, max-age=86400, must-revalidate');

      const validPath = `/sign-media/${'d'.repeat(64)}-1.jpg`;
      const encodedValid = encodeURIComponent(validPath);
      const plain = await request(app).get(`/_next/image?url=${encodedValid}&w=96&q=75`).expect(200);
      expect(plain.headers['cache-control']).toBe('public, max-age=86400, must-revalidate');

      for (const nonPlain of [
        `/_next/image?url=${validPath}?variant=2&w=96&q=75`,
        `/_next/image?url=${encodedValid}%3Fvariant%3D2&w=96&q=75`,
        `/_next/image?url=${encodedValid}%3Fvariant=2&w=96&q=75`,
        `/_next/image?url=${encodedValid}&url=${encodedValid}&w=96&q=75`,
        `/_next/image?url=${validPath}&extra=a?b&url=${validPath}&w=96&q=75`,
      ]) {
        const response = await request(app).get(nonPlain).expect(200);
        expect(response.headers['cache-control'], nonPlain).toBe('no-store');
      }
    } finally {
      await Promise.all([close(frontend), close(imgUpstream)]);
    }
  });
});
