import {RequestHandler} from 'express';
import {brotliCompress, constants, gzip} from 'node:zlib';

/** Compress ordinary JSON/text asynchronously; credentials and byte ranges stay excluded. */
export const dictionaryCompression: RequestHandler = (req, res, next) => {
  if (/^(?:\/api\/v1)?\/(?:auth|ai|guest-trial)(?:\/|$)/.test(req.path) || req.headers.range) return next();
  res.vary('Accept-Encoding');
  const encoding = req.headers['accept-encoding'] && req.acceptsEncodings('br', 'gzip', 'identity');
  if (encoding !== 'br' && encoding !== 'gzip') return next();
  const original = res.send.bind(res);
  res.send = body => {
    const type = String(res.getHeader('Content-Type') || 'text/html');
    if (typeof body !== 'string' || !/^(?:text\/|application\/(?:json|javascript|[^;]+\+json)(?:;|$))/i.test(type) ||
        res.getHeader('Content-Encoding') || res.headersSent || [204, 304].includes(res.statusCode) ||
        Buffer.byteLength(body) < 2048 || /\bno-transform\b/i.test(String(res.getHeader('Cache-Control') || ''))) return original(body);
    const send = (error: Error | null, compressed: Buffer) => {
      if (res.destroyed || res.writableEnded) return;
      if (error || compressed.length >= Buffer.byteLength(body)) {original(body); return;}
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Content-Type', type);
      original(compressed);
    };
    if (encoding === 'br') brotliCompress(body, {params: {[constants.BROTLI_PARAM_QUALITY]: 4}}, send);
    else gzip(body, send);
    return res;
  };
  next();
};
