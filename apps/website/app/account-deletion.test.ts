import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeDeletion, deletionMessage} from '../lib/account-deletion.ts';
import {createAppSession} from '../lib/app-session.ts';

test('deletion status validates server data and rounds the seven-day grace upward', () => {
  const status = decodeDeletion({status: 'PENDING', scheduledPurgeAt: '2026-12-16T06:00:00Z', remainingSeconds: 86401});
  assert.ok(status);
  assert.equal(status?.remainingDays, 2);
  assert.match(deletionMessage(status), /Tài khoản sẽ bị xóa vĩnh viễn.*còn 2 ngày/);
  assert.equal(decodeDeletion({status: 'PENDING', scheduledPurgeAt: 'invalid', remainingSeconds: 10}), undefined);
  assert.equal(decodeDeletion({status: 'PENDING', scheduledPurgeAt: '2026-12-16T06:00:00Z', remainingSeconds: -1}), undefined);
  assert.equal(decodeDeletion({status: 'UNKNOWN'}), undefined);
  assert.equal(decodeDeletion({status: 'CANCELLED'})?.pending, false);
  assert.equal(decodeDeletion({status: 'PURGE_FAILED', scheduledPurgeAt: '2026-12-16T06:00:00Z', remainingSeconds: 0})?.pending, true);
});
test('password re-auth rejection keeps the verified session and allows status/cancellation', async () => {
  let refreshes = 0;
  const session = createAppSession(() => assert.fail('re-auth must not expire the session'), async input => {
    const path = String(input);
    if (path.endsWith('/refresh')) {refreshes++; return Response.json({success: true, data: {accessToken: 'fixture', refreshToken: 'unused'}});}
    if (path.endsWith('/me')) return Response.json({success: true, data: {id: 'a'.repeat(24), displayName: 'Test', isGuest: false, permissions: []}});
    if (path.endsWith('/deletion-request')) return Response.json({success: false, error: {code: 'REAUTH_REQUIRED'}}, {status: 401});
    return Response.json({success: true, data: {ok: true}});
  });
  try {
    assert.equal((await session.restore(true)).status, 'ready');
    await assert.rejects(session.request('/api/v1/users/me/deletion-request', decodeDeletion, {method: 'POST', body: {currentPassword: 'wrong'}}), {code: 'REAUTH_REQUIRED'});
    await session.request('/api/v1/users/profile', value => value);
    assert.equal(refreshes, 1);
  } finally {session.close();}
});
