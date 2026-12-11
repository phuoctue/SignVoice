import {it, expect} from 'vitest';
import express from 'express';
import {createServer} from 'node:http';
import {openRealtime, publishRealtime, publishTeacherReview} from '../src/services/realtime.service';

it('isolates users, only signals reviewers, enforces the connection limit and releases slots on close', async () => {
  const app = express();
  app.get('/:user', (req, res) => openRealtime(req.params.user, req.query.review === 'yes', res, () => Promise.resolve(true)));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  const controllers: AbortController[] = [];
  const connect = async (user: string) => {const controller = new AbortController(); controllers.push(controller); return fetch(`${origin}/${user}`, {signal: controller.signal});};
  try {
    const first = await connect('owner'), foreign = await connect('other?review=yes');
    expect(first.headers.get('content-type')).toContain('text/event-stream');
    expect(first.headers.get('x-accel-buffering')).toBe('no');
    expect(first.headers.get('cache-control')).toContain('no-store');
    const reader = first.body!.getReader(), other = foreign.body!.getReader(), decoder = new TextDecoder();
    expect(decoder.decode((await reader.read()).value)).toContain(': connected');
    await other.read();
    publishRealtime('owner', 'notification');
    expect(decoder.decode((await reader.read()).value)).toContain('event: notification');
    publishTeacherReview();
    expect(decoder.decode((await other.read()).value)).toContain('event: teacher-review');
    await connect('owner'); await connect('owner');
    expect((await connect('owner')).status).toBe(429);
    controllers[0].abort();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect((await connect('owner')).status).toBe(200);
  } finally {
    controllers.forEach(controller => controller.abort()); server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
