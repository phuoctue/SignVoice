import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeTeachingGrant, decodeTeachingStatus, decodeGrantedCollections, decodeTeachingRequests} from '../lib/collection-teaching.ts';
import {decodeInbox} from '../lib/notifications.ts';
import {decodeSharedCollection} from './(app)/app/tu-dien/bo-suu-tap/collection-data.ts';

const row = {id: '1'.repeat(24), collectionId: '2'.repeat(24), status: 'PENDING', version: 1, message: 'Xin phép dạy.'};
test('LEARN requests and public collection permissions remain independent and fail closed', () => {
  assert.equal(decodeTeachingGrant({...row, kind: 'LEARN'})?.kind, 'LEARN');
  assert.equal(decodeTeachingGrant({...row, kind: 'ADMIN'}), undefined);
  assert.equal(decodeTeachingStatus({collectionId: row.collectionId, own: false, ownerName: 'Lan', allowed: true, grant: null})?.allowed, true);
  const data = decodeSharedCollection({collection: {_id: row.collectionId, name: 'Bộ học', ownerName: 'Lan', allowSaveForLearning: true, allowTeaching: false}, items: [], pagination: {page: 1, pages: 1, total: 0}});
  assert.equal(data?.collection.allowSaveForLearning, true);
  assert.equal(data?.collection.allowTeaching, false);
  assert.equal(data?.collection.ownerName, 'Lan');
});
test('teaching permission decoders reject unknown statuses and incomplete grants rather than enabling actions', () => {
  assert.equal(decodeTeachingGrant({...row, status: 'OWNER'}), undefined);
  assert.equal(decodeTeachingGrant({...row, version: 0}), undefined);
  assert.equal(decodeTeachingGrant(row)?.id, row.id);
  assert.equal('teacherId' in (decodeTeachingGrant({...row, teacherId: '3'.repeat(24)}) ?? {}), false);
  assert.equal('ownerId' in (decodeTeachingGrant({...row, ownerId: '4'.repeat(24)}) ?? {}), false);
  assert.equal(decodeTeachingStatus({collectionId: row.collectionId, own: false, ownerName: 'An', grant: {}}), undefined);
  assert.equal(decodeTeachingStatus({collectionId: row.collectionId, own: false, ownerName: 'An', grant: null})?.grant, null);
  assert.equal(decodeTeachingRequests({items: [{...row, status: 'APPROVED'}], pages: 1})?.items[0].status, 'APPROVED');
  assert.equal(decodeTeachingRequests({items: [row, {}], pages: 1}), undefined);
  assert.equal(decodeGrantedCollections({items: [{collectionId: row.collectionId, name: 'Bộ', ownerName: 'An'}], pages: 1})?.items[0].ownerName, 'An');
});
test('permission notifications navigate only to a known collection or teacher workspace', () => {
  const notice = {_id: row.id, title: 'Có yêu cầu dùng bộ để dạy', body: 'Mở bộ để xem.', kind: 'TEACHER'};
  assert.equal(decodeInbox({items: [{...notice, route: `/app/tu-dien/bo-suu-tap/${row.collectionId}`} ]})?.[0].href, `/app/tu-dien/bo-suu-tap/${row.collectionId}`);
  for (const route of ['https://evil.test/app/giao-vien', '/app/tu-dien/bo-suu-tap/../../ho-so', '/app/tu-dien/bo-suu-tap/invalid']) assert.equal(decodeInbox({items: [{...notice, route}]})?.[0].href, undefined);
});
