import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';
import { env } from '../config/env';
import type { ITokenPair } from '../utils/jwt.util';

/**
 * A refresh response can be lost after the server rotated the token (page navigation, two tabs,
 * flaky network). For a short window the rotating request's own context may fetch the same pair again.
 * Outside the window, from another context, or after REFRESH_GRACE_MAX_REPLAYS, reuse fails as before.
 *
 * The window and the replay count are kept small on purpose: one cancelled refresh plus one retry
 * (the web client retries once, 300 ms later) is all a lost response needs, and every extra second or
 * replay is extra time for a stolen, just-spent token to be useful.
 */
export const REFRESH_GRACE_MS = 10_000;
export const REFRESH_GRACE_MAX_REPLAYS = 2;
/** Expired blobs are swept at most this often per process (on refresh traffic). */
export const REFRESH_GRACE_SWEEP_MS = 5_000;

export interface IGraceMeta {
  /** `req.ip`, which honours TRUST_PROXY; the raw X-Forwarded-For header is client-controlled. */
  clientIp?: string;
  userAgent?: string;
}

export interface IGraceReplay {
  sealed: string;
  ctx: string;
  until: Date;
  replays: number;
  successorSid: string;
}

const SEAL_VERSION = 'v2';

function contextKey(): Buffer {
  return Buffer.from(hkdfSync('sha256', env.JWT_REFRESH_SECRET, 'signvoice-refresh-grace-v1', 'context', 32));
}

/**
 * The seal key needs the raw old refresh token, which only the client that holds it can present.
 * A database dump plus the server secret (tokenHash is stored, the token itself never is) cannot rebuild it.
 */
function sealKey(oldRefreshToken: string): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(oldRefreshToken, 'utf8'), env.JWT_REFRESH_SECRET, 'signvoice-refresh-grace-v2/seal', 32));
}

/** Constant label only: the key, not the AAD, protects the content; AAD just pins the format version. */
const sealAad = Buffer.from(`signvoice-refresh-grace-${SEAL_VERSION}`);

/** Rewrites a trailing dotted IPv4 (`64:ff9b::1.2.3.4`) as two hex groups so group counting is right. */
function withHexTail(address: string): string {
  const tail = address.slice(address.lastIndexOf(':') + 1);
  if (!isIPv4(tail)) return address;
  const [a, b, c, d] = tail.split('.').map(Number);
  const hex = (high: number, low: number) => ((high << 8) | low).toString(16);
  return `${address.slice(0, address.lastIndexOf(':') + 1)}${hex(a, b)}:${hex(c, d)}`;
}

function expandIpv6(address: string): string[] | undefined {
  const [head, tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  if (address.includes('::')) {
    const fill = 8 - left.length - right.length;
    return fill < 0 ? undefined : [...left, ...Array<string>(fill).fill('0'), ...right];
  }
  return left.length === 8 ? left : undefined;
}

/** IPv4 /24 or IPv6 /64: tolerates a mobile address change inside a /24 while rejecting other networks. */
export function ipBucket(ip: string | undefined): string {
  if (!ip) return '';
  const zoneless = ip.split('%')[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(zoneless);
  const address = mapped ? mapped[1] : zoneless;
  if (isIPv4(address)) return `v4:${address.split('.').slice(0, 3).join('.')}`;
  if (isIPv6(address)) {
    const groups = expandIpv6(withHexTail(address));
    if (groups) return `v6:${groups.slice(0, 4).map(group => group.toLowerCase().padStart(4, '0')).join(':')}`;
  }
  return `raw:${address}`;
}

export function graceContext(meta: IGraceMeta): string {
  return createHmac('sha256', contextKey())
    .update(`${meta.userAgent ?? ''}\n${ipBucket(meta.clientIp)}`).digest('hex');
}

/** Only the hash of a token is stored elsewhere, so the replayable pair is sealed under the raw old token. */
export function sealPair(tokens: Pick<ITokenPair, 'accessToken' | 'refreshToken'>, oldRefreshToken: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sealKey(oldRefreshToken), iv);
  cipher.setAAD(sealAad);
  const body = Buffer.concat([cipher.update(JSON.stringify({a: tokens.accessToken, r: tokens.refreshToken}), 'utf8'), cipher.final()]);
  return [SEAL_VERSION, ...[iv, cipher.getAuthTag(), body].map(part => part.toString('base64url'))].join('.');
}

/** Anything that is not a valid v2 blob for this exact old token (including pre-v2 rows) opens as `undefined`. */
export function openPair(sealed: string, oldRefreshToken: string): { accessToken: string; refreshToken: string } | undefined {
  try {
    const [version, ...parts] = sealed.split('.');
    if (version !== SEAL_VERSION || parts.length !== 3) return undefined;
    const [iv, tag, body] = parts.map(part => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', sealKey(oldRefreshToken), iv);
    decipher.setAAD(sealAad);
    decipher.setAuthTag(tag);
    const value = JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')) as {a?: unknown; r?: unknown};
    return typeof value.a === 'string' && typeof value.r === 'string' ? {accessToken: value.a, refreshToken: value.r} : undefined;
  } catch {
    return undefined;
  }
}
