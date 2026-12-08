import assert from 'node:assert/strict';
import {test} from 'node:test';
import {authNotice} from '../lib/auth-rules.ts';
import * as reports from '../lib/content-reports.ts';
import {decodeStaffContentDetail} from './(app)/app/quan-tri/quan-tri-data.ts';
test('moderation detail preserves creator name and creation date separately from the last editor', () => {
  const detail = decodeStaffContentDetail({_id: 'a'.repeat(24), createdBy: {_id: 'b'.repeat(24), displayName: 'QA Creator'}, createdAt: '2026-12-05T00:00:00Z', lastModifiedBy: {displayName: 'Editor'}});
  assert.equal(detail.creatorName, 'QA Creator');
  assert.equal(detail.createdAt, '2026-12-05T00:00:00Z');
});
test('closed accounts receive a retained-data notice without changing normal logout', () => {
  assert.equal(authNotice('account-deleted'), 'Tài khoản đã được đóng. Dữ liệu vẫn được giữ.');
  assert.equal(authNotice('<script>'), undefined);
});
test('reports round-trip search, all statuses and pagination in the URL', () => {
  const query = {status: '', search: 'Main & QA', page: 3};
  const url = new URL(reports.reportReturnUrl('/app/quan-tri?muc=reports', query), 'http://localhost');
  assert.deepEqual(reports.readReportQuery(url.searchParams), query);
  assert.equal(url.searchParams.get('muc'), 'reports');
  assert.deepEqual(reports.readReportQuery(new URLSearchParams('page=-2&status=INVALID')), {status: 'OPEN', search: '', page: 1});
});
