import { publicLearningSessionTag } from './public-learning-session';
import { randomBytes } from 'node:crypto';
import { IncomingHttpHeaders, request } from 'node:http';
import type { Request, RequestHandler, Response } from 'express';
import cors from 'cors';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { addRequestId, redactShareCodes } from './common/middlewares/requestLogger';

const authPath = /^\/(?:(?:dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau|app(?:\/tu-dien(?:\/[a-fA-F\d]{24})?)?)\/?|app\/tu-dien\/(?:kham-pha|dang-hoc|lich-su-hoc-tap|tien-do|chu-de\/[a-fA-F\d]{24}(?:\/cau)?|bo-suu-tap(?:\/them\/[a-fA-F\d]{24})?))$/;
const migratedAppPath = /^\/app\/(?:ho-so(?:\/(?:giao-vien|chuyen-tai-khoan|chinh-sua|mat-khau|quyen-rieng-tu|giong-doc|giao-dien|dong-bo|lich-hoc|thong-tin))?|phan-thuong|thong-bao|quay-demo|giao-tiep(?:\/(?:ky-hieu-thanh-giong-noi|giong-noi-thanh-ky-hieu))?|hoi-thoai(?:\/[a-fA-F\d]{24})?|quan-tri(?:\/(?:(?:noi-dung|nguoi-dung|bo-suu-tap)(?:\/[a-fA-F\d]{24})?|giao-vien|giao-dien|duyet-noi-dung|tai-khoan|vai-tro|tu-dien|danh-muc|phien-dang-nhap|phan-thuong|hoc-tap))?|tu-dien\/(?:yeu-thich|so-loi|on-tap(?:\/(?:cau|hom-nay|[a-fA-F\d]{24}))?|bo-suu-tap\/(?:kham-pha|chia-se\/[a-f0-9]{32}|[a-fA-F\d]{24}(?:\/(?:them|tu-rieng))?)))$/;
const allowedPath = /^(?:\/$|\/huong-dan-giao-vien$|\/tu-dien(?:\/.*)?$|\/_next\/.*$|\/robots\.txt$|\/sitemap\.xml$|\/favicon\.ico$|\/library-captions\.json$|\/website-assets\/(?:signvoice-mark\.svg|share\.png|be-vietnam-pro-(?:400|600|800)\.woff2)$)/;
// Bundled theme artwork/motif SVGs (apps/website/public/themes).
const themeAsset = /^\/themes\/[a-z0-9][a-z0-9-]{0,47}\.svg$/;
const avatarAsset = /^\/avatars\/avatar-(?:0[1-9]|1[0-9]|2[0-4])\.svg$/;
// Reward art: badge-01..24 and one frame per frameStyle (keep in sync with frameStyles in Reward.model.ts).
const rewardAsset = /^\/rewards\/(?:badges\/badge-(?:0[1-9]|1[0-9]|2[0-4])|frames\/(?:bronze|silver|gold|emerald|sapphire|ruby|rainbow|legend|aurora|laurel|wings|flame|galaxy|crystal|dragon|phoenix))\.svg$/;
const aslAsset = /^\/asl\/(?:models\/(?:model\.original\.onnx|model-meta\.original\.json|labels\.json)|vendor\/(?:mediapipe\/(?:models\/holistic_landmarker\.task|wasm\/vision_wasm(?:_nosimd)?_internal\.(?:js|wasm))|ort\/ort-wasm-simd-threaded\.(?:mjs|wasm)))$/;
const isModelAsset = (path: string) => practiceAsset.test(path) || aslAsset.test(path);
const practiceAsset = /^\/sign-practice\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,190}\.(?:task|wasm|js|mjs|json|txt)|LICENSE|NOTICE|wasm\/vision_wasm(?:_nosimd)?_internal\.(?:js|wasm))$/;
const teacherAppPath = /^\/app\/giao-vien(?:\/(?:chuan-bi|trinh-chieu|huong-dan))?$/;
const classroomAppPath = /^\/app\/(?:giao-vien\/hoc-sinh|lop-cua-toi)$/;
const isAppDocument = (path: string) => authPath.test(withoutLocale(path)) || migratedAppPath.test(withoutLocale(path)) || teacherAppPath.test(withoutLocale(path)) || classroomAppPath.test(withoutLocale(path));
/** Read-only page for a shared collection; the code is a capability, so it is never indexed. */
const sharedCollectionPath = /^\/bo-suu-tap\/chia-se\/[a-f0-9]{32}$/;
const englishPublicPath = /^\/en(?:\/?|\/huong-dan-giao-vien|\/(?:dang-nhap|dang-ky|quen-mat-khau|dat-lai-mat-khau)\/?|\/tu-dien(?:\/.*)?|\/bo-suu-tap\/chia-se\/[a-f0-9]{32})$/;
const withoutLocale = (path: string) => path === '/en' ? '/' : path.startsWith('/en/') ? path.slice(3) : path;
const isNextPath = (path: string) => englishPublicPath.test(path) || allowedPath.test(path) || themeAsset.test(path) || avatarAsset.test(path) || rewardAsset.test(path) || isModelAsset(path) || isAppDocument(path) || sharedCollectionPath.test(path);
const isAppPath = (path: string) => withoutLocale(path) === '/app' || withoutLocale(path).startsWith('/app/');
const isDictionaryPath = (path: string) => withoutLocale(path) === '/tu-dien' || withoutLocale(path).startsWith('/tu-dien/');
const legacyDictionaryPath = /^\/dictionary(?:\/(browse|[a-fA-F\d]{24}))?\/?$/;
const legacySharedPath = /^\/collections\/shared\/([a-f0-9]{32})\/?$/;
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

