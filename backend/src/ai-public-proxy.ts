import { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import express, { Application } from 'express';
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import {env} from './config/env';
import {requireAuth} from './common/middlewares/auth.middleware';
import {redactWebSocketProtocols} from './common/middlewares/requestLogger';
import {assertTrialActive, authorizeAiTicket} from './services/guest-trial.service';

const streamProtocol = 'signvoice-ai.v2';
const ticketProtocol = /^ticket\.([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/** Transport only: inference remains in the separately configured AI service. */
export function attachAiPublicProxy(
  app: Application,
  options: { target: string; publicOrigin: string; port: number; healthTimeoutMs?: number; upstreamToken?: string },
): { attach: (server: Server) => void } {
  const target = new URL(options.target);
  const token = options.upstreamToken || '';
  if (token && !/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error('Invalid AI upstream token configuration');
  const loopback = target.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname);
  if ((!loopback && !(target.protocol === 'https:' && token)) ||
      target.pathname !== '/' || target.search || target.hash || target.username || target.password) {
    throw new Error('AI proxy target requires loopback HTTP or a fixed HTTPS origin with an upstream token');
  }
  const allowed = new Set([
    options.publicOrigin, ...env.CORS_ALLOWED_ORIGINS,
    `http://localhost:${options.port}`, `http://127.0.0.1:${options.port}`,
  ].filter(Boolean));
  const originAllowed = (req: IncomingMessage): boolean =>
    !req.headers.origin || allowed.has(req.headers.origin);
  const routeAllowed = (req: IncomingMessage, prefix = ''): boolean => {
    const path = (req.url || '').split('?')[0];
    return (req.method === 'GET' && path === `${prefix}/health`) ||
      (req.method === 'POST' && path === `${prefix}/v1/compose`);
  };
  const negotiatedStreams = new WeakSet<IncomingMessage>();
  const timedOut = new WeakSet<IncomingMessage>();
  const failure = (res: ServerResponse, status: number, code: string, message: string) => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
    res.end(JSON.stringify({success: false, error: {code, message}}));
  };
  const parseCompose = express.json({limit: '1mb', strict: true});
  const proxy = createProxyMiddleware<IncomingMessage, ServerResponse>({
    target: target.origin,
    changeOrigin: true,
    // Upgrade is attached explicitly below, including before any HTTP request.
    ws: false,
    pathRewrite: { '^/sign-ai(?=/)': '' },
    proxyTimeout: 60000,
    on: {
      // The edge validates browser origins. The upstream is a server-to-server
      // connection, so it does not need the public browser Origin.
      proxyReq: (outgoing, incoming, response) => {
        outgoing.removeHeader('origin');
        outgoing.removeHeader('cookie');
        outgoing.removeHeader('authorization');
        if (token) outgoing.setHeader('authorization', `Bearer ${token}`);
        outgoing.once('timeout', () => timedOut.add(incoming));
        if (incoming.method === 'POST') fixRequestBody(outgoing, incoming);
        if (incoming.method === 'GET' && incoming.url?.split('?')[0] === '/health') {
          const timer = setTimeout(() => {
            timedOut.add(incoming);
            failure(response, 504, 'AI_TIMEOUT', 'Dịch vụ AI phản hồi quá lâu. Vui lòng thử lại.');
            outgoing.destroy();
          }, Math.min(options.healthTimeoutMs ?? 15000, 15000));
          const clear = () => clearTimeout(timer);
          response.once('close', clear);
          response.once('finish', clear);
        }
      },
      error: (error, incoming, response) => {
        if (!(response instanceof ServerResponse)) { response.destroy(); return; }
        const timeout = timedOut.has(incoming) || ['ETIMEDOUT', 'ESOCKETTIMEDOUT'].includes((error as NodeJS.ErrnoException).code || '');
        failure(response, timeout ? 504 : 503, timeout ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE', timeout
          ? 'Dịch vụ AI phản hồi quá lâu. Vui lòng thử lại.'
          : 'Dịch vụ AI chưa sẵn sàng. Vui lòng thử lại sau.');
      },
      proxyReqWs: (outgoing, incoming, socket) => {
        outgoing.removeHeader('origin');
        outgoing.removeHeader('cookie');
        outgoing.removeHeader('authorization');
        if (token) outgoing.setHeader('authorization', `Bearer ${token}`);
        outgoing.prependOnceListener('upgrade', (response, upstream) => {
          // Negotiate at the public edge without offering the credential or protocol to Python.
          if (negotiatedStreams.has(incoming)) response.headers['sec-websocket-protocol'] = streamProtocol;
          // Abrupt downstream expiry must also release the AI worker upstream.
          socket.once('close', () => upstream.destroy());
          if (socket.destroyed) upstream.destroy();
        });
      },
    },
  });
  // Validate compose locally, then restore its JSON body for the upstream proxy.
  app.use('/sign-ai', async (req, res, next) => {
    try {
      redactWebSocketProtocols(req);
      if (!originAllowed(req)) { failure(res, 403, 'ORIGIN_NOT_ALLOWED', 'Nguồn truy cập không được phép.'); return; }
      // Conveyor may forward absolute-form request targets. Keep only their path;
      // the upstream host remains the fixed configured target above.
      const url = new URL(req.url, 'http://localhost');
      req.url = url.pathname + url.search;
      if (!routeAllowed(req)) { failure(res, 404, 'NOT_FOUND', 'Không tìm thấy chức năng AI.'); return; }
      if (req.method === 'POST') {
        await new Promise<void>((resolve, reject) => {
          void requireAuth(req, res, error => error ? reject(error) : resolve());
        });
        await assertTrialActive(req.user!.id);
        try {
          await new Promise<void>((resolve, reject) => parseCompose(req, res, error => error ? reject(error) : resolve()));
        } catch (error) {
          if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
            next(error); return;
          }
          failure(res, 400, 'INVALID_INPUT', 'Nội dung gửi lên không hợp lệ.'); return;
        }
        if (!req.is('application/json') || !req.body || Array.isArray(req.body) || Object.keys(req.body).length === 0) {
          failure(res, 422, 'INVALID_INPUT', 'Vui lòng nhập nội dung hợp lệ.'); return;
        }
      }
      void proxy(req, res, next);
    } catch (error) { next(error); }
  });
  return {
    attach(server) {
      server.on('upgrade', async (req, socket, head) => {
        const protocols = redactWebSocketProtocols(req);
        const rawTarget = req.url || '/';
        req.url = rawTarget.split('?')[0];
        try {
          const url = new URL(rawTarget, 'http://localhost');
          req.url = url.pathname;
          if (req.method !== 'GET' || req.url !== '/sign-ai/v1/stream' || !originAllowed(req)) {
            socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
            return;
          }
          let ticket = url.searchParams.get('ticket') || '';
          if (protocols !== undefined) {
            const offers = protocols.split(',').map(offer => offer.trim());
            const credential = offers.length === 2 && offers[0] === streamProtocol &&
              offers[1].length <= 2048 && ticketProtocol.exec(offers[1]);
            // A request carrying both mechanisms is ambiguous, even if the query ticket is empty.
            if (url.searchParams.has('ticket') || !credential) throw new Error('Invalid stream credentials');
            ticket = credential[1];
            negotiatedStreams.add(req);
          }
          const lease = await authorizeAiTicket(ticket);
          if (socket.destroyed) return;
          if (lease.expiresAt) {
            const remaining = lease.expiresAt.getTime() - Date.now();
            if (remaining <= 0) throw new Error('Trial expired');
            const expiry = setTimeout(() => socket.destroy(), remaining);
            expiry.unref();
            socket.once('close', () => clearTimeout(expiry));
          }
          await proxy.upgrade(req, socket as Socket, head);
        } catch {
          socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        }
      });
    },
  };
}
