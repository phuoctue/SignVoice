import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {Types} from 'mongoose';
import * as authentication from '../src/common/middlewares/auth.middleware';
import * as trials from '../src/services/guest-trial.service';
import {UserRole} from '../src/models/User.model';
import {AppError} from '../src/common/errors/AppError';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createServer, Server, IncomingHttpHeaders } from 'node:http';
import { AddressInfo } from 'node:net';
import { once } from 'node:events';
import WebSocket, { WebSocketServer } from 'ws';
import { attachAiPublicProxy } from '../src/ai-public-proxy';
import { requestLogger } from '../src/common/middlewares/requestLogger';
import { env } from '../src/config/env';
import {errorHandler} from '../src/common/middlewares/errorHandler';

const authorizeTicket = trials.authorizeAiTicket;
const servers: Server[] = [];
const sockets: WebSocket[] = [];
beforeEach(() => {
  vi.spyOn(authentication, 'requireAuth').mockImplementation(async (req, _res, next) => {
    req.user = {id: new Types.ObjectId(), isGuest: false, role: UserRole.USER, permissions: []}; next();
  });
  vi.spyOn(trials, 'assertTrialActive').mockResolvedValue(undefined);
  vi.spyOn(trials, 'authorizeAiTicket').mockResolvedValue({expiresAt: undefined});
});
async function listen(server: Server): Promise<string> {
  servers.push(server); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(async () => {
  vi.restoreAllMocks();
  sockets.splice(0).forEach(s => s.terminate());
  await Promise.all(servers.splice(0).map(s => new Promise<void>(resolve => {
    s.closeAllConnections(); s.close(() => resolve());
  })));
});
async function stack(upstreamToken?: string) {
  const upstreamHeaders: IncomingHttpHeaders[] = [];
  const requests: { url: string; origin?: string; body: string; protocols?: string }[] = [];
  const proxyRequests: { url?: string; protocols?: string; rawHeaders: string[] }[] = [];
  const upstream = createServer((req, res) => {
    upstreamHeaders.push(req.headers);
    let body = ''; req.on('data', chunk => { body += chunk; });
    req.on('end', () => { requests.push({ url: req.url!, origin: req.headers.origin, body }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ready: true })); });
  });
  const target = await listen(upstream);
  const ws = new WebSocketServer({ server: upstream, path: '/v1/stream' });
  ws.on('connection', (socket, req) => {
    upstreamHeaders.push(req.headers);
    sockets.push(socket);
    requests.push({ url: req.url!, origin: req.headers.origin, body: '', protocols: req.headers['sec-websocket-protocol'] });
    socket.on('message', (data, binary) => socket.send(data, { binary }));
  });
  const app = express();
  const proxy = attachAiPublicProxy(app, { target, publicOrigin: 'https://phone.conveyor.cloud', port: 3001, upstreamToken });
  app.use(errorHandler);
  const server = createServer(app); proxy.attach(server);
  server.on('upgrade', req => {
    proxyRequests.push({ url: req.url, protocols: req.headers['sec-websocket-protocol'], rawHeaders: [...req.rawHeaders] });
  });
  return { url: await listen(server), requests, proxyRequests, upstreamHeaders };
}

const streamPath = '/sign-ai/v1/stream';
const protocol = 'signvoice-ai.v2';
const validTicket = 'fixture.valid.signature';
const expiredTicket = jwt.sign({ purpose: 'ai_stream', userId: new Types.ObjectId().toString(), family: 'fixture' },
  env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: -1 });
const socketUrl = (url: string, path = streamPath) => url.replace('http:', 'ws:') + path;
const offer = (ticket: string) => [protocol, 'ticket.' + ticket];

function trackSocket(url: string, protocols?: string[]) {
  const socket = new WebSocket(url, protocols);
  socket.on('error', () => { /* Rejected upgrades are asserted on their response. */ });
  sockets.push(socket);
  return socket;
}

async function expectForbidden(url: string, protocols?: string[]) {
  const [, response] = await once(trackSocket(url, protocols), 'unexpected-response');
  expect(response.statusCode).toBe(403);
  expect(response.headers['sec-websocket-protocol']).toBeUndefined();
  response.resume();
}

