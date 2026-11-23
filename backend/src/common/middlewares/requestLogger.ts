import type { IncomingMessage } from 'node:http';
import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';

/**
 * Request logging middleware
 * Logs incoming requests and their responses
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  // Generate request ID if not present
  if (!req.id) {
    req.id = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Log request
  if (env.LOG_LEVEL === 'debug') {
    console.log(`→ ${req.method} ${req.path}`, {
      requestId: req.id,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      query: req.path.includes('/auth/oauth/') ? '[OAuth query redacted]' : sanitizeBody(req.query),
      body: /\/sign-sequence|\/conversations|\/learning\/(?:my-words|quizzes)/.test(req.path) ? '[Private content redacted]' : sanitizeBody(req.body),
    });
  } else {
    console.log(`→ ${req.method} ${req.path} [${req.id}]`);
  }

  // Log response
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logLevel = res.statusCode >= 400 ? 'error' : 'info';
    
    if (logLevel === 'error') {
      console.error(`← ${req.method} ${req.path} ${res.statusCode} (${duration}ms) [${req.id}]`);
    } else if (env.LOG_LEVEL === 'debug' || res.statusCode >= 300) {
      console.log(`← ${req.method} ${req.path} ${res.statusCode} (${duration}ms) [${req.id}]`);
    }
  });

  next();
}

/**
 * Sanitize request body for logging
 * Remove sensitive fields like passwords, tokens
 */
function sanitizeBody(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;

  const sensitiveFields = ['idToken', 'challenge', 'nonce', 'avatarImage', 'deviceKey', 'ticket', 'password', 'newPassword', 'currentPassword', 'passwordHash', 'token', 'refreshToken', 'secret', 'code', 'state', 'client_secret', 'access_token', 'id_token', 'input_token', 'code_verifier', 'sec-websocket-protocol']
    .map(field => field.toLowerCase());
  const sanitized: Record<string, unknown> = { ...body };

  for (const field of Object.keys(sanitized)) {
    if (sensitiveFields.includes(field.toLowerCase())) {
      sanitized[field] = '***REDACTED***';
    }
  }

  return sanitized;
}

/** Consume the credential header before an upgrade can reach a proxy or request log. */
export function redactWebSocketProtocols(req: IncomingMessage) {
  const header = 'sec-websocket-protocol';
  const protocols = req.headers[header];
  if (protocols === undefined) return;
  delete req.headers[header];
  delete req.headersDistinct[header];
  for (let index = req.rawHeaders.length - 2; index >= 0; index -= 2) {
    if (req.rawHeaders[index].toLowerCase() === header) req.rawHeaders.splice(index, 2);
  }
  return protocols;
}

/**
 * Add request ID to all requests
 */
export function addRequestId(req: Request, res: Response, next: NextFunction): void {
  req.id = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  res.setHeader('X-Request-ID', req.id);
  next();
}

// Extend Express Request type to include id
declare module 'express-serve-static-core' {
  interface Request {
    id: string;
  }
}
