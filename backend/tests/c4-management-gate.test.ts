import {describe, it, expect, vi} from 'vitest';
import {Request, Response} from 'express';
import {requireManagement, requireAdmin, requirePermission} from '../src/common/middlewares/auth.middleware';

describe('custom dictionary editor management gate', () => {
  it('accepts granular content access without granting system or publish access', () => {
    const req = {user: {permissions: ['dictionary:read', 'dictionary:write', 'categories:read']}} as unknown as Request;
    const next = vi.fn();
    requireManagement(req, {} as Response, next);
    expect(next).toHaveBeenCalledWith();
    for (const gate of [requireAdmin, requirePermission('content:publish')]) {
      next.mockClear(); gate(req, {} as Response, next);
      expect(next.mock.calls[0][0]).toMatchObject({statusCode: 403});
    }
  });
  it('still rejects ordinary users and missing auth', () => {
    for (const [req, statusCode] of [[{user: {permissions: []}}, 403], [{}, 401]] as const) {
      const next = vi.fn();
      requireManagement(req as unknown as Request, {} as Response, next);
      expect(next.mock.calls[0][0]).toMatchObject({statusCode});
    }
  });
});