describe('Public AI transport proxy', () => {
  it('replaces browser credentials with the server secret for HTTP and WebSocket', async () => {
    const token = 'upstream_fixture_secret_12345678901234567890';
    const {url, upstreamHeaders} = await stack(token);
    const headers = {authorization: 'Bearer browser-credential', cookie: 'session=private'};
    expect((await fetch(url + '/sign-ai/health', {headers})).status).toBe(200);
    const socket = new WebSocket(url.replace('http:', 'ws:') + streamPath + '?ticket=' + validTicket, {headers});
    sockets.push(socket);
    await once(socket, 'open');
    expect(upstreamHeaders).toHaveLength(2);
    for (const received of upstreamHeaders) {
      expect(received.authorization).toBe(`Bearer ${token}`);
      expect(received.cookie).toBeUndefined();
      expect(received.origin).toBeUndefined();
    }
  });
  it('permits a fixed TLS upstream only with a valid server secret', () => {
    const options = {publicOrigin: '', port: 3001, upstreamToken: 'a'.repeat(64)};
    expect(() => attachAiPublicProxy(express(), {...options, target: 'https://192-0-2-1.sslip.io'})).not.toThrow();
    for (const target of ['https://host.invalid/path', 'https://user:pass@host.invalid', 'https://host.invalid?x=1', 'http://host.invalid']) {
      expect(() => attachAiPublicProxy(express(), {...options, target})).toThrow();
    }
    expect(() => attachAiPublicProxy(express(), {...options, target: 'https://host.invalid', upstreamToken: ''})).toThrow();
    expect(() => attachAiPublicProxy(express(), {...options, target: 'https://host.invalid', upstreamToken: 'bad\r\nheader'})).toThrow();
  });
  it('returns sanitized 413 JSON for oversized compose without forwarding it', async () => {
    const {url, requests} = await stack();
    const response = await fetch(url + '/sign-ai/v1/compose', {method: 'POST',
      headers: {'content-type': 'application/json'}, body: JSON.stringify({text: 'x'.repeat(1024 * 1024)})});
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({success: false, error: {code: 'REQUEST_BODY_TOO_LARGE'}});
    expect(requests).toHaveLength(0);
  });
  it('treats an upstream connection reset as unavailable rather than a timeout', async () => {
    const target = await listen(createServer(req => req.socket.destroy()));
    const app = express();
    attachAiPublicProxy(app, {target, publicOrigin: '', port: 3001});
    const url = await listen(createServer(app));
    const response = await fetch(url + '/sign-ai/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({success: false, error: {code: 'AI_UNAVAILABLE'}});
  });
  it('returns a safe unavailable envelope when upstream is down', async () => {
    const targetServer = createServer();
    const target = await listen(targetServer);
    await new Promise<void>(resolve => targetServer.close(() => resolve()));
    const app = express();
    attachAiPublicProxy(app, {target, publicOrigin: '', port: 3001});
    const url = await listen(createServer(app));
    const response = await fetch(url + '/sign-ai/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({success: false, error: {code: 'AI_UNAVAILABLE', message: 'Dịch vụ AI chưa sẵn sàng. Vui lòng thử lại sau.'}});
  });
  it('bounds a silent upstream and permits recovery without restart', async () => {
    let silent = true;
    const target = await listen(createServer((_req, res) => { if (!silent) res.end('{"status":"ok"}'); }));
    const app = express();
    attachAiPublicProxy(app, {target, publicOrigin: '', port: 3001, healthTimeoutMs: 40});
    const url = await listen(createServer(app));
    const response = await fetch(url + '/sign-ai/health');
    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({success: false, error: {code: 'AI_TIMEOUT', message: 'Dịch vụ AI phản hồi quá lâu. Vui lòng thử lại.'}});
    silent = false;
    expect((await fetch(url + '/sign-ai/health')).status).toBe(200);
  });
  it('rejects an untrusted origin with a safe envelope', async () => {
    const {url} = await stack();
    const response = await fetch(url + '/sign-ai/health', {headers: {origin: 'https://untrusted.invalid'}});
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({success: false, error: {code: 'ORIGIN_NOT_ALLOWED'}});
  });
  it.each(['{', '', '{}'])('validates compose before forwarding: %j', async body => {
    const {url, requests} = await stack();
    const response = await fetch(url + '/sign-ai/v1/compose', {method: 'POST', body, headers: {'content-type': 'application/json'}});
    expect([400, 422]).toContain(response.status);
    expect(await response.json()).toMatchObject({success: false, error: {code: 'INVALID_INPUT'}});
    expect(requests).toEqual([]);
  });
  it.each(['query', 'subprotocol'])('cuts off an already-open guest socket at its server deadline (%s)', async (transport) => {
    vi.spyOn(trials, 'authorizeAiTicket').mockImplementation(async () => ({expiresAt: new Date(Date.now() + 1000)}));
    const {url} = await stack();
    const socket = transport === 'query' ? trackSocket(socketUrl(url, streamPath + '?ticket=' + validTicket))
      : trackSocket(socketUrl(url), offer(validTicket));
    await once(socket, 'open');
    const upstream = sockets.find(item => item !== socket)!;
    await Promise.all([once(socket, 'close'), once(upstream, 'close')]);
    expect(socket.readyState).toBe(WebSocket.CLOSED);
  });

  it('authenticates and strips the private subprotocol before forwarding', async () => {
    const { url, requests, proxyRequests } = await stack();
    const socket = trackSocket(socketUrl(url), offer(validTicket));
    await once(socket, 'open');
    expect(socket.protocol).toBe(protocol);
    expect(trials.authorizeAiTicket).toHaveBeenCalledWith(validTicket);
    expect(requests[0]).toMatchObject({ url: '/v1/stream', protocols: undefined });
    expect(proxyRequests[0]).toMatchObject({ url: streamPath, protocols: undefined });
    expect(JSON.stringify(proxyRequests)).not.toContain(validTicket);
    expect(JSON.stringify(proxyRequests).toLowerCase()).not.toContain('sec-websocket-protocol');
  });

  it.each(['query', 'subprotocol'])('handles missing, invalid, expired and reused tickets identically (%s)', async (transport) => {
    vi.spyOn(trials, 'authorizeAiTicket').mockImplementation(async ticket => {
      if (ticket !== validTicket) return authorizeTicket(ticket);
      return { expiresAt: undefined };
    });
    const { url, requests } = await stack();
    const connect = (ticket?: string): [string, string[]?] => transport === 'query'
      ? [socketUrl(url, streamPath + (ticket ? '?ticket=' + ticket : ''))]
      : [socketUrl(url), ticket ? offer(ticket) : [protocol]];
    await expectForbidden(...connect());
    await expectForbidden(...connect('fixture.invalid.signature'));
    await expectForbidden(...connect(expiredTicket));
    for (let attempt = 0; attempt < 2; attempt++) {
      const socket = trackSocket(...connect(validTicket));
      await once(socket, 'open');
      expect(socket.protocol).toBe(transport === 'query' ? '' : protocol);
    }
    expect(requests.map(request => request.url)).toEqual(['/v1/stream', '/v1/stream']);
  });

  it('rejects ambiguous or unknown subprotocols without authenticating either credential', async () => {
    const { url, requests } = await stack();
    await expectForbidden(socketUrl(url), ['unknown', 'ticket.' + validTicket]);
    await expectForbidden(socketUrl(url, streamPath + '?ticket=' + validTicket), offer(expiredTicket));
    await expectForbidden(socketUrl(url, streamPath + '?ticket=' + expiredTicket), offer(validTicket));
    expect(trials.authorizeAiTicket).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
  });

  it('redacts ticket and protocol values from HTTP debug logs', async () => {
    const prior = env.LOG_LEVEL;
    env.LOG_LEVEL = 'debug';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const app = express();
      app.use(express.json(), requestLogger);
      app.post('/log-check', (_req, res) => { res.sendStatus(204); });
      const url = await listen(createServer(app));
      const response = await fetch(url + '/log-check?ticket=' + validTicket, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Sec-WebSocket-Protocol': offer(validTicket).join(',') },
        body: JSON.stringify({ 'Sec-WebSocket-Protocol': validTicket }),
      });
      expect(response.status).toBe(204);
      const rendered = JSON.stringify(log.mock.calls);
      expect(rendered).toContain('REDACTED');
      expect(rendered).not.toContain(validTicket);
    } finally {
      env.LOG_LEVEL = prior;
    }
  });
  it('rejects inference without an authenticated session or valid stream ticket', async () => {
    vi.spyOn(authentication, 'requireAuth').mockImplementation(async (_req, _res, next) => next(new AppError('Auth required', 401)));
    vi.spyOn(trials, 'authorizeAiTicket').mockRejectedValue(new Error('Bad ticket'));
    const {url} = await stack();
    expect((await fetch(url + '/sign-ai/v1/compose', {method: 'POST', body: '{}'})).status).toBe(401);
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/sign-ai/v1/stream');
    socket.on('error', () => {}); sockets.push(socket);
    const [, response] = await once(socket, 'unexpected-response');
    expect(response.statusCode).toBe(403);
  });
  it('routes health and streams POST JSON without consuming its body', async () => {
    const { url, requests } = await stack();
    expect((await fetch(`${url}/sign-ai/health`)).status).toBe(200);
    const body = JSON.stringify({ words: ['xin chào', 'rau'] });
    const response = await fetch(`${url}/sign-ai/v1/compose`, { method: 'POST', body, headers: { 'content-type': 'application/json', origin: 'https://phone.conveyor.cloud' } });
    expect(response.status).toBe(200);
    expect(requests[1]).toEqual({ url: '/v1/compose', body, origin: undefined });
    expect((await fetch(`${url}/sign-ai/docs`)).status).toBe(404);
    expect((await fetch(`${url}/sign-ai/health`, { headers: { origin: 'https://other.example' } })).status).toBe(403);
  });
  it('upgrades WebSocket before HTTP use and preserves text and binary frames', async () => {
    const { url, requests } = await stack();
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/sign-ai/v1/stream', { origin: 'https://phone.conveyor.cloud' });
    sockets.push(socket); await once(socket, 'open');
    let received = once(socket, 'message'); socket.send('{"mode":"words"}');
    expect((await received)[0].toString()).toBe('{"mode":"words"}');
    const bytes = Buffer.from([0, 255, 2, 128]);
    received = once(socket, 'message'); socket.send(bytes);
    const [data, binary] = await received;
    expect(binary).toBe(true); expect(data).toEqual(bytes);
    expect(requests[0].url).toBe('/v1/stream'); expect(requests[0].origin).toBeUndefined();
  });
  it('rejects an unexpected browser origin on the raw upgrade path', async () => {
    const { url } = await stack();
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/sign-ai/v1/stream', { origin: 'https://other.example' });
    socket.on('error', () => { /* Expected when the rejected handshake is disposed. */ });
    sockets.push(socket);
    const response = once(socket, 'unexpected-response');
    const [, result] = await response;
    expect(result.statusCode).toBe(403);
  });
  it('does not accept a request-controlled or remote upstream target', () => {
    expect(() => attachAiPublicProxy(express(), { target: 'http://other.example', publicOrigin: '', port: 3001 })).toThrow('loopback');
  });
  it('accepts Conveyor absolute-form HTTP and WebSocket request paths', async () => {
    const { url } = await stack();
    const { request } = await import('node:http');
    const status = await new Promise<number>(resolve => {
      const req = request(url, { path: `${url}/sign-ai/health` }, res => { res.resume(); resolve(res.statusCode!); });
      req.end();
    });
    expect(status).toBe(200);
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/sign-ai/v1/stream', {
      origin: 'https://phone.conveyor.cloud',
      finishRequest: req => { req.path = `${url}/sign-ai/v1/stream`; req.end(); },
    });
    sockets.push(socket); await once(socket, 'open');
    const received = once(socket, 'message'); socket.send('hello');
    expect((await received)[0].toString()).toBe('hello');
  });
});
