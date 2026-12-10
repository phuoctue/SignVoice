import {beforeAll, describe, expect, it, vi, afterAll} from 'vitest';
import request from 'supertest';
import type {Application} from 'express';
import {gzipSync} from 'node:zlib';
import {request as httpRequest} from 'node:http';
import type {AddressInfo} from 'node:net';
import {once} from 'node:events';
import {createApp} from '../src/app';
import {env} from '../src/config/env';

let app: Application;
beforeAll(async () => {
  app = await createApp();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const jsonAt = (bytes: number) => JSON.stringify({padding: 'x'.repeat(bytes - 14)});
const auth = '/api/v1/auth/change-password';
const ordinary = '/api/v1/users/settings';
const collection = '/api/v1/sign-collections/aaaaaaaaaaaaaaaaaaaaaaaa/personal-words';
const uploads = [
  ['post', '/api/v1/learning/my-words'],
  ['patch', '/api/v1/learning/my-words/aaaaaaaaaaaaaaaaaaaaaaaa'],
  ['post', collection],
  ['patch', collection + '/bbbbbbbbbbbbbbbbbbbbbbbb'],
] as const;

describe('request body budgets in the application stack', () => {
  it.each([[auth, 32 * 1024], [ordinary, 1024 * 1024]] as const)(
    '%s accepts the byte boundary and rejects one byte over it', async (path, cap) => {
      const method = path === auth ? 'post' : 'patch';
      await request(app)[method](path).type('json').send(jsonAt(cap)).expect(401);
      const response = await request(app)[method](path).type('json').send(jsonAt(cap + 1)).expect(413);
      expect(response.body).toMatchObject({success: false, error: {code: 'REQUEST_BODY_TOO_LARGE'}});
      expect(response.body).not.toHaveProperty('stack');
      expect(JSON.stringify(response.body)).not.toContain('padding');
      expect(response.body.requestId).toEqual(expect.any(String));
    });

  it.each(uploads)('%s %s has a separate 2 MiB image budget', async (method, path) => {
    await request(app)[method](path).type('json').send(jsonAt(2 * 1024 * 1024)).expect(401);
    await request(app)[method](path).type('json').send(jsonAt(2 * 1024 * 1024 + 1)).expect(413);
  });

  it.each([auth, ordinary, collection + '/attach', '/api/v1/sign-collections/import'])(
    'does not grant the image allowance to %s', async path => {
      await request(app).post(path).send({padding: 'x'.repeat(1024 * 1024)}).expect(413);
    });

  it.each([[auth, 32 * 1024], [ordinary, 1024 * 1024], [collection, 2 * 1024 * 1024]] as const)(
    'applies the same cap to URL-encoded %s', async (path, cap) => {
      const method = path === ordinary ? 'patch' : 'post';
      await request(app)[method](path).type('form').send('padding=' + 'x'.repeat(cap - 8)).expect(401);
      await request(app)[method](path).type('form').send('padding=' + 'x'.repeat(cap - 7)).expect(413);
    });

  it('limits decompressed JSON and redacts parser errors even in development', async () => {
    const previous = env.isDevelopment;
    env.isDevelopment = true;
    vi.mocked(console.error).mockClear();
    try {
      const response = await request(app).post(auth).type('json')
        .set('Content-Encoding', 'gzip').serialize(() => gzipSync(jsonAt(32 * 1024 + 1)))
        .send({}).expect(413);
      expect(response.body).not.toHaveProperty('stack');
      expect(JSON.stringify(response.body)).not.toMatch(/padding|limit|length|PayloadTooLargeError/);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/padding|limit|length/);
    } finally { env.isDevelopment = previous; }
  });

  it('counts UTF-8 bytes and enforces the cap without Content-Length', async () => {
    const body = JSON.stringify({padding: 'ữ'.repeat(12000)});
    expect(body.length).toBeLessThan(32 * 1024);
    expect(Buffer.byteLength(body)).toBeGreaterThan(32 * 1024);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const response = await new Promise<{status: number | undefined; body: string}>((resolve, reject) => {
        const req = httpRequest({host: '127.0.0.1', port: (server.address() as AddressInfo).port,
          path: auth, method: 'POST', headers: {'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked'}}, res => {
          let received = '';
          res.on('data', chunk => { received += chunk; });
          res.on('end', () => resolve({status: res.statusCode, body: received}));
          res.on('error', reject);
        });
        req.on('error', reject);
        req.write(body.slice(0, 100));
        req.end(body.slice(100));
      });
      expect(response.status).toBe(413);
      expect(JSON.parse(response.body).error.code).toBe('REQUEST_BODY_TOO_LARGE');
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });

  it('retains the existing scoring report budget and error contract', async () => {
    const response = await request(app).post('/api/v1/scoring-reports')
      .send({padding: 'x'.repeat(4096)}).expect(413);
    expect(response.body.error.code).toBe('REPORT_TOO_LARGE');
  });

  it('accepts the maximum existing avatar and personal image caller sizes at the parser', async () => {
    await request(app).patch('/api/v1/users/profile')
      .send({avatarImage: 'data:image/png;base64,' + 'A'.repeat(699052)}).expect(401);
    await request(app).post(collection).send({word: 'Từ riêng', definition: 'Nghĩa của từ',
      imageUrl: 'data:image/png;base64,' + 'A'.repeat(1499976)}).expect(401);
    // Native Google accepts idToken up to 16384 characters, plus a 43-character challenge.
    await request(app).post(auth).send({idToken: 'A'.repeat(16384), challenge: 'B'.repeat(43)}).expect(401);
  });
});
