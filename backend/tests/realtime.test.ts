import {it, expect, vi} from 'vitest';
import express from 'express';
import {createServer} from 'node:http';
import {EventEmitter} from 'node:events';
import {Response} from 'express';
import {openRealtime, closeRealtime, publishRealtime, publishTeacherReview} from '../src/services/realtime.service';

it('isolates users, only signals reviewers, enforces the connection limit and releases slots on close', async () => {
  const app = express();
  app.get('/:user', (req, res) => openRealtime(req.params.user, req.query.review === 'yes', res, () => Promise.resolve(true), Date.now() + 600000));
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

it('heartbeats check expiry cheaply, revalidate each minute and release timers and slots', async () => {
  vi.useFakeTimers();
  const response = () => {
    const res = Object.assign(new EventEmitter(), {destroyed: false, writableEnded: false,
      status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), flushHeaders: vi.fn(),
      write: vi.fn().mockReturnValue(true), end: vi.fn(function(this: {writableEnded: boolean; emit: (event: string) => void}) {
        this.writableEnded = true; this.emit('close');
      })});
    return res as unknown as Response;
  };
  const res = response(), revalidate = vi.fn(async () => true as boolean | null);
  try {
    openRealtime('heartbeat', true, res, revalidate, Date.now() + 85000);
    await vi.advanceTimersByTimeAsync(40000);
    expect(revalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20000);
    expect(revalidate).toHaveBeenCalledTimes(1);
    revalidate.mockResolvedValue(false);
    await vi.advanceTimersByTimeAsync(20000);
    expect(res.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(res.end).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);

    const reviewer = response();
    openRealtime('demotion', true, reviewer, revalidate, Date.now() + 600000);
    await vi.advanceTimersByTimeAsync(60000);
    vi.mocked(reviewer.write).mockClear();
    publishTeacherReview();
    expect(reviewer.write).not.toHaveBeenCalled();
    revalidate.mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(60000);
    expect(reviewer.end).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {res.end(); vi.useRealTimers();}
});

it('drains open streams so HTTP close completes without destroying connections', async () => {
  const app = express();
  app.get('/', (_req, res) => openRealtime('drain', false, res, async () => false, Date.now() + 600000));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const stream = await fetch(`http://127.0.0.1:${(server.address() as {port: number}).port}`);
    const reader = stream.body!.getReader();
    await reader.read();
    closeRealtime();
    expect((await reader.read()).done).toBe(true);
    await new Promise<void>(resolve => server.close(() => resolve()));
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
