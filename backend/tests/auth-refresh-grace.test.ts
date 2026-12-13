import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Application } from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { env } from '../src/config/env';
import { AuthSession, SessionType } from '../src/models/AuthSession.model';
import { AccountStatus, User } from '../src/models/User.model';
import { REFRESH_GRACE_MAX_REPLAYS, REFRESH_GRACE_MS, ipBucket, openPair } from '../src/services/auth-refresh-grace';
import { authClock } from '../src/services/auth-clock';
import * as auth from '../src/services/auth.service';
import { hashToken } from '../src/utils/jwt.util';

let app: Application;
const password = 'GraceTest123!';
const browser = 'Mozilla/5.0 (grace-test browser)';

beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
});
afterAll(async () => { await disconnectDatabase(); });
afterEach(() => vi.restoreAllMocks());

async function signIn(userAgent = browser) {
  const email = `grace-${randomUUID()}@example.com`;
  await request(app).post('/api/v1/auth/register').send({ email, password, displayName: 'Grace' }).expect(201);
  const res = await request(app).post('/api/v1/auth/login').set('User-Agent', userAgent).send({ email, password }).expect(200);
  return { email, tokens: res.body.data.tokens as { accessToken: string; refreshToken: string } };
}

const refresh = (token: string, userAgent = browser) => request(app).post('/api/v1/auth/refresh')
  .set('User-Agent', userAgent).send({ refreshToken: token });

/** The stored row of a spent refresh token, read below the model so `select:false` cannot hide anything. */
const stored = (token: string) => AuthSession.collection.findOne({ tokenHash: hashToken(token), sessionType: SessionType.REFRESH });

function later(milliseconds: number) {
  const base = +authClock.now();
  vi.spyOn(authClock, 'now').mockImplementation(() => new Date(base + milliseconds));
}

