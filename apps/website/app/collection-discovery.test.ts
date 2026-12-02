import assert from 'node:assert/strict';
import test from 'node:test';
import {decodePublicCollections} from './(app)/app/tu-dien/bo-suu-tap/collection-data.ts';
import {discoveryQuery} from '../lib/collection-discovery.ts';

test('discovery URL state is bounded and invalid filters fall back safely', () => {
  const cursor = `payload.${'a'.repeat(43)}`;
  assert.deepEqual(discoveryQuery(new URLSearchParams({search:' Gia dinh ',sort:'popular',topic:'c'.repeat(24),cursor})),
    {search:'Gia dinh',sort:'popular',topic:'c'.repeat(24),cursor});
  assert.deepEqual(discoveryQuery(new URLSearchParams({search:'x'.repeat(90),sort:'bad',topic:'bad',cursor:'bad'})),
    {search:'x'.repeat(80),sort:'newest',topic:'',cursor:''});
  assert.equal(discoveryQuery(new URLSearchParams({cursor:`${'a'.repeat(2048)}.${'a'.repeat(43)}`})).cursor,'');
});

test('discovery decodes bounded topics, cursor and counters; keeps legacy responses',()=>{
  const decoded=decodePublicCollections({items:[{_id:'a'.repeat(24),shareCode:'b'.repeat(32),name:'Bộ mới',saveCount:3,importCount:3}],topics:[{_id:'c'.repeat(24),name:'Gia đình'}],nextCursor:'signed.cursor',pagination:{total:1,page:1,pages:1}});
  assert.equal(decoded?.nextCursor,'signed.cursor');
  assert.deepEqual(decoded?.topics,[{id:'c'.repeat(24),name:'Gia đình'}]);
  assert.equal(decoded?.items[0].saves,3);
  assert.equal(decodePublicCollections({items:[],pagination:{}})?.nextCursor,undefined);
});

test('pending discovery search merges with the latest URL filters and clears pagination', () => {
  const current = new URLSearchParams({search:'old', sort:'popular', topic:'c'.repeat(24), cursor:`payload.${'a'.repeat(43)}`});
  // These selections happen after the search draft, before its timer fires.
  current.set('sort', 'newest');
  current.set('topic', 'd'.repeat(24));
  assert.deepEqual(discoveryQuery(current, {search:'pending query', cursor:''}), {
    search:'pending query', sort:'newest', topic:'d'.repeat(24), cursor:'',
  });
});

test('discovery navigation preserves a restored query when changing only one filter', () => {
  assert.deepEqual(discoveryQuery(new URLSearchParams('search=restored&sort=popular'), {topic:'c'.repeat(24), cursor:''}), {
    search:'restored', sort:'popular', topic:'c'.repeat(24), cursor:'',
  });
});
