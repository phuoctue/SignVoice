import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { startServer } from '../src/server';
import { env, validateNextProxyConfig } from '../src/config/env';
import { createApp } from '../src/app';
import { warmNextDocuments } from '../src/next-document-warmup';
import { ensureLearningIndexes } from '../src/services/learning-indexes.service';
import {ensureSentenceIndexes} from '../src/services/sentence-indexes.service';
import {ensureTeacherApplicationIndexes} from '../src/services/teacher-indexes.service';
import { startNotificationDelivery } from '../src/services/notification.service';
import {initializeRewards, startRewardsJob} from '../src/services/rewards.service';
import { startGuestLedgerExporter } from '../src/services/guest-ledger.service';
import { startGuestCleanup } from '../src/services/guest-cleanup.service';

vi.mock('../src/config/env', () => ({
  env: { isProduction: false, NODE_ENV: 'development', PORT: 3002 },
  validateEnv: vi.fn(),
  validateNextProxyConfig: vi.fn(),
}));
vi.mock('../src/next-document-warmup', () => ({ warmNextDocuments: vi.fn() }));
vi.mock('../src/app', () => ({
  createApp: vi.fn(async () => ({ listen: vi.fn(), locals: {} })),
}));
vi.mock('../src/config/database', () => ({
  connectDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
}));
vi.mock('../src/services/session-chain.service', () => ({ loadChainTransition: vi.fn() }));
vi.mock('../src/services/learning-indexes.service', () => ({ ensureLearningIndexes: vi.fn() }));
vi.mock('../src/services/sentence-indexes.service', () => ({ensureSentenceIndexes: vi.fn()}));
vi.mock('../src/services/teacher-indexes.service', () => ({ensureTeacherApplicationIndexes: vi.fn()}));
vi.mock('../src/services/notification.service', () => ({ startNotificationDelivery: vi.fn() }));
vi.mock('../src/services/rewards.service', () => ({initializeRewards: vi.fn(), startRewardsJob: vi.fn()}));
vi.mock('../src/services/guest-ledger.service', () => ({ startGuestLedgerExporter: vi.fn() }));
vi.mock('../src/services/guest-cleanup.service', () => ({ startGuestCleanup: vi.fn() }));

describe('server background jobs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.mocked(validateNextProxyConfig).mockReset();
    vi.mocked(warmNextDocuments).mockReset();
  });

  it.each([[false, false], [true, false], [false, true]])('starts jobs only in production (%s), skips indexes only on Local Atlas (%s)', async (isProduction, isLocalAtlas) => {
    env.isProduction = isProduction;
    env.isLocalAtlas = isLocalAtlas;
    env.NODE_ENV = isProduction ? 'production' : 'development';
    vi.spyOn(process, 'on').mockReturnValue(process);

    await startServer();

    expect(createApp).toHaveBeenCalledOnce();
    expect(ensureLearningIndexes).toHaveBeenCalledTimes(Number(!isLocalAtlas));
    expect(ensureSentenceIndexes).toHaveBeenCalledWith({provision: !isLocalAtlas && !isProduction});
    expect(ensureTeacherApplicationIndexes).toHaveBeenCalledWith({provision: true});
    expect(initializeRewards).toHaveBeenCalledOnce();
    const expectedStarts = Number(isProduction);
    expect(startNotificationDelivery).toHaveBeenCalledTimes(expectedStarts);
    expect(startRewardsJob).toHaveBeenCalledTimes(expectedStarts);
    expect(startGuestLedgerExporter).toHaveBeenCalledTimes(expectedStarts);
    expect(startGuestCleanup).toHaveBeenCalledTimes(expectedStarts);
    // The Next listener is read in production only, and nothing is warmed while the proxy is off.
    expect(validateNextProxyConfig).toHaveBeenCalledTimes(expectedStarts);
    expect(warmNextDocuments).not.toHaveBeenCalled();
  });

  it.each([true, false])('warms the Next documents before accepting requests, in production only (%s)', async isProduction => {
    env.isProduction = isProduction;
    env.isLocalAtlas = false;
    vi.spyOn(process, 'on').mockReturnValue(process);
    const target = new URL('http://127.0.0.1:3003');
    vi.mocked(validateNextProxyConfig).mockReturnValueOnce(target);
    const listen = vi.fn();
    vi.mocked(createApp).mockResolvedValueOnce({ listen, locals: {} } as unknown as Awaited<ReturnType<typeof createApp>>);
    const order: string[] = [];
    vi.mocked(ensureTeacherApplicationIndexes).mockImplementationOnce(async () => {order.push('teacher-storage');});
    vi.mocked(warmNextDocuments).mockImplementationOnce(async () => {
      await new Promise(resolve => setImmediate(resolve));
      order.push('warm');
    });
    listen.mockImplementationOnce(() => { order.push('listen'); });

    await startServer();

    expect(order).toEqual(isProduction ? ['teacher-storage', 'warm', 'listen'] : ['teacher-storage', 'listen']);
    expect(vi.mocked(warmNextDocuments).mock.calls).toEqual(isProduction ? [[target]] : []);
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
  it('F2 fails startup before creating traffic when Atlas sentence indexes are missing', async () => {
    env.isLocalAtlas = true;
    vi.spyOn(process, 'on').mockReturnValue(process);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process, 'exit').mockImplementation(() => {throw new Error('startup blocked');});
    vi.mocked(ensureSentenceIndexes).mockRejectedValueOnce(new Error('SENTENCE_INDEXES_NOT_READY'));
    await expect(startServer()).rejects.toThrow('startup blocked');
    expect(createApp).not.toHaveBeenCalled();
  });
  it('fails startup before creating traffic when teacher storage cannot be provisioned', async () => {
    vi.spyOn(process, 'on').mockReturnValue(process);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process, 'exit').mockImplementation(() => {throw new Error('startup blocked');});
    vi.mocked(ensureTeacherApplicationIndexes).mockRejectedValueOnce(new Error('TEACHER_INDEXES_NOT_READY'));
    await expect(startServer()).rejects.toThrow('startup blocked');
    expect(createApp).not.toHaveBeenCalled();
  });
});