describe('refresh token grace window', () => {
  it.each(['context', 'expiry', 'limit'] as const)('rejects %s reuse without disabling the live successor chain', async reason => {
    const { tokens } = await signIn();
    const original = await stored(tokens.refreshToken);
    const first = await refresh(tokens.refreshToken).expect(200);
    if (reason === 'expiry') later(REFRESH_GRACE_MS + 1000);
    if (reason === 'limit') {
      for (let i = 0; i < REFRESH_GRACE_MAX_REPLAYS; i += 1) await refresh(tokens.refreshToken).expect(200);
    }
    const denied = await refresh(tokens.refreshToken, reason === 'context' ? 'other browser' : browser).expect(401);
    expect(denied.body.error.code).toBe('AUTH_SESSION_INVALID');
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tokens.accessToken}`).expect(401);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.data.accessToken}`).expect(200);
    const next = await refresh(first.body.data.refreshToken).expect(200);
    expect((await stored(next.body.data.refreshToken))?.chainId).toEqual(original?.chainId);
    await refresh(tokens.refreshToken).expect(401);
    const replay = await refresh(first.body.data.refreshToken).expect(200);
    expect(replay.body.data.refreshToken).toBe(next.body.data.refreshToken);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${next.body.data.accessToken}`).expect(200);
    // Explicit logout-all, unlike a rejected stale token, revokes the live chain.
    await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${next.body.data.accessToken}`).expect(200);
    await refresh(next.body.data.refreshToken).expect(401);
    await refresh(tokens.refreshToken).expect(401);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${next.body.data.accessToken}`).expect(401);
  });

  it('reproduces the lost response: the dropped rotation can be fetched again with the same pair', async () => {
    const { tokens } = await signIn();
    const lost = await refresh(tokens.refreshToken).expect(200);
    // The browser never saw `lost` (navigation cancelled it) and sends the old cookie again.
    const again = await refresh(tokens.refreshToken).expect(200);
    expect(again.body.data.refreshToken).toBe(lost.body.data.refreshToken);
    expect(again.body.data.accessToken).toBe(lost.body.data.accessToken);
    expect(again.headers['set-cookie'][0]).toContain(encodeURIComponent(lost.body.data.refreshToken).slice(0, 40));
    expect(again.headers['set-cookie'][0]).toContain('HttpOnly');
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${again.body.data.accessToken}`).expect(200);
    // The replayed pair is still the live session, so it keeps rotating normally.
    const next = await refresh(again.body.data.refreshToken).expect(200);
    expect(next.body.data.refreshToken).not.toBe(again.body.data.refreshToken);
  });

  it('serves two concurrent requests with one rotation', async () => {
    const { tokens } = await signIn();
    const [a, b] = await Promise.all([refresh(tokens.refreshToken), refresh(tokens.refreshToken)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.data.refreshToken).toBe(b.body.data.refreshToken);
    const rows = await AuthSession.countDocuments({ tokenHash: hashToken(a.body.data.refreshToken) });
    expect(rows).toBe(1);
  });

  it('rejects the old token once the window has passed', async () => {
    const { tokens } = await signIn();
    await refresh(tokens.refreshToken).expect(200);
    later(REFRESH_GRACE_MS + 1000);
    await refresh(tokens.refreshToken).expect(401);
  });

  it('rejects another user agent inside the window and leaves the real session usable', async () => {
    const { tokens } = await signIn();
    const rotated = await refresh(tokens.refreshToken).expect(200);
    await refresh(tokens.refreshToken, 'Mozilla/5.0 (thief)').expect(401);
    await refresh(rotated.body.data.refreshToken).expect(200);
  });

  it('rejects another network inside the window but accepts the same /24', async () => {
    const { tokens } = await signIn();
    const meta = { userAgent: browser, clientIp: '203.0.113.10', graceReplay: true };
    const rotated = await auth.refreshTokens(tokens.refreshToken, meta);
    const sameNet = await auth.refreshTokens(tokens.refreshToken, { ...meta, clientIp: '203.0.113.200' });
    expect(sameNet.refreshToken).toBe(rotated.refreshToken);
    await expect(auth.refreshTokens(tokens.refreshToken, { ...meta, clientIp: '198.51.100.7' })).rejects.toMatchObject({ statusCode: 401 });
    await expect(auth.refreshTokens(tokens.refreshToken, { userAgent: browser, graceReplay: true })).rejects.toMatchObject({ statusCode: 401 });
  });

  it('limits how many times one rotation can be replayed', async () => {
    const { tokens } = await signIn();
    const first = await refresh(tokens.refreshToken).expect(200);
    for (let i = 0; i < REFRESH_GRACE_MAX_REPLAYS; i += 1) {
      const replay = await refresh(tokens.refreshToken).expect(200);
      expect(replay.body.data.refreshToken).toBe(first.body.data.refreshToken);
    }
    await refresh(tokens.refreshToken).expect(401);
  });

  it('does not replay once the successor has rotated again', async () => {
    const { tokens } = await signIn();
    const first = await refresh(tokens.refreshToken).expect(200);
    await refresh(first.body.data.refreshToken).expect(200);
    await refresh(tokens.refreshToken).expect(401);
    const old = await AuthSession.findOne({ tokenHash: hashToken(tokens.refreshToken) }).select('+graceReplay');
    expect(old?.graceReplay).toBeUndefined();
  });

  it('does not replay after logout, logout-all or password change', async () => {
    for (const end of ['logout', 'logout-all'] as const) {
      const { tokens } = await signIn();
      const rotated = await refresh(tokens.refreshToken).expect(200);
      expect((await stored(tokens.refreshToken))?.graceReplay).toBeDefined();
      await request(app).post(`/api/v1/auth/${end}`).set('Authorization', `Bearer ${rotated.body.data.accessToken}`).expect(200);
      expect((await stored(tokens.refreshToken))?.graceReplay).toBeUndefined();
      await refresh(tokens.refreshToken).expect(401);
    }
    const { email, tokens } = await signIn();
    const rotated = await refresh(tokens.refreshToken).expect(200);
    await request(app).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${rotated.body.data.accessToken}`)
      .send({ currentPassword: password, newPassword: 'GraceTest456!' }).expect(200);
    expect((await stored(tokens.refreshToken))?.graceReplay).toBeUndefined();
    await refresh(tokens.refreshToken).expect(401);
    expect(email).toContain('grace-');
  });

  it('keeps the sealed pair out of default reads and never stores a plain token', async () => {
    const { tokens } = await signIn();
    const rotated = await refresh(tokens.refreshToken).expect(200);
    const hash = hashToken(tokens.refreshToken);
    const plain = await AuthSession.findOne({ tokenHash: hash });
    expect(plain?.graceReplay).toBeUndefined();
    const raw = await AuthSession.collection.findOne({ tokenHash: hash, sessionType: SessionType.REFRESH });
    const stored = JSON.stringify(raw?.graceReplay);
    expect(stored).not.toContain(rotated.body.data.refreshToken);
    expect(stored).not.toContain(rotated.body.data.accessToken);
    expect(+raw!.graceReplay.until - +raw!.revokedAt).toBe(REFRESH_GRACE_MS);
  });
});

describe('refresh grace hardening', () => {
  it('lets only one of two concurrent requests with different user agents through', async () => {
    const thief = 'Mozilla/5.0 (thief)';
    const { tokens } = await signIn();
    const results = await Promise.all([refresh(tokens.refreshToken, browser), refresh(tokens.refreshToken, thief)]);
    expect(results.map(result => result.status).sort()).toEqual([200, 401]);
    const winnerIndex = results[0].status === 200 ? 0 : 1;
    const winner = results[winnerIndex];
    // The loser never learned the pair, and the winner keeps a usable session.
    expect(JSON.stringify(results[1 - winnerIndex].body)).not.toContain(winner.body.data.refreshToken);
    await refresh(winner.body.data.refreshToken, winnerIndex === 0 ? browser : thief).expect(200);
  });

  it('rejects the replay when the account is suspended inside the window and drops the sealed pair', async () => {
    const { email, tokens } = await signIn();
    await refresh(tokens.refreshToken).expect(200);
    await User.updateOne({ email }, { $set: { status: AccountStatus.SUSPENDED } });
    await refresh(tokens.refreshToken).expect(401);
    expect((await stored(tokens.refreshToken))?.graceReplay).toBeUndefined();
  });

  it('cannot be opened with the stored token hash and the server secret alone', async () => {
    const { tokens } = await signIn();
    const rotated = await refresh(tokens.refreshToken).expect(200);
    const hash = hashToken(tokens.refreshToken);
    const sealed: string = (await stored(tokens.refreshToken))!.graceReplay.sealed;
    expect(sealed.startsWith('v2.')).toBe(true);
    expect(openPair(sealed, tokens.refreshToken)).toEqual(expect.objectContaining({ refreshToken: rotated.body.data.refreshToken }));
    expect(openPair(sealed, hash)).toBeUndefined();
    expect(openPair(sealed, rotated.body.data.refreshToken)).toBeUndefined();

    // Everything a database reader holding the secret can derive: the previous scheme's key, and the new
    // scheme with the hash standing in for the token, each against plausible AADs.
    const [, iv, tag, body] = sealed.split('.').map(part => Buffer.from(part, 'base64url'));
    const keys = [
      hkdfSync('sha256', env.JWT_REFRESH_SECRET, 'signvoice-refresh-grace-v1', 'seal', 32),
      hkdfSync('sha256', Buffer.from(hash), env.JWT_REFRESH_SECRET, 'signvoice-refresh-grace-v2/seal', 32),
      hkdfSync('sha256', env.JWT_REFRESH_SECRET, hash, 'seal', 32),
    ];
    for (const key of keys) {
      for (const aad of [hash, 'signvoice-refresh-grace-v2', '']) {
        const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key), iv);
        decipher.setAAD(Buffer.from(aad));
        decipher.setAuthTag(tag);
        expect(() => Buffer.concat([decipher.update(body), decipher.final()])).toThrow();
      }
    }
  });

  it('treats a blob written by the previous format as an expired window instead of failing', async () => {
    const { tokens } = await signIn();
    await refresh(tokens.refreshToken).expect(200);
    const hash = hashToken(tokens.refreshToken);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(hkdfSync('sha256', env.JWT_REFRESH_SECRET, 'signvoice-refresh-grace-v1', 'seal', 32)), iv);
    cipher.setAAD(Buffer.from(hash));
    const body = Buffer.concat([cipher.update('{"a":"x","r":"y"}', 'utf8'), cipher.final()]);
    const legacy = [iv, cipher.getAuthTag(), body].map(part => part.toString('base64url')).join('.');
    await AuthSession.collection.updateOne({ tokenHash: hash, sessionType: SessionType.REFRESH }, { $set: { 'graceReplay.sealed': legacy } });
    await refresh(tokens.refreshToken).expect(401);
    expect((await stored(tokens.refreshToken))?.graceReplay).toBeUndefined();
  });

  it('deletes the sealed pair on its last allowed use', async () => {
    const { tokens } = await signIn();
    await refresh(tokens.refreshToken).expect(200);
    for (let i = 0; i < REFRESH_GRACE_MAX_REPLAYS - 1; i += 1) {
      await refresh(tokens.refreshToken).expect(200);
      expect((await stored(tokens.refreshToken))?.graceReplay?.sealed).toBeDefined();
    }
    await refresh(tokens.refreshToken).expect(200);
    expect((await stored(tokens.refreshToken))?.graceReplay).toBeUndefined();
    await refresh(tokens.refreshToken).expect(401);
  });

  it("does not let a wrong-context attempt burn the real browser's window", async () => {
    const { tokens } = await signIn();
    await refresh(tokens.refreshToken).expect(200);
    await refresh(tokens.refreshToken, 'Mozilla/5.0 (thief)').expect(401);
    expect((await stored(tokens.refreshToken))?.graceReplay).toBeDefined();
    await refresh(tokens.refreshToken).expect(200);
  });

  it('removes the sealed pair once the window is over, on access and by the sweep', async () => {
    const first = await signIn();
    const second = await signIn();
    const third = await signIn();
    await refresh(first.tokens.refreshToken).expect(200);
    await refresh(second.tokens.refreshToken).expect(200);
    expect((await stored(first.tokens.refreshToken))?.graceReplay).toBeDefined();

    later(REFRESH_GRACE_MS + 1000);
    // Access: the late replay is refused and deletes its own blob.
    await refresh(first.tokens.refreshToken).expect(401);
    expect((await stored(first.tokens.refreshToken))?.graceReplay).toBeUndefined();
    // Sweep: any other refresh clears blobs nobody came back for.
    await refresh(third.tokens.refreshToken).expect(200);
    await vi.waitFor(async () => expect((await stored(second.tokens.refreshToken))?.graceReplay).toBeUndefined());
  });
});

describe('ipBucket', () => {
  it('buckets IPv4 by /24 and IPv6 by /64, and unwraps IPv4-mapped addresses', () => {
    expect(ipBucket('203.0.113.9')).toBe(ipBucket('::ffff:203.0.113.200'));
    expect(ipBucket('203.0.113.9')).not.toBe(ipBucket('203.0.114.9'));
    expect(ipBucket('2001:db8:1:2::1')).toBe(ipBucket('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'));
    expect(ipBucket('2001:db8:1:3::1')).not.toBe(ipBucket('2001:db8:1:2::1'));
    expect(ipBucket(undefined)).toBe('');
    // An IPv6 address written with a dotted IPv4 tail buckets like its hex form, not as `raw:`.
    expect(ipBucket('64:ff9b::1.2.3.4')).toBe(ipBucket('64:ff9b::102:304'));
    expect(ipBucket('64:ff9b::1.2.3.4')).toMatch(/^v6:/);
    expect(ipBucket('::ffff:0:1.2.3.4')).toBe(ipBucket('::ffff:0:102:304'));
  });
});

describe('one-time handoffs stay single-use', () => {
  it('a service caller that did not opt in gets no replay and stores no sealed pair', async () => {
    const { tokens } = await signIn();
    await auth.refreshTokens(tokens.refreshToken, { userAgent: browser });
    await expect(auth.refreshTokens(tokens.refreshToken, { userAgent: browser, graceReplay: true })).rejects.toMatchObject({ statusCode: 401 });
    const raw = await AuthSession.collection.findOne({ tokenHash: hashToken(tokens.refreshToken), sessionType: SessionType.REFRESH });
    expect(raw?.graceReplay).toBeUndefined();
  });
});
