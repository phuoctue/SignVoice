import type { IncomingMessage } from 'node:http';
import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';

/**
 * A collection share code grants read access, so it must not be readable in logs. Longer mistyped runs may contain one;
 * 24-hex ids and 64-hex media names stay.
 */
export function redactShareCodes(path: string): string {
  return path.replace(/(?<=\/|%2f)[a-f0-9]{32,63}(?![a-f0-9])/gi, '[code]');
}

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
    const cameraAttempt = /\/learning\/(?:topics\/[^/]+\/camera-attempts|support)(?:\/|$)/i.test(req.path);
    console.log(`→ ${req.method} ${redactShareCodes(req.path)}`, {
      requestId: req.id,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      query: cameraAttempt ? '[Private content redacted]' : req.path.includes('/auth/oauth/') ? '[OAuth query redacted]' : sanitizeBody(req.query),
      body: cameraAttempt || /\/sign-translate|\/sign-sequence|\/conversations|\/learning\/(?:my-words|quizzes|practice-sessions)/.test(req.path) ? '[Private content redacted]' : sanitizeBody(req.body),
    });
  } else {
    console.log(`→ ${req.method} ${redactShareCodes(req.path)} [${req.id}]`);
  }

  // Log response
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logLevel = res.statusCode >= 400 ? 'error' : 'info';
    
    if (logLevel === 'error') {
      console.error(`← ${req.method} ${redactShareCodes(req.path)} ${res.statusCode} (${duration}ms) [${req.id}]`);
    } else if (env.LOG_LEVEL === 'debug' || res.statusCode >= 300) {
      console.log(`← ${req.method} ${redactShareCodes(req.path)} ${res.statusCode} (${duration}ms) [${req.id}]`);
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
