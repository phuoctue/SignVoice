import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeAdminAuth, buildAdminModules, buildAdminListUrl} from './(app)/app/quan-tri/quan-tri-data.ts';
import {dictionaryStatusesFor} from './(app)/app/quan-tri/dictionary-import-data.ts';
import config from '../next.config.mjs';

test('custom USER editor can enter dictionary without receiving publish or system access', () => {
  const auth = decodeAdminAuth({role: 'USER', customRoleId: 'abc', permissions: ['dictionary:read', 'dictionary:write', 'categories:read']});
  assert.equal(auth.isStaff, true);
  assert.equal(auth.isAdmin, false);
  assert.equal(auth.can('content:publish'), false);
  assert.ok(buildAdminModules(auth).some(module => module.key === 'dictionary'));
  assert.equal(dictionaryStatusesFor(false).includes('PUBLISHED'), false);
});

test('legacy admin sessions URL opens existing management page with user filtering', async () => {
  assert.deepEqual(await config.redirects(), [{source: '/admin/sessions', destination: '/app/quan-tri/phien-dang-nhap', permanent: false}]);
  const url = new URL(buildAdminListUrl('sessions', {search: ' qa@example.test ', page: 2}), 'https://example.test');
  assert.equal(url.pathname, '/api/v1/admin/sessions');
  assert.equal(url.searchParams.get('search'), 'qa@example.test');
  assert.equal(url.searchParams.get('page'), '2');
});
