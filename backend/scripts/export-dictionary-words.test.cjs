const assert = require('node:assert/strict');
const {test} = require('node:test');
const {mkdtemp, readFile, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const path = require('node:path');
require('tsx/cjs');
const load = () => require('./export-dictionary-words.ts');

test('export requires a new output path and rejects ambiguous CLI arguments', () => {
  const {parseExportArguments} = load();
  assert.deepEqual(parseExportArguments(['--out', 'words.json']), {out: 'words.json'});
  for (const args of [[], ['--out'], ['--out', '--apply'], ['--out', 'a', '--out', 'b'], ['--apply']]) {
    assert.throws(() => parseExportArguments(args));
  }
});

test('export writes only sanitized dictionary fields and never overwrites an owner file', async () => {
  const {exportDictionaryWords} = load();
  const directory = await mkdtemp(path.join(tmpdir(), 'signvoice-export-'));
  let closed = 0;
  const db = {collection(name) {
    assert.equal(name, 'dictionary_entries');
    return {find(filter, options) {
      assert.deepEqual(filter, {});
      assert.deepEqual(options.projection, {_id: 1, word: 1, status: 1, categoryId: 1, meaningEn: 1});
      return {async *[Symbol.asyncIterator]() {
        yield {_id: '0123456789abcdef01234568', word: 'xin chào', status: 'PUBLISHED', categoryId: '0123456789abcdef01234567', password: 'private',
          meaningEn: {text: 'Hello', source: 'EDITOR', status: 'APPROVED', updatedAt: new Date('2026-12-10T00:00:00Z'), updatedBy: 'private'}};
        yield {word: 'https://secret.example/token\nchào', status: null, categoryId: 'not-an-id'};
      }, async close() {closed++;}};
    }};
  }};
  try {
    const out = path.join(directory, 'words.json');
    assert.equal(await exportDictionaryWords(db, out), 2);
    const original = await readFile(out, 'utf8');
    assert.deepEqual(JSON.parse(original), [
      {entryId: '0123456789abcdef01234568', word: 'xin chào', status: 'PUBLISHED', categoryId: '0123456789abcdef01234567',
        meaningEn: {text: 'Hello', source: 'EDITOR', status: 'APPROVED', updatedAt: '2026-12-10T00:00:00.000Z'}},
      {word: '[redacted] chào', status: '', categoryId: ''},
    ]);
    await assert.rejects(exportDictionaryWords(db, out), {code: 'EEXIST'});
    assert.equal(await readFile(out, 'utf8'), original);
    assert.equal(closed, 2);
  } finally {await rm(directory, {recursive: true, force: true});}
});

test('cursor failure closes the cursor and does not publish a partial export', async () => {
  const {exportDictionaryWords} = load();
  const directory = await mkdtemp(path.join(tmpdir(), 'signvoice-export-'));
  let closed = false;
  const db = {collection() {return {find() {return {
    async *[Symbol.asyncIterator]() {yield {word: 'chào'}; throw new Error('cursor failure');},
    async close() {closed = true;},
  };}};}};
  const out = path.join(directory, 'words.json');
  try {
    await assert.rejects(exportDictionaryWords(db, out), /cursor failure/);
    assert.equal(closed, true);
    await assert.rejects(readFile(out), {code: 'ENOENT'});
  } finally {await rm(directory, {recursive: true, force: true});}
});
