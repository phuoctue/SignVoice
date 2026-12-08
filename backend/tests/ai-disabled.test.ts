import {afterEach, expect, it, vi} from 'vitest';
import {createServer} from 'node:http';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {createApp} from '../src/app';

const original = process.env.AI_PUBLIC_PROXY;
afterEach(() => {if (original === undefined) delete process.env.AI_PUBLIC_PROXY; else process.env.AI_PUBLIC_PROXY = original;});
it('an absent Python deployment returns 503 immediately without creating an AI upgrade proxy', async () => {
  process.env.AI_PUBLIC_PROXY = 'false';
  const app = await createApp();
  expect(app.locals.attachAiUpgrade).toBeUndefined();
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/sign-ai/health`, {signal: AbortSignal.timeout(2000)});
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('AI_UNAVAILABLE');
  } finally {server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));}
});
