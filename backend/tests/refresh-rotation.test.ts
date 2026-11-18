import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { AuthSession, SessionStatus, SessionType } from '../src/models/AuthSession.model';
import * as auth from '../src/services/auth.service';
import { hashToken } from '../src/utils/jwt.util';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);

it.each([SessionType.ACCESS, SessionType.REFRESH])(
  'an interrupted refresh with a failed %s insert preserves the old pair',
  async type => {
    const account = await auth.registerUser({
      email: `rotation-${randomUUID()}@example.com`, password: 'RotationTest123!', displayName: 'Rotation fixture',
    });
    // Historical rows in compatibility mode match the incident.
    const original = await AuthSession.findOne({ tokenHash: hashToken(account.tokens.refreshToken) }).orFail();
    const filter = { userId: original.userId };
    await AuthSession.collection.updateMany(filter, { $unset: { chainId: '' } });
    const app = await createApp();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    let reachedInsert!: () => void;
    let releaseInsert!: () => void;
    const insertReached = new Promise<void>(resolve => { reachedInsert = resolve; });
    const insertReleased = new Promise<void>(resolve => { releaseInsert = resolve; });
    const writeFailure = new Error('Injected session insert failure');
    const actual = AuthSession.collection.insertOne;
    const insert = vi.spyOn(AuthSession.collection, 'insertOne').mockImplementation(async function (row, options) {
      if (row.sessionType === type && row.userId.equals(original.userId)) {
        reachedInsert();
        await insertReleased;
        throw writeFailure;
      }
      return actual.call(AuthSession.collection, row, options);
    });
    const refresh = vi.spyOn(auth, 'refreshTokens');
    const body = JSON.stringify({ refreshToken: account.tokens.refreshToken });
    const client = httpRequest({
      host: '127.0.0.1', port: (server.address() as AddressInfo).port,
      path: '/api/v1/auth/refresh', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    });
    client.on('error', () => {});
    client.end(body);
    try {
      await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      const outcome = (refresh.mock.results[0].value as Promise<unknown>).catch(error => error);
      await Promise.race([
        insertReached,
        outcome.then(() => { throw new Error('Refresh ended before the insert'); }),
      ]);
      const closed = new Promise<void>(resolve => { client.once('close', resolve); });
      client.destroy();
      await closed;
      releaseInsert();
      expect(await outcome).toBe(writeFailure);
      const rows = await AuthSession.find(filter);
      expect(rows.map(row => [row.sessionType, row.status]).sort()).toEqual([
        [SessionType.ACCESS, SessionStatus.ACTIVE], [SessionType.REFRESH, SessionStatus.ACTIVE],
      ]);

      insert.mockRestore();
      await request(server).post('/api/v1/auth/refresh').send({ refreshToken: account.tokens.refreshToken }).expect(200);
    } finally {
      releaseInsert();
      client.destroy();
      insert.mockRestore();
      refresh.mockRestore();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  },
);
