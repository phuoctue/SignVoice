import {afterEach, expect, it, vi} from 'vitest';
import {Request, Response} from 'express';
import {Types} from 'mongoose';
import {listAdminSessions} from '../src/services/admin-session-list.service';
import {writeContent} from '../src/services/content-management.service';
import {getActiveSessions} from '../src/controllers/admin.controller';
import {createDictionary} from '../src/controllers/admin-management.controller';
vi.mock('../src/services/session-chain.service', () => ({effectiveSessions: vi.fn(), revokeSessionChain: vi.fn()}));
vi.mock('../src/services/admin-session-list.service', () => ({listAdminSessions: vi.fn()}));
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

it('admin forwards trimmed search and pagination to the bounded session query', async () => {
  const own = new Types.ObjectId();
  vi.mocked(listAdminSessions).mockResolvedValue({sessions: [{userId: own, deviceInfo: 'QA'}], total: 1});
  const req = {query: {search: ' QA@example.test ', page: 2, limit: 1}} as unknown as Request;
  const res = {status: vi.fn().mockReturnThis(), json: vi.fn()} as unknown as Response;
  const next = vi.fn();
  await getActiveSessions(req, res, next);
  expect(next).not.toHaveBeenCalled();
  expect(listAdminSessions).toHaveBeenCalledWith('QA@example.test', 1, 1);
  const result = vi.mocked(res.json).mock.calls[0][0].data;
  expect(result.pagination).toEqual({page: 2, limit: 1, total: 1, pages: 1});
  expect(result.sessions).toEqual([{userId: own, deviceInfo: 'QA'}]);
});
