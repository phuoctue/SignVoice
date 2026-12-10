import {afterAll, beforeAll, expect, it} from 'vitest';
import mongoose, {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);

it('imports by ID or normalized Vietnamese word/category, reports ambiguity and preserves editor text', async () => {
  const {importMeaningEn} = await import('../scripts/import-meaning-en');
  const db = mongoose.connection.db!;
  const first = new Types.ObjectId(), second = new Types.ObjectId(), editor = new Types.ObjectId();
  const a = new Types.ObjectId(), b = new Types.ObjectId();
  await db.collection('categories').insertMany([{_id: a, name: 'Chào hỏi', slug: 'chao-hoi'}, {_id: b, name: 'Gia đình', slug: 'gia-dinh'}]);
  await db.collection('dictionary_entries').insertMany([
    {_id: first, word: 'Xin chào', categoryId: a, definition: 'Keep Vietnamese', editorialReview: {status: 'APPROVED', version: 3}},
    {_id: second, word: 'Xin chào', categoryId: b},
    {_id: editor, word: 'Cảm ơn', categoryId: a, meaningEn: {text: 'Editor text', source: 'EDITOR', status: 'APPROVED'}},
  ]);
  const rows = [{word: ' XIN  CHÀO ', category: 'chao-hoi', meaningEn: 'Hello'},
    {word: 'Xin chào', meaningEn: 'Ambiguous'}, {word: 'Missing', meaningEn: 'Not found'},
    {word: 'Ignored word', entryId: String(second), meaningEn: 'Hi'},
    {word: 'Cảm ơn', meaningEn: 'Thanks'}];
  expect(await importMeaningEn(db, rows)).toMatchObject({matched: 3, unmatched: 1, ambiguous: 1, skippedExistingEditor: 1, modified: 0});
  expect((await db.collection('dictionary_entries').findOne({_id: first}))?.meaningEn).toBeUndefined();
  expect(await importMeaningEn(db, rows, {apply: true})).toMatchObject({modified: 2});
  expect(await db.collection('dictionary_entries').findOne({_id: first})).toMatchObject({meaningEn: {text: 'Hello', source: 'AI_DRAFT', status: 'DRAFT', updatedAt: expect.any(Date)},
    definition: 'Keep Vietnamese', editorialReview: {status: 'APPROVED', version: 4}});
  expect((await db.collection('dictionary_entries').findOne({_id: editor}))?.meaningEn.text).toBe('Editor text');
  expect(await importMeaningEn(db, [rows[0]], {apply: true, status: 'APPROVED'})).toMatchObject({modified: 1});
  expect((await db.collection('dictionary_entries').findOne({_id: first}))?.meaningEn.status).toBe('APPROVED');
  expect(await importMeaningEn(db, [rows[0], rows[0]], {apply: true})).toMatchObject({ambiguous: 2, modified: 0});
  await expect(importMeaningEn(db, [{word: 'Xin chào', meaningEn: '<b>Unsafe</b>'}], {apply: true})).rejects.toThrow();
  await expect(importMeaningEn(db, [{word: 'Xin chào', entryId: 'bad', meaningEn: 'Hello'}])).rejects.toThrow();
});

it('requires explicit files and guards target, status and confirmation before any connection', async () => {
  const {validateMeaningImportEnvironment} = await import('../scripts/import-meaning-en');
  const source = {MONGODB_URI: 'mongodb+srv://fixture:fixture@test-fixture.mongodb.net/signvoice_test', TEST_ATLAS_CLUSTER_HOST: 'test-fixture.mongodb.net'};
  const args = ['--target', 'test', '--env-file', 'fixture.env', '--input', 'fixture.json'];
  expect(validateMeaningImportEnvironment(source, args)).toMatchObject({apply: false, status: 'DRAFT'});
  expect(validateMeaningImportEnvironment(source, [...args, '--apply', '--confirm', 'signvoice_test', '--status', 'APPROVED']).apply).toBe(true);
  for (const tail of [['--apply'], ['--status', 'PUBLISHED'], ['--apply', '--confirm', 'signvoice'], ['--input', 'other.json']]) {
    expect(() => validateMeaningImportEnvironment(source, [...args, ...tail])).toThrow();
  }
  expect(() => validateMeaningImportEnvironment(source, ['--target', 'test', '--input', 'fixture.json'])).toThrow();
  expect(() => validateMeaningImportEnvironment({...source, MONGODB_URI: source.MONGODB_URI.replace('signvoice_test', 'signvoice')}, args)).toThrow();
  expect(() => validateMeaningImportEnvironment({...source, MONGODB_URI: source.MONGODB_URI + '?tls=false'}, args)).toThrow();
});
