import { randomBytes } from 'node:crypto';
import { IncomingHttpHeaders, request } from 'node:http';
import type { Request, RequestHandler, Response } from 'express';
import cors from 'cors';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { addRequestId } from './common/middlewares/requestLogger';

const allowedPath = /^(?:\/$|\/tu-dien(?:\/.*)?$|\/_next\/.*$|\/robots\.txt$|\/sitemap\.xml$)/;
const requestHeaders = [
  'accept', 'accept-encoding', 'accept-language', 'if-modified-since', 'if-none-match',
  'range', 'if-range', 'rsc', 'next-router-state-tree', 'next-router-prefetch',
  'next-router-segment-prefetch', 'next-url',
];
const responseHeaders = [
  'content-type', 'content-encoding', 'content-length', 'content-range', 'accept-ranges',
  'etag', 'last-modified', 'vary', 'location', 'x-nextjs-cache', 'x-nextjs-stale-time',
  'x-nextjs-postponed', 'x-nextjs-rewrite', 'x-nextjs-redirect',
];
const staticResponseHeaders = [...responseHeaders, 'cache-control'];

function keepHeaders(headers: IncomingHttpHeaders, allowed: string[]): IncomingHttpHeaders {
  const hopHeaders = new Set(headers.connection?.toLowerCase().split(',').map(value => value.trim()));
  return Object.fromEntries(allowed.filter(name => headers[name] !== undefined && !hopHeaders.has(name))
    .map(name => [name, headers[name]]));
}

function safePath(path: string): boolean {
  try {
    return path.slice(1).split('/').every(segment => {
      const decoded = decodeURIComponent(segment);
      return decoded !== '.' && decoded !== '..' && !/[\\/%?#\s]/.test(decoded) &&
        ![...decoded].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
    }) && !path.includes('//');
  } catch {
    return false;
  }
}

export function createNextPublicProxy(target: URL, origins: string[]): RequestHandler {
  const protect = helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", (_req, res) => `'nonce-${(res as Response).locals.nextNonce}'`],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      mediaSrc: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: null,
    } },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: false,
  });
  const allowCors = cors({
    origin: origins,
    methods: ['GET', 'HEAD'],
    allowedHeaders: requestHeaders,
  });
  const limitHtml = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown'),
    skip: req => req.path !== '/' && req.path !== '/tu-dien' && !req.path.startsWith('/tu-dien/'),
  });
  let active = 0;

  function forward(req: Request, res: Response, nonce: string): void {
    if (active >= 4) {
      res.status(503).set('Retry-After', '1').type('text').send('Public website is busy');
      return;
    }
    const upstream = request(target, {
      method: req.method,
      path: req.originalUrl,
      headers: {
        ...keepHeaders(req.headers, requestHeaders),
        // Next applies the ingress nonce to its framework scripts during SSR.
        'Content-Security-Policy': res.get('Content-Security-Policy'),
        'X-Nonce': nonce,
        'X-Request-ID': req.id,
      },
    });
    active++;
    const unavailable = () => {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else res.status(503).type('text').send('Public website temporarily unavailable');
    };
    const headerDeadline = setTimeout(() => {
      upstream.destroy();
      unavailable();
    }, 2000);
    res.once('close', () => {
      active--;
      clearTimeout(headerDeadline);
      if (!res.writableFinished) upstream.destroy();
    });
    upstream.once('error', unavailable);
    upstream.once('response', incoming => {
      clearTimeout(headerDeadline);
      if (res.destroyed) {
        incoming.destroy();
        return;
      }
      const headers = keepHeaders(incoming.headers, req.path.startsWith('/_next/static/')
        ? staticResponseHeaders : responseHeaders);
      const location = headers.location;
      if (location) {
        const redirect = URL.canParse(location, target.href) ? new URL(location, target) : undefined;
        if (redirect?.origin === target.origin && allowedPath.test(redirect.pathname) && safePath(redirect.pathname)) {
          headers.location = redirect.pathname + redirect.search + redirect.hash;
        } else delete headers.location;
      }
      if (headers.vary) res.vary(headers.vary);
      delete headers.vary;
      res.status(incoming.statusCode ?? 503).set(headers);
      res.flushHeaders();
      incoming.once('error', unavailable);
      incoming.setTimeout(30_000, () => incoming.destroy(new Error('Next response idle timeout')));
      incoming.pipe(res);
    });
    upstream.end();
  }

  return (req, res, next) => {
    const path = req.originalUrl.split('?')[0];
    if (!allowedPath.test(path)) return next();

    const started = performance.now();
    addRequestId(req, res, () => {
      res.once('close', () => console.log(JSON.stringify({
        requestId: req.id,
        method: req.method,
        path,
        status: res.headersSent ? res.statusCode : 499,
        durationMs: Math.round(performance.now() - started),
      })));
    });
    const nonce = randomBytes(16).toString('base64');
    res.locals.nextNonce = nonce;
    protect(req, res, () => {
      res.set({
        'Cache-Control': 'no-store',
        'Permissions-Policy': 'camera=(), microphone=()',
      }).vary('Origin');
      if (!safePath(path)) { res.sendStatus(400); return; }
      // cors() ends any OPTIONS request, so restrict preflights before calling it.
      if (req.method === 'OPTIONS' && (!req.headers.origin || !origins.includes(req.headers.origin))) {
        res.set('Allow', 'GET, HEAD, OPTIONS').sendStatus(405);
        return;
      }
      allowCors(req, res, () => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.set('Allow', 'GET, HEAD, OPTIONS').sendStatus(405);
          return;
        }

        void limitHtml(req, res, error => {
          if (error) { next(error); return; }
          if (!res.destroyed) forward(req, res, nonce);
        });
      });
    });
  };
}
