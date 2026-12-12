import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import mongoose from 'mongoose';
import express from 'express';
import {createServer} from 'node:http';
import {createRealtimeBus, ensureRealtimeCollections} from '../src/services/realtime-bus.service';

beforeAll(async () => {await mongoose.connect(process.env.MONGODB_URI!); await ensureRealtimeCollections();});
afterAll(async () => {await mongoose.disconnect();});

it('delivers across two HTTP app instances through Mongo while keeping user scopes separate', async () => {
  const a = createRealtimeBus(mongoose.connection), b = createRealtimeBus(mongoose.connection);
  await a.start(); await b.start();
  const appA = express(), appB = express();
  appA.post('/publish', async (_req, res) => {await a.publish('user:alice', 'notification'); res.sendStatus(204);});
  appB.get('/:user', (req, res) => {
    res.set('Content-Type', 'text/event-stream'); res.flushHeaders(); res.write(': connected\n\n');
    const stop = b.subscribe(`user:${req.params.user}`, event => res.write(`event: ${event}\ndata: {}\n\n`));
    res.on('close', stop);
  });
  const servers = [createServer(appA), createServer(appB)];
  await Promise.all(servers.map(server => new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))));
  const url = (index: number) => `http://127.0.0.1:${(servers[index].address() as {port: number}).port}`;
  const controller = new AbortController();
  try {
    const alice = await fetch(`${url(1)}/alice`, {signal: controller.signal});
    const bob = await fetch(`${url(1)}/bob`, {signal: controller.signal});
    const reader = alice.body!.getReader(), other = bob.body!.getReader();
    await reader.read(); await other.read();
    await fetch(`${url(0)}/publish`, {method: 'POST'});
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('event: notification');
    const leaked = other.read().then(value => new TextDecoder().decode(value.value));
    expect(await Promise.race([leaked, new Promise(resolve => setTimeout(() => resolve('quiet'), 1200))])).toBe('quiet');
  } finally {
    controller.abort(); await a.stop(); await b.stop();
    for (const server of servers) {server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));}
  }
}, 15000);

it('uses one polling fallback when change streams are unavailable and delivers each event once', async () => {
  const a = createRealtimeBus(mongoose.connection), b = createRealtimeBus(mongoose.connection);
  await a.start();
  const unavailable = vi.spyOn(mongoose.connection.db!, 'command').mockRejectedValueOnce(new Error('Standalone Mongo'));
  await b.start(); unavailable.mockRestore();
  const received: string[] = [];
  b.subscribe('fallback', event => received.push(event));
  try {
    await a.publish('fallback', 'notification');
    await vi.waitFor(() => expect(received).toEqual(['notification']), {timeout: 4000});
    await new Promise(resolve => setTimeout(resolve, 1200));
    expect(received).toEqual(['notification']);
    await ensureRealtimeCollections();
  } finally {await a.stop(); await b.stop();}
}, 10000);
