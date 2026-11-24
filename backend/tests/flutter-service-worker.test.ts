import { runInNewContext } from 'node:vm';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/app';

it('updates existing Flutter service workers without serving the retired build', async () => {
  const app = await createApp();
  const script = await request(app).get('/flutter_service_worker.js').expect(200)
    .expect('Content-Type', /javascript/).expect('Cache-Control', 'no-store');
  const skipWaiting = vi.fn();
  const unregister = vi.fn(async () => true);
  const url = 'https://signvoice.example/';
  const navigate = vi.fn(async () => null);
  const matchAll = vi.fn(async () => [{ url, navigate }]);
  const handlers = new Map<string, (...args: unknown[]) => void>();
  runInNewContext(script.text, { self: {
    addEventListener: (event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler),
    skipWaiting, registration: { unregister }, clients: { matchAll },
  } });
  handlers.get('install')!();
  expect(skipWaiting).toHaveBeenCalledOnce();
  const waitUntil = vi.fn();
  handlers.get('activate')!({ waitUntil });
  expect(waitUntil).toHaveBeenCalledOnce();
  await waitUntil.mock.calls[0][0];
  expect(unregister).toHaveBeenCalledOnce();
  expect(matchAll).toHaveBeenCalledWith({ type: 'window' });
  expect(navigate).toHaveBeenCalledWith(url);
  expect(handlers.has('fetch')).toBe(false);
  for (const path of ['/index.html', '/main.dart.js', '/flutter_bootstrap.js', '/mediapipe/vision_bundle.js']) {
    await request(app).get(path).expect(404);
  }
});
