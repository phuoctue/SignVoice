import {afterEach, expect, it, vi} from 'vitest';
import {Request, Response} from 'express';
import {Types} from 'mongoose';
import {User} from '../src/models/User.model';
import {AuthSession} from '../src/models/AuthSession.model';
import {effectiveSessions} from '../src/services/session-chain.service';
import {writeContent} from '../src/services/content-management.service';
import {getActiveSessions} from '../src/controllers/admin.controller';
import {createDictionary} from '../src/controllers/admin-management.controller';
vi.mock('../src/services/session-chain.service', () => ({effectiveSessions: vi.fn(), revokeSessionChain: vi.fn()}));
vi.mock('../src/services/content-management.service', () => ({writeContent: vi.fn()}));
afterEach(() => vi.restoreAllMocks());

it('non-publisher creation always sends DRAFT to the content writer', async () => {
  const req = {user: {permissions: ['dictionary:write']}, body: {word: 'QA', status: 'PUBLISHED'}} as unknown as Request;
  vi.mocked(writeContent).mockResolvedValue({status: 'DRAFT'} as never);
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()} as unknown as Response;
  const next = vi.fn();
  await createDictionary(req, res, next);
  expect(writeContent).toHaveBeenCalledWith(req.user, {word: 'QA', status: 'DRAFT'});
  expect(next).not.toHaveBeenCalled();
});

it('admin filters sessions by exact email before pagination and never returns secrets', async () => {
  const own = new Types.ObjectId(), other = new Types.ObjectId();
  const rows = [own, other].map(userId => ({userId, toObject: () => ({userId, deviceInfo: 'QA', tokenHash: 'secret', chainId: 'secret', userEpoch: 3})}));
  vi.mocked(effectiveSessions).mockResolvedValue(rows as never);
  const select = vi.fn().mockResolvedValue([{_id: own}]);
  const find = vi.spyOn(User, 'find').mockReturnValue({select} as never);
  vi.spyOn(AuthSession, 'populate').mockResolvedValue([]);
  const req = {query: {search: ' QA@example.test ', page: 1, limit: 1}} as unknown as Request;
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()} as unknown as Response;
  const next = vi.fn();
  await getActiveSessions(req, res, next);
  expect(next).not.toHaveBeenCalled();
  expect(find).toHaveBeenCalledWith({email: 'qa@example.test'});
  const result = vi.mocked(res.json).mock.calls[0][0].data;
  expect(result.pagination.total).toBe(1);
  expect(result.sessions).toEqual([{userId: own, deviceInfo: 'QA'}]);
});