function localeCookie(raw: string | undefined): string | undefined {
  const values = raw?.split(';').map(value => value.trim()).filter(value => value.split('=')[0] === 'signvoice-locale') ?? [];
  return values.length === 1 && /^signvoice-locale=(?:vi|en)$/.test(values[0]) ? values[0] : undefined;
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

function dictionaryError(res: Response, status: 404 | 503, detail: boolean): void {
  const missing = status === 404;
  const title = missing ? (detail ? 'Không tìm thấy ký hiệu' : 'Không tìm thấy trang') :
    (detail ? 'Không tải được ký hiệu' : 'Không tải được kết quả');
  const message = missing ? (detail ? 'Mục từ có thể đã được chuyển hoặc không còn công khai.' : '') :
    'Vui lòng thử lại.';
  const action = missing ? '<a href="/tu-dien">Quay lại từ điển</a> · <a href="/">Về trang chủ</a>' :
    '<a href="">Thử lại</a>';
  if (!missing) res.set('Retry-After', '1');
  res.status(status).type('html').send(`<!doctype html>
    <html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex"><title>${title} | SignVoice</title>
    <style>body{margin:0;padding:clamp(20px,5vw,64px);font:1rem/1.55 system-ui;color:#0f172a}
    a{display:inline-flex;align-items:center;min-height:44px;color:#1e40af}
    :focus-visible{outline:3px solid #1e40af;outline-offset:3px}</style></head>
    <body><main><h1>${title}</h1>${message ? `<p>${message}</p>` : ''}<p>${action}</p></main></body>${publicLearningSessionTag}</html>`);
}

export function createNextPublicProxy(target: URL, origins: string[], development = false, slowHost = false,
  { maxActive = 4, queueWaitMs = 0, queueMax = 0 } = {}): RequestHandler {
  const protect = helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", (_req, res) => (res as Response).locals.nextScriptSource],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      mediaSrc: ["'self'", "blob:"],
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
    skip: (_req, res) => !res.locals.limitNextHtml,
  });
  let active = 0;
  let activeStatic = 0;
  let activeImage = 0;
  let activeSitemap = 0;
  const imageMaxActive = 4;
  const imageQueueMax = 64;
  const queue: (() => void)[] = [];
  const imageQueue: (() => void)[] = [];

  function busy(res: Response): void {
    res.status(503).set('Retry-After', '1').type('text').send('Public website is busy');
  }

  function enqueue(
    req: Request,
    res: Response,
    targetQueue: (() => void)[],
    limit: number,
    waitMs: number,
    resume: () => void,
  ): void {
    if (waitMs === 0 || targetQueue.length >= limit) { busy(res); return; }
    const cleanup = () => {
      const index = targetQueue.indexOf(start);
      if (index === -1) return;
      targetQueue.splice(index, 1);
      clearTimeout(timer);
      req.off('aborted', cleanup);
      res.off('close', cleanup);
    };
    const start = () => {
      cleanup();
      if (!req.aborted && !res.destroyed) resume();
    };
    const timer = setTimeout(() => {
      cleanup();
      if (!req.aborted && !res.destroyed) busy(res);
    }, waitMs);
    targetQueue.push(start);
    req.once('aborted', cleanup);
    res.once('close', cleanup);
  }

  function forward(req: Request, res: Response, nonce: string, path: string, requestTarget: string): void {
    const isStatic = path === '/favicon.ico' || path === '/library-captions.json' || path.startsWith('/_next/static/') || path.startsWith('/website-assets/') || themeAsset.test(path) || avatarAsset.test(path) || rewardAsset.test(path) || isModelAsset(path);
    const isImage = path === '/_next/image';
    const isSitemap = path === '/sitemap.xml';
    const isDetail = /^\/tu-dien\/[^/]+\/?$/.test(withoutLocale(path));
    const isDictionaryDocument = isDictionaryPath(path) && req.get('RSC') !== '1';
    if ((isStatic && activeStatic >= 32) || (isSitemap && activeSitemap >= 1)) {
      busy(res);
      return;
    }
    if (isImage && activeImage >= imageMaxActive) {
      const waitMs = development ? 60_000 : slowHost ? 30_000 : 15_000;
      enqueue(req, res, imageQueue, imageQueueMax, waitMs, () => forward(req, res, nonce, path, requestTarget));
      return;
    }
    if (!isStatic && !isImage && !isSitemap && active >= maxActive) {
      enqueue(req, res, queue, queueMax, queueWaitMs, () => forward(req, res, nonce, path, requestTarget));
      return;
    }
    const cookie = localeCookie(req.headers.cookie);
    const upstream = request(target, {
      method: req.method,
      path: requestTarget,
      headers: {
        ...keepHeaders(req.headers, requestHeaders),
        ...(cookie ? { cookie } : {}),
        // Next applies the ingress nonce to its framework scripts during SSR.
        'Content-Security-Policy': res.get('Content-Security-Policy'),
        'X-Nonce': nonce,
        'X-Request-ID': req.id,
      },
    });
    if (isStatic) activeStatic++;
    else if (isImage) activeImage++;
    else if (isSitemap) activeSitemap++;
    else active++;
    const unavailable = () => {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else if (isDictionaryDocument) dictionaryError(res, 503, isDetail);
      else res.status(503).type('text').send('Public website temporarily unavailable');
    };
    // A cold Next dev route compiles before sending its first response headers;
    // on Render Free (0.1 CPU) a production SSR document alone takes several seconds.
    const headerDeadline = setTimeout(() => {
      upstream.destroy();
      unavailable();
    }, development ? 60_000 : slowHost ? 30_000 : isImage ? 10_000 : isSitemap ? 6000 : 2000);
    res.once('close', () => {
      clearTimeout(headerDeadline);
      if (!res.writableFinished) upstream.destroy();
      if (isStatic) activeStatic--;
      else if (isImage) {
        activeImage--;
        while (activeImage < imageMaxActive && imageQueue.length) imageQueue[0]();
      } else if (isSitemap) activeSitemap--;
      else {
        active--;
        // Transfer available capacity synchronously so new arrivals cannot overtake waiters.
        while (active < maxActive && queue.length) queue[0]();
      }
    });
    upstream.once('error', unavailable);
    upstream.once('response', incoming => {
      clearTimeout(headerDeadline);
      if (res.destroyed) {
        incoming.destroy();
        return;
      }
      // Next can emit an RSC-only error body. Document requests need usable HTML before hydration.
      if (isDictionaryDocument && (incoming.statusCode === 404 || incoming.statusCode === 500)) {
        incoming.destroy();
        dictionaryError(res, incoming.statusCode === 404 ? 404 : 503, isDetail);
        return;
      }
      const isManagedImage = isImage && (() => {
        const queryStart = requestTarget.indexOf('?');
        const urls = queryStart === -1 ? [] : new URLSearchParams(requestTarget.slice(queryStart + 1)).getAll('url');
        return urls.length === 1 && /^\/sign-media\/[a-f0-9]{64}(?:-[1-5])?\.jpg$/.test(urls[0]);
      })();
      const preserveCache = isStatic || (isManagedImage && (
        incoming.statusCode === 304 ||
        (incoming.statusCode === 200 && /^image\//i.test(incoming.headers['content-type'] ?? ''))
      ));
      const headers = keepHeaders(incoming.headers, preserveCache ? staticResponseHeaders : responseHeaders);
      const location = headers.location;
      if (location) {
        const redirect = URL.canParse(location, target.href) ? new URL(location, target) : undefined;
        if (redirect?.origin === target.origin && isNextPath(redirect.pathname) && safePath(redirect.pathname)) {
          headers.location = redirect.pathname + redirect.search + redirect.hash;
        } else delete headers.location;
      }
      if (headers.vary) res.vary(headers.vary);
      delete headers.vary;
      // Client navigation retains the initial document policy, including on the lesson camera step.
      if (isAppPath(path) && req.get('RSC') !== '1' &&
          incoming.statusCode === 200 && /^text\/html(?:;|$)/i.test(incoming.headers['content-type'] ?? '')) {
        res.set('Permissions-Policy', 'camera=(self), microphone=(self)');
      }
      if (isModelAsset(path)) delete headers['cache-control'];
      if (isModelAsset(path) && [200, 206, 304].includes(incoming.statusCode ?? 0)) {
        const extension = path.split('.').pop();
        const types: Record<string, string> = { task: 'application/octet-stream', onnx: 'application/octet-stream', wasm: 'application/wasm', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', txt: 'text/plain' };
        headers['content-type'] = types[extension ?? ''] ?? 'text/plain';
        headers['cache-control'] = /[.-][a-f0-9]{8,}[.-]/i.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
      }
      res.status(incoming.statusCode ?? 503).set(headers);
      res.flushHeaders();
      incoming.once('error', unavailable);
      incoming.setTimeout(30_000, () => incoming.destroy(new Error('Next response idle timeout')));
      incoming.pipe(res);
    });
    upstream.end();
  }

  return (req, res, next) => {
    // Conveyor can send absolute-form targets. Strip the authority without normalizing paths before safePath.
    const pathAndQuery = req.originalUrl.replace(/^https?:\/\/[^/?#\\\s]+(?=\/|\?|$)/i, '');
    const requestTarget = pathAndQuery.startsWith('?') ? `/${pathAndQuery}` : pathAndQuery || '/';
    const [path, ...query] = requestTarget.split('?');
    const legacy = legacyDictionaryPath.exec(path);
    if (legacy && (req.method === 'GET' || req.method === 'HEAD')) {
      const entry = legacy[1];
      res.set('Cache-Control', 'no-store');
      if (!entry) { res.redirect(308, '/tu-dien'); return; }
      if (entry !== 'browse') { res.redirect(308, `/tu-dien/${entry.toLowerCase()}`); return; }
      const params = new URLSearchParams(query.join('?'));
      const allowed = new URLSearchParams();
      for (const key of ['search', 'categoryId', 'sort', 'page']) {
        const value = params.get(key);
        if (value) allowed.set(key, value.slice(0, 200));
      }
      res.redirect(308, allowed.size ? `/tu-dien?${allowed}` : '/tu-dien');
      return;
    }
    const legacyShared = legacySharedPath.exec(path);
    if (legacyShared && (req.method === 'GET' || req.method === 'HEAD')) {
      res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
      res.redirect(308, `/bo-suu-tap/chia-se/${legacyShared[1]}`);
      return;
    }
    if (!isNextPath(path)) return next();

    const started = performance.now();
    addRequestId(req, res, () => {
      res.once('close', () => console.log(JSON.stringify({
        requestId: req.id,
        method: req.method,
        path: redactShareCodes(path),
        status: res.headersSent ? res.statusCode : 499,
        durationMs: Math.round(performance.now() - started),
      })));
    });
    const nonce = randomBytes(16).toString('base64');
    // A dedicated worker uses the policy of its own script, so documents never get WebAssembly compilation.
    res.locals.nextScriptSource = path.startsWith('/_next/static/') ? `'wasm-unsafe-eval' 'nonce-${nonce}'` : `'nonce-${nonce}'`;
    protect(req, res, () => {
      res.set({
        'Cache-Control': 'no-store',
        // Speech uses client-side navigation, so microphone access remains scoped to /app documents.
        'Permissions-Policy': `camera=(), microphone=${isAppPath(path) ? '(self)' : '()'}`,
      }).vary('Origin');
      if (sharedCollectionPath.test(withoutLocale(path)) || englishPublicPath.test(path)) res.set('X-Robots-Tag', 'noindex, nofollow');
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

        res.locals.limitNextHtml = path === '/' || path === '/huong-dan-giao-vien' || englishPublicPath.test(path) || isDictionaryPath(path) || isAppDocument(path) || sharedCollectionPath.test(path);
        void limitHtml(req, res, error => {
          if (error) { next(error); return; }
          if (!res.destroyed) forward(req, res, nonce, path, requestTarget);
        });
      });
    });
  };
}
