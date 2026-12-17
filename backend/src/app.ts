import express, { Application, ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env, validateNextProxyConfig } from './config/env';
import { errorHandler, notFoundHandler } from './common/middlewares/errorHandler';
import { requestLogger, addRequestId } from './common/middlewares/requestLogger';
import { isDatabaseReady, getDatabaseInfo } from './config/database';
import { setupSwagger } from './config/swagger';
import { attachAiPublicProxy } from './ai-public-proxy';
import { createNextPublicProxy } from './next-public-proxy';
import { servePublicInformation } from './public-information';
import {createAvatarMediaRouter} from './services/avatar-media.service';
import {scoringReportBody} from './common/middlewares/scoring-report-body.middleware';
import {requestBody} from './common/middlewares/request-body.middleware';
import {dictionaryCompression} from './common/middlewares/dictionary-compression';
import {servePasswordResetLinks} from './password-reset-links';
import {ensureSentenceIndexes} from './services/sentence-indexes.service';
import {AppError} from './common/errors/AppError';

/**
 * Create and configure Express application
 */
export async function createApp(): Promise<Application> {
  const app = express();
  // Only trust forwarded client IPs from the configured proxy chain (used by rate limits).
  app.set('trust proxy', env.TRUST_PROXY);
  const nextTarget = validateNextProxyConfig();
  if (nextTarget) {
    app.use(createNextPublicProxy(nextTarget, env.CORS_ALLOWED_ORIGINS, env.isDevelopment, env.isRenderTest || env.isRenderProd, {
      maxActive: env.NEXT_PROXY_MAX_ACTIVE,
      queueWaitMs: env.NEXT_PROXY_QUEUE_WAIT_MS,
      queueMax: env.NEXT_PROXY_QUEUE_MAX,
    }));
  }
  // Inference runs in its own process. This only permits the browser connection.
  const aiOrigin = new URL(process.env.AI_SERVICE_URL || 'http://localhost:8001').origin;
  const aiSocketOrigin = aiOrigin.replace(/^http/, 'ws');
  const publicSocketOrigin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin.replace(/^http/, 'ws') : '';

  // Swagger UI uses inline styles and scripts. The Next proxy sets its own CSP.
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", aiOrigin, aiSocketOrigin, publicSocketOrigin, 'http://127.0.0.1:8001', 'ws://127.0.0.1:8001', "blob:", "data:", "https:"].filter(Boolean),
        workerSrc: ["'self'", "blob:"],
        fontSrc: ["'self'", "data:"],
        mediaSrc: ["'self'", "blob:", "data:", "https:", ...(!env.isProduction ? ['http:'] : [])],
        upgradeInsecureRequests: env.isProduction ? [] : null,
      },
    },
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }));

  // The proxy above handles allowlisted app pages before Express rejects the rest.
  app.all(/^\/app(?:\/|$)/i, addRequestId, requestLogger, notFoundHandler);

  // CORS configuration
  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, Postman)
      if (!origin) return callback(null, true);
      
      if (env.CORS_ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true);
      } else {
        callback(new AppError('Nguồn truy cập không được phép.', 403, 'ORIGIN_NOT_ALLOWED'));
      }
    },
    credentials: true, // Allow cookies
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'If-None-Match'],
    exposedHeaders: ['ETag'],
  }));

  const aiCorsError: ErrorRequestHandler = (error, _req, res, next) => {
    if (!(error instanceof AppError) || error.code !== 'ORIGIN_NOT_ALLOWED') { next(error); return; }
    res.status(403).json({success: false, error: {code: error.code, message: error.message}});
  };
  app.use('/sign-ai', aiCorsError);

  app.use(addRequestId);
  if (process.env.AI_PUBLIC_PROXY !== 'false') {
    const proxy = attachAiPublicProxy(app, {
      target: process.env.AI_PROXY_TARGET || 'http://127.0.0.1:8001',
      upstreamToken: env.AI_UPSTREAM_TOKEN,
      publicOrigin: env.PUBLIC_ORIGIN,
      port: env.PORT,
    });
    app.locals.attachAiUpgrade = proxy.attach;
  } else {
    // Deployments without the AI service (cloud test) answer clearly instead of a generic 404.
    app.use('/sign-ai', (_req, res) => {
      res.status(503).set('Retry-After', '3600').json({
        success: false,
        error: { code: 'AI_UNAVAILABLE', message: 'Nhận diện ký hiệu qua camera chưa bật trên bản thử nghiệm này.' },
      });
    });
  }

  // Dedicated report budget runs before the general API and image budgets.
  app.use('/api/v1/scoring-reports', scoringReportBody);
  app.use(requestBody);
  app.use(cookieParser());
  app.use(dictionaryCompression);
  servePasswordResetLinks(app);

  // Request tracking
  app.use(requestLogger);

  // Swagger API Documentation (development only by default)
  setupSwagger(app);

  // Health check endpoints
  app.get('/health/live', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
    });
  });

  app.get('/health/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    let dbReady = isDatabaseReady();
    if (dbReady) {
      try {await ensureSentenceIndexes();} catch {dbReady = false;}
    }
    const dbInfo = getDatabaseInfo();

    if (!dbReady) {
      return res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database not ready',
        },
        data: {
          database: dbInfo,
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        status: 'ready',
        timestamp: new Date().toISOString(),
        database: {
          connected: dbInfo.connected,
          name: dbInfo.name,
        },
      },
    });
  });

  // Legacy web URL is outside the Next proxy allowlist.
  app.get('/admin/sessions', (_req, res) => {
    res.set('Cache-Control', 'no-store').redirect(302, '/app/quan-tri/phien-dang-nhap');
  });

  // API routes
  servePublicInformation(app);
  app.use('/api/v1/appearance', (await import('./routes/appearance.routes')).default);
  app.use('/api/v1/admin', (await import('./routes/theme-admin.routes')).default);
  app.use('/api/v1/auth', (await import('./routes/auth.routes')).default);
  const aiAccess = await import('./routes/ai-access.routes');
  app.use('/api/v1/ai', aiAccess.default);
  app.use('/api/v1/guest-trial', aiAccess.legacyAiTicketRoutes);
  app.use('/api/v1/scoring-reports', (await import('./routes/scoring-reports.routes')).default);
  app.use('/api/v1/demo-recordings', (await import('./routes/demo-recording.routes')).default);
  app.use('/api/v1/dictionary', (await import('./routes/dictionary.routes')).default);
  app.use('/api/v1/learning', (await import('./routes/learning-support.routes')).default);
  app.use('/api/v1/learning', (await import('./routes/sentence-learning.routes')).default);
  app.use('/api/v1/learning', (await import('./routes/learning.routes')).default);
  app.use('/api/v1/rewards', (await import('./routes/rewards.routes')).default);
  app.use('/api/v1/collection-teaching', (await import('./routes/collection-permissions.routes')).default);
  app.use('/api/v1/collection-teaching', (await import('./routes/collection-teaching.routes')).default);
  app.use('/api/v1/sign-collections', (await import('./routes/sign-collection.routes')).default);
  const presentations = await import('./routes/presentation-live.routes');
  app.use('/api/v1/presentations', presentations.presentationRouter);
  app.use('/api/v1/shared-collections', presentations.publicPresentationRouter);
  app.use('/api/v1/shared-collections', (await import('./routes/collection-discovery.routes')).default);
  app.use('/api/v1/shared-collections', (await import('./routes/sign-collection.routes')).sharedCollectionRouter);
  app.use('/api/v1/sign-notes', (await import('./routes/sign-collection.routes')).signNoteRouter);
  app.use('/api/v1/library', (await import('./routes/library-version.routes')).default);
  app.use('/api/v1/sign-sequence', (await import('./routes/sign-sequence.routes')).default);
  app.use('/sign-media', (await import('./routes/sign-media.routes')).default);
  app.use('/user-media/avatars', createAvatarMediaRouter());
  app.use('/api/v1/categories', (await import('./routes/category.routes')).default);
  app.use('/api/v1/favorites', (await import('./routes/favorites.routes')).default);
  app.use('/api/v1/history', (await import('./routes/history.routes')).default);
  app.use('/api/v1/sign-translate', (await import('./routes/sign-translate.routes')).default);
  app.use('/api/v1/conversations', (await import('./routes/conversation.routes')).default);
  app.use('/api/v1/users/navigation-counts', (await import('./routes/navigation-counts.routes')).default);
  app.use('/api/v1/users', (await import('./routes/user.routes')).default);
  app.use('/api/v1/users', (await import('./routes/notification.routes')).default);
  app.use('/api/v1', (await import('./routes/notification.routes')).notificationDeletionRouter);
  app.use('/api/v1/staff', (await import('./routes/staff.routes')).default);
  app.use('/api/v1/reports', (await import('./routes/content-reports.routes')).default);
  app.use('/api/v1/admin/collections', (await import('./routes/collection-moderation.routes')).default);
  app.use('/api/v1/admin/rewards', (await import('./routes/rewards.routes')).adminRewardsRouter);
  const deletionRoutes = await import('./routes/account-deletion.routes');
  app.use('/api/v1/users/me/deletion-request', deletionRoutes.accountDeletionRouter);
  app.use('/api/v1/admin/account-deletions', deletionRoutes.adminAccountDeletionRouter);
  app.use('/api/v1', (await import('./routes/teacher.routes')).default);
  app.use('/api/v1', (await import('./routes/class.routes')).default);
  app.use('/api/v1/admin', (await import('./routes/admin.routes')).default);
  app.use('/api/v1/realtime', (await import('./routes/realtime.routes')).default);

  // Browsers with an old registration need an update that unregisters it.
  app.get(/^\/flutter_service_worker\.js$/, (_req, res) => {
    res.set('Cache-Control', 'no-store').type('application/javascript').send(`'use strict';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        await self.registration.unregister();
      } catch (e) {
        console.warn('Failed to unregister the service worker:', e);
      }

      try {
        const clients = await self.clients.matchAll({
          type: 'window',
        });
        // Reload clients to ensure they are not using the old service worker.
        clients.forEach((client) => {
          if (client.url && 'navigate' in client) {
            client.navigate(client.url);
          }
        });
      } catch (e) {
        console.warn('Failed to navigate some service worker clients:', e);
      }
    })()
  );
});
`);
  });

  // 404 handler
  app.use(notFoundHandler);

  // Global error handler (must be last)
  app.use(errorHandler);

  return app;
}
