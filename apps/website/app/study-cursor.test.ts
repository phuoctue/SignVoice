import assert from 'node:assert/strict';
import {test} from 'node:test';
import {locateStudyPosition} from './(app)/app/tu-dien/learn-data.ts';
import {ApiError} from '../lib/app-session.ts';
import {decodeStudyCursor, saveStudyCursor} from '../lib/study-cursor.ts';
import {pickContinueSuggestion, readSavedStudyPages, type SessionRequest} from '../lib/learning-today.ts';
import {clearSessionHint} from '../lib/auth-session.ts';

test('identity lookup loads only the page resolved by the server instead of scanning pages', async () => {
  const loaded: number[] = [];
  const page = {items: [{id: 'first'}], pageSize: 20, total: 1000, pages: 50};
  const result = await locateStudyPosition({wordId: 'target'}, 1, page, async n => {
    loaded.push(n); return {...page, items: [{id: n === 40 ? 'target' : 'other'}]};
  }, async () => ({page: 40, entryId: 'target'}));
  assert.equal(result?.page, 40);
  assert.equal(result?.wordId, 'target');
  assert.deepEqual(loaded, [40]);
});

test('a removed identity never scans pages and preserves legacy page-ten conversion', async () => {
  const page = {items: Array.from({length: 20}, (_, i) => ({id: `w-${i}`})), pageSize: 20, total: 1000, pages: 50};
  const result = await locateStudyPosition({wordId: 'removed'}, 1, page,
    async () => {throw new Error('must not scan');}, async () => ({page: 1, entryId: 'w-0'}));
  assert.equal(result, undefined);
  const legacy = await locateStudyPosition({legacyPage: 2}, 1, page, async () => {throw new Error('already local');});
  assert.equal(legacy?.wordId, 'w-10');
});

const id = '51a110ca1d1c700000000001';
const cursor = {entryId: id, version: 3, ordinal: 21, page: 2, pageSize: 20, word: 'Gia đình', contentVersion: '2026-12-09', updatedAt: '2026-12-09'};
test('cursor conflicts return the latest position without an automatic overwrite; offline writes propagate', async () => {
  let writes = 0;
  const request = (async () => {writes++; throw new ApiError(409, 'CURSOR_CONFLICT', cursor);}) as SessionRequest;
  assert.deepEqual(await saveStudyCursor(request, id, id, 1), {cursor, conflict: true});
  assert.equal(writes, 1);
  await assert.rejects(saveStudyCursor((async () => {throw new Error('offline');}) as SessionRequest, id, id, 1), /offline/);
  assert.equal(decodeStudyCursor({...cursor, version: -1}), undefined);
  assert.equal(decodeStudyCursor({...cursor, page: 0}), undefined);
});
test('Home uses the server ordinal and distinguishes current page20 storage from legacy page10', () => {
  const topics = [{id, name: 'Family', learningCount: 30, rememberedCount: 0, dueCount: 0, totalCount: 30}];
  const modern = readSavedStudyPages('a', [id], {getItem: () => JSON.stringify({accountId: 'a', page: 2, pageSize: 20})});
  const legacy = readSavedStudyPages('a', [id], {getItem: () => JSON.stringify({accountId: 'a', page: 2})});
  assert.equal(pickContinueSuggestion(topics, modern)?.lessonNumber, 21);
  assert.equal(pickContinueSuggestion(topics, legacy)?.lessonNumber, 11);
  assert.equal(pickContinueSuggestion(topics, legacy, {...cursor, topicId: id})?.lessonNumber, 21);
  assert.equal(pickContinueSuggestion(topics, legacy, {...cursor, version: 0, ordinal: 1, topicId: id})?.lessonNumber, 11);
});

test('logout discards pending cursor writes for the old account and retains its local position', () => {
  const key = `signvoice.study.position.v1:${id}:topic`;
  const other = 'signvoice.study.position.v1:other:topic';
  const values = new Map([['flutter.user_id', JSON.stringify(id)], [key, JSON.stringify({wordId: id, pending: true})],
    [other, JSON.stringify({wordId: id, pending: true})]]);
  const store = {get length() {return values.size;}, key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => {values.set(key, value);},
    removeItem: (key: string) => {values.delete(key);}};
  clearSessionHint(store);
  assert.deepEqual(JSON.parse(values.get(key) ?? 'null'), {wordId: id, pending: false});
  assert.equal(JSON.parse(values.get(other) ?? 'null').pending, true);
});
