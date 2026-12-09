import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import mongoose, {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);
describe('owner-run editorial backfill', () => {
  it('defaults to dry-run, applies missing metadata once and never resets an existing review', async () => {
    const {backfillEditorialMetadata} = await import('../scripts/backfill-editorial-metadata');
    const db = mongoose.connection.db!;
    const collection = db.collection('dictionary_entries');
    const createdAt = new Date('2025-01-02T03:04:05Z');
    const first = new Types.ObjectId(), second = new Types.ObjectId(), third = new Types.ObjectId();
    await collection.insertMany([
      {_id: first, tags: ['vsl400'], notes: 'Nguồn: VSL400 record', contentSource: 'AI_DRAFT', createdAt},
      {_id: second, tags: ['viesign-10k'], contentSource: 'HUMAN', editorialReview: {status: 'APPROVED', version: 8, note: 'Keep review'},
        provenance: {originalSource: 'ORIGINAL', sourceRef: 'Immutable source'}},
      {_id: third, provenance: {originalSource: 'VSL400', sourceRef: 'Stored source without legacy tags'}},
    ]);
    expect(await backfillEditorialMetadata(db)).toMatchObject({matched: 3, modified: 0});
    expect((await collection.findOne({_id: first}))?.provenance).toBeUndefined();
    expect(await backfillEditorialMetadata(db, true)).toMatchObject({matched: 3, modified: 3});
    expect(await collection.findOne({_id: first})).toMatchObject({provenance: {originalSource: 'VSL400', sourceRef: 'VSL400 record', importedAt: createdAt},
      editorialReview: {status: 'UNREVIEWED', version: 0}, mediaRights: {state: 'UNKNOWN', evidenceRef: 'docs/licenses/VSL400.md'}});
    expect(await collection.findOne({_id: second})).toMatchObject({provenance: {originalSource: 'ORIGINAL'}, editorialReview: {status: 'APPROVED', version: 8},
      mediaRights: {state: 'UNKNOWN', evidenceRef: 'docs/licenses/VieSign-10K.md'}});
    expect(await collection.findOne({_id: third})).toMatchObject({mediaRights: {state: 'UNKNOWN', evidenceRef: 'docs/licenses/VSL400.md'}});
    expect(await backfillEditorialMetadata(db, true)).toMatchObject({matched: 0, modified: 0});
  });
  it('guards target and write confirmations offline before any connection', async () => {
    const {validateEditorialBackfillEnvironment} = await import('../scripts/backfill-editorial-metadata');
    const prod = {MONGODB_URI: 'mongodb+srv://fixture:fixture@cluster0.mkxvifd.mongodb.net/signvoice'};
    const test = {MONGODB_URI: 'mongodb+srv://fixture:fixture@test-fixture.mongodb.net/signvoice_test', TEST_ATLAS_CLUSTER_HOST: 'test-fixture.mongodb.net'};
    expect(validateEditorialBackfillEnvironment(prod, ['--target', 'production']).apply).toBe(false);
    expect(validateEditorialBackfillEnvironment(test, ['--target', 'test', '--apply', '--confirm', 'signvoice_test']).apply).toBe(true);
    for (const args of [['--apply'], ['--target', 'production', '--apply'], ['--target', 'test', '--apply', '--confirm', 'signvoice'],
      ['--target', 'production', '--apply', '--dry-run', '--confirm', 'signvoice']]) {
      expect(() => validateEditorialBackfillEnvironment(prod, args)).toThrow();
    }
    expect(() => validateEditorialBackfillEnvironment(prod, ['--target', 'test'])).toThrow();
    for (const MONGODB_URI of ['mongodb://127.0.0.1/signvoice', `${prod.MONGODB_URI}?tls=false`, `${prod.MONGODB_URI}?authSource=other`]) {
      expect(() => validateEditorialBackfillEnvironment({MONGODB_URI}, ['--target', 'production'])).toThrow();
    }
  });
});
