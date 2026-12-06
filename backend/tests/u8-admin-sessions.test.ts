import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import {Request, Response} from 'express';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {AuthSession} from '../src/models/AuthSession.model';
import {User} from '../src/models/User.model';
import {SessionChain} from '../src/models/SessionChain.model';
import * as chains from '../src/services/session-chain.service';
import {getActiveSessions} from '../src/controllers/admin.controller';

const owner = new Types.ObjectId(), other = new Types.ObjectId();
beforeAll(connectDatabase);
afterAll(disconnectDatabase);
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await Promise.all([AuthSession.deleteMany({}), User.deleteMany({}), SessionChain.deleteMany({})]);
  await User.collection.insertMany([
    {_id: owner, email: 'qa@example.test', displayName: 'QA', role: 'USER', status: 'ACTIVE', passwordVersion: 0},
    {_id: other, email: 'other@example.test', status: 'ACTIVE', passwordVersion: 0},
  ]);
  await SessionChain.collection.insertMany([
    {userId: owner, chainId: 'valid', legacyDerived: false, status: 'ACTIVE', guardRevision: 0},
    {userId: owner, chainId: 'revoked', legacyDerived: true, status: 'REVOKED', guardRevision: 1, revokedAt: new Date()},
  ]);
  await AuthSession.collection.insertMany([
    {userId: owner, chainId: 'revoked'}, {userId: owner, userEpoch: 1},
    {userId: owner, passwordVersion: 1}, {userId: owner, expiresAt: new Date(0)},
    {userId: owner, chainId: 'valid'}, {userId: owner}, {userId: other},
  ].map((row, i) => ({_id: new Types.ObjectId(), status: 'ACTIVE', sessionType: 'REFRESH',
    passwordVersion: 0, tokenHash: `secret-${i}`, graceReplay: {sealed: 'secret'},
    expiresAt: new Date(Date.now() + 60000), lastUsedAt: new Date(Date.now() - i * 1000), ...row})));
});
async function call(search = '', page = 1) {
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()} as unknown as Response;
  const next = vi.fn();
  await getActiveSessions({query: {search, page, limit: 1}} as unknown as Request, res, next);
  expect(next).not.toHaveBeenCalled();
  return vi.mocked(res.json).mock.calls[0][0].data;
}
it('paginates effective rows in Mongo without per-session user reads', async () => {
  vi.spyOn(User, 'findById').mockImplementation(() => {throw new Error('unbounded per-session read');});
  const result = await call();
  expect(result.pagination).toEqual({page: 1, limit: 1, total: 3, pages: 3});
  expect(result.sessions[0].userId.email).toBe('qa@example.test');
  for (const secret of ['tokenHash', 'chainId', 'userEpoch', 'graceReplay']) expect(result.sessions[0][secret]).toBeUndefined();
});
it('filters exact normalized email and user ID before counting and pagination', async () => {
  for (const search of [' QA@example.test ', owner.toHexString()]) {
    const result = await call(search, 2);
    expect(result.pagination.total).toBe(2);
    expect(result.sessions).toHaveLength(1);
    expect(String(result.sessions[0].userId._id)).toBe(owner.toHexString());
  }
  expect((await call('missing@example.test')).pagination.total).toBe(0);
});

it('enforcement excludes unchained and sunset legacy chains before counting', async () => {
  await SessionChain.collection.insertOne({userId: owner, chainId: 'legacy', legacyDerived: true, status: 'ACTIVE', guardRevision: 0});
  await AuthSession.collection.insertOne({userId: owner, chainId: 'legacy', status: 'ACTIVE', passwordVersion: 0,
    expiresAt: new Date(Date.now() + 60000), lastUsedAt: new Date(), tokenHash: 'legacy-secret'});
  const transition = {sunsetAt: new Date(Date.now() + 60000), clockBudgetMs: 1000};
  vi.spyOn(chains, 'loadChainTransition').mockImplementation(async () => transition as never);
  expect((await call()).pagination.total).toBe(2);
  transition.sunsetAt = new Date(0);
  expect((await call()).pagination.total).toBe(1);
});
it('does not turn database deadline errors into an empty success', async () => {
  const failure = new Error('operation exceeded time limit');
  vi.spyOn(AuthSession, 'aggregate').mockImplementation(() => {throw failure;});
  const next = vi.fn(), res = {status: vi.fn(), json: vi.fn()};
  await getActiveSessions({query: {}} as Request, res as unknown as Response, next);
  expect(next).toHaveBeenCalledWith(failure);
  expect(res.json).not.toHaveBeenCalled();
});
