import { once } from 'node:events';
import { createServer, get, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';
import { errorHandler } from '../src/common/middlewares/errorHandler';
import { addRequestId, redactShareCodes, requestLogger } from '../src/common/middlewares/requestLogger';
import { env } from '../src/config/env';
import { createNextPublicProxy } from '../src/next-public-proxy';

const code = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const id = '0123456789abcdef01234567';
const servers: Server[] = [];
const level = env.LOG_LEVEL;
let log: MockInstance;
let error: MockInstance;

async function listen(server: Server): Promise<string> {
  servers.push(server.listen(0, '127.0.0.1'));
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const lines = () => JSON.stringify([...log.mock.calls, ...error.mock.calls]);

function expectRedacted(route: string, status?: number): void {
  expect(lines()).toContain(`${route}/[code]`);
  if (status) expect(lines()).toContain(String(status));
  expect(lines().toLowerCase()).not.toContain(code);
}

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  env.LOG_LEVEL = level;
  vi.restoreAllMocks();
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  })));
});

describe('Share codes in logs', () => {
  it('masks share codes and keeps ids, media names and ordinary paths', () => {
    for (const [path, expected] of [
      [`/bo-suu-tap/chia-se/${code}`, '/bo-suu-tap/chia-se/[code]'],
      [`/api/v1/shared-collections/${code}/reports`, '/api/v1/shared-collections/[code]/reports'],
      [`/collections/shared/${code}/`, '/collections/shared/[code]/'],
      [`/${code}/${code}`, '/[code]/[code]'],
      [`/x/${code.toUpperCase()}`, '/x/[code]'], [`/x/${code}0`, '/x/[code]'], [`/x/${code}%0a`, '/x/[code]%0a'], [`/x%2F${code}`, '/x%2F[code]'],
    ]) expect(redactShareCodes(path)).toBe(expected);
    for (const path of ['/', '/app', `/tu-dien/${id}`, `/api/v1/sign-collections/${id}/entries/${id}`, `/sign-media/${'b'.repeat(64)}.mp4`,
      `/sign-media/${'b'.repeat(64)}-1.jpg`, '/_next/static/chunks/0a1b2c3d4e5f6071.js']) expect(redactShareCodes(path)).toBe(path);
  });

  for (const logLevel of ['info', 'debug']) {
    it(`keeps API request, response and error lines free of the code at ${logLevel}`, async () => {
      env.LOG_LEVEL = logLevel;
      const app = express();
      app.use(addRequestId, requestLogger);
      const router = express.Router();
      router.get('/:code', (req, res, next) => {
        if (req.query.status === '500') next(new Error('Fixture failure'));
        else res.sendStatus(Number(req.query.status));
      });
      app.use('/api/v1/shared-collections', router);
      app.use(errorHandler);
      for (const status of [200, 304, 404, 429, 500]) {
        log.mockClear();
        error.mockClear();
        await request(app).get(`/api/v1/shared-collections/${code}?status=${status}`).expect(status);
        // Successful responses have their own line at debug only.
        expectRedacted('/api/v1/shared-collections', logLevel === 'info' && status === 200 ? undefined : status);
      }
      log.mockClear();
      await request(app).get(`/api/v1/shared-collections/${id}?status=200`).expect(200);
      expect(lines()).toContain(id);
    });
  }

  for (const route of ['/bo-suu-tap/chia-se', '/app/tu-dien/bo-suu-tap/chia-se']) {
    it(`keeps proxy access lines free of the code on ${route}`, async () => {
      const urls: (string | undefined)[] = [];
      const target = await listen(createServer((req, res) => {
        urls.push(req.url);
        res.end('Next shell');
      }));
      const app = express();
      app.use(createNextPublicProxy(new URL(target), []));
      await request(app).get(`${route}/${code}`).expect(200);
      expectRedacted(route, 200);
      expect(urls).toEqual([`${route}/${code}`]);
      log.mockClear();
      await request(app).post(`${route}/${code}`).expect(405);
      expectRedacted(route, 405);
      log.mockClear();
      await request(app).get(`/tu-dien/${id}`).expect(200);
      expect(lines()).toContain(`/tu-dien/${id}`);
    });

    it(`keeps aborted and failed proxy lines free of the code on ${route}`, async () => {
      const stalled = createServer(() => {});
      const app = express();
      app.use(createNextPublicProxy(new URL(await listen(stalled)), []));
      const site = await listen(createServer(app));
      const aborted = get(`${site}${route}/${code}`).once('error', () => {});
      await once(stalled, 'request');
      aborted.destroy();
      await vi.waitFor(() => expectRedacted(route, 499));

      log.mockClear();
      const closed = createServer();
      const unreachable = await listen(closed);
      await new Promise(resolve => closed.close(resolve));
      const failing = express();
      failing.use(createNextPublicProxy(new URL(unreachable), []));
      await request(failing).get(`${route}/${code}`).expect(503);
      expectRedacted(route, 503);
    });
  }
});
