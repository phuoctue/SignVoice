import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { startServer } from '../src/server';
import { env } from '../src/config/env';
import { createApp } from '../src/app';
import { ensureLearningIndexes } from '../src/services/learning-indexes.service';
import { startNotificationDelivery } from '../src/services/notification.service';
import { startGuestLedgerExporter } from '../src/services/guest-ledger.service';
import { startGuestCleanup } from '../src/services/guest-cleanup.service';

vi.mock('../src/config/env', () => ({
  env: { isProduction: false, NODE_ENV: 'development', PORT: 3002 },
  validateEnv: vi.fn(),
}));
vi.mock('../src/app', () => ({
  createApp: vi.fn(async () => ({ listen: vi.fn(), locals: {} })),
}));
vi.mock('../src/config/database', () => ({
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));
vi.mock('../src/services/session-chain.service', () => ({ loadChainTransition: vi.fn() }));
vi.mock('../src/services/learning-indexes.service', () => ({ ensureLearningIndexes: vi.fn() }));
vi.mock('../src/services/notification.service', () => ({ startNotificationDelivery: vi.fn() }));
vi.mock('../src/services/guest-ledger.service', () => ({ startGuestLedgerExporter: vi.fn() }));
vi.mock('../src/services/guest-cleanup.service', () => ({ startGuestCleanup: vi.fn() }));

describe('server background jobs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it.each([[false, false], [true, false], [false, true]])('starts jobs only in production (%s), skips indexes only on Local Atlas (%s)', async (isProduction, isLocalAtlas) => {
    env.isProduction = isProduction;
    env.isLocalAtlas = isLocalAtlas;
    env.NODE_ENV = isProduction ? 'production' : 'development';
    vi.spyOn(process, 'on').mockReturnValue(process);

    await startServer();

    expect(createApp).toHaveBeenCalledOnce();
    expect(ensureLearningIndexes).toHaveBeenCalledTimes(Number(!isLocalAtlas));
    const expectedStarts = Number(isProduction);
    expect(startNotificationDelivery).toHaveBeenCalledTimes(expectedStarts);
    expect(startGuestLedgerExporter).toHaveBeenCalledTimes(expectedStarts);
    expect(startGuestCleanup).toHaveBeenCalledTimes(expectedStarts);
  });

  it('logs only the error name for an unhandled Mongo rejection and exits', async () => {
    env.isProduction = false;
    const on = vi.spyOn(process, 'on').mockReturnValue(process);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('process exited'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await startServer();

    const handler = on.mock.calls.find(([event]) => event === 'unhandledRejection')?.[1];
    expect(handler).toBeTypeOf('function');
    const error = new mongoose.mongo.MongoServerError({ message: 'mongodb+srv://example-user:example-pass@cluster.example.test' });
    expect(() => handler?.(error)).toThrow('process exited');
    expect(log.mock.calls).toEqual([['❌ Unhandled rejection:', 'MongoServerError']]);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
