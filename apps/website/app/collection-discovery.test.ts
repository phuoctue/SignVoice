import assert from 'node:assert/strict';
import test from 'node:test';
import {decodePublicCollections} from './(app)/app/tu-dien/bo-suu-tap/collection-data.ts';

test('discovery decodes bounded topics, cursor and counters; keeps legacy responses',()=>{
  const decoded=decodePublicCollections({items:[{_id:'a'.repeat(24),shareCode:'b'.repeat(32),name:'Bộ mới',saveCount:3,importCount:3}],topics:[{_id:'c'.repeat(24),name:'Gia đình'}],nextCursor:'signed.cursor',pagination:{total:1,page:1,pages:1}});
  assert.equal(decoded?.nextCursor,'signed.cursor');
  assert.deepEqual(decoded?.topics,[{id:'c'.repeat(24),name:'Gia đình'}]);
  assert.equal(decoded?.items[0].saves,3);
  assert.equal(decodePublicCollections({items:[],pagination:{}})?.nextCursor,undefined);
});
