import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createNextPublicProxy } from '../src/next-public-proxy';

const appRoot = path.resolve(__dirname, '../../apps/website/app/(app)/app');
function pageRoutes(directory: string, segments: string[] = ['app']): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.isDirectory()) {
      // Route groups do not contribute URL segments; dynamic IDs use valid fixtures.
      const segment = entry.name === '[code]' ? 'a'.repeat(32) :
        entry.name.startsWith('[') ? '0123456789abcdef01234567' : entry.name;
      return pageRoutes(path.join(directory, entry.name),
        entry.name.startsWith('(') ? segments : [...segments, segment]);
    }
    return /^page\.(?:tsx?|jsx?)$/.test(entry.name) ? ['/' + segments.join('/')] : [];
  });
}

let upstream: Server;
let origin: URL;
beforeAll(async () => {
  upstream = createServer((req, res) => {
    res.setHeader('Content-Type', req.headers.rsc === '1' ? 'text/x-component' : 'text/html');
    res.end(JSON.stringify({ url: req.url, rsc: req.headers.rsc, state: req.headers['next-router-state-tree'] }));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  origin = new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`);
});
afterAll(async () => {
  await new Promise<void>(resolve => { upstream.close(() => resolve()); upstream.closeAllConnections(); });
});

for (const route of pageRoutes(appRoot)) {
  it(`proxies Next page ${route} for documents and RSC navigation/prefetch`, async () => {
    // Separate middleware per route keeps the document rate limit out of the route audit.
    const app = express().use(createNextPublicProxy(origin, []));
    for (const rsc of [false, true]) {
      const url = route + (rsc ? '?_rsc=coverage' : '');
      let call = request(app).get(url).set('Accept', rsc ? 'text/x-component' : 'text/html');
      if (rsc) call = call.set('RSC', '1').set('Next-Router-State-Tree', 'coverage').set('Next-Router-Prefetch', '1');
      const response = await call.expect(200);
      expect(JSON.parse(response.text)).toEqual(rsc ? { url, rsc: '1', state: 'coverage' } : { url });
      expect(response.headers['content-type']).toContain(rsc ? 'text/x-component' : 'text/html');
      expect(response.headers['permissions-policy']).toBe(rsc ? 'camera=(), microphone=(self)' : 'camera=(self), microphone=(self)');
    }
  });
}
it('preserves the classroom QR code and English class URL when proxying the new pages', async () => {
  const app = express().use(createNextPublicProxy(origin, []));
  for (const url of ['/app/lop-cua-toi?code=ABCD-EFGH', '/en/app/lop-cua-toi?code=ABCD-EFGH', '/en/app/giao-vien/hoc-sinh?class=0123456789abcdef01234567']) {
    const response = await request(app).get(url).set('Accept', 'text/html').expect(200);
    expect(JSON.parse(response.text).url).toBe(url);
    expect(response.headers['cache-control']).toContain('no-store');
  }
});
