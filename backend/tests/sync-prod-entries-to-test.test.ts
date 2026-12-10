import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {MongoClient, ObjectId, type Db} from 'mongodb';
import {parseSyncArguments, validateSyncEnvironment, syncProdEntriesToTest, assertReadOnlyPrivileges,
  createReadOnlySource, verifySourcePrivileges} from '../scripts/sync-prod-entries-to-test';

let client: MongoClient, source: Db, target: Db, directory: string;
const bytes = Buffer.from('000000186674797069736f6d0000020069736f6d6d703432', 'hex');
const hash = createHash('sha256').update(bytes).digest('hex');
const categoryId = new ObjectId();
const category = {_id: categoryId, name: 'Gia đình', slug: 'gia-dinh', status: 'ACTIVE', sortOrder: 1};
const entry = {word: 'Bố', categoryId, definition: 'Người cha trong gia đình', usageExample: 'Bố về nhà.',
  videoUrl: `/sign-media/${hash}.mp4`, status: 'PUBLISHED', meaningEn: 'father',
  contentSource: 'HUMAN', provenance: {originalSource: 'HUMAN'},
  editorialReview: {status: 'CHANGES_REQUESTED', version: 3}, createdBy: new ObjectId()};

beforeAll(async () => {
  client = await new MongoClient(process.env.MONGODB_URI!).connect();
  target = client.db(); source = client.db(`${target.databaseName}_source`);
  directory = await mkdtemp(path.join(os.tmpdir(), 'sync397-'));
  await writeFile(path.join(directory, `${hash}.mp4`), bytes);
});
beforeEach(async () => {
  await source.dropDatabase(); await target.dropDatabase();
  await source.collection('categories').insertOne({...category});
  await source.collection('dictionary_entries').insertOne({...entry});
});
afterAll(async () => {
  await source?.dropDatabase(); await target?.dropDatabase(); await client?.close();
  if (directory) await rm(directory, {recursive: true, force: true});
});
const run = (apply = false) => syncProdEntriesToTest(source, target, {apply, targetMediaDir: directory});

describe('production dictionary to test sync', () => {
  it('blocks source writes, raw driver access and write-capable aggregation at runtime', async () => {
    const guarded = createReadOnlySource(source);
    const unsafe = guarded as unknown as Db;
    const collection = unsafe.collection('dictionary_entries');
    expect(() => collection.insertOne({word: 'Forbidden'})).toThrow(/read-only/i);
    expect(() => unsafe.dropDatabase()).toThrow(/read-only/i);
    expect(() => unsafe.client).toThrow(/read-only/i);
    expect(() => Reflect.get(collection.find(), 'client')).toThrow(/read-only/i);
    expect(() => unsafe.command({drop: 'dictionary_entries'})).toThrow(/read-only/i);
    expect(() => unsafe.command({connectionStatus: 1, drop: 'dictionary_entries'})).toThrow(/read-only/i);
    for (const pipeline of [[{$out: 'forbidden'}], [{$merge: 'forbidden'}],
      [{$facet: {nested: [{$out: 'forbidden'}]}}]]) {
      expect(() => collection.aggregate(pipeline)).toThrow(/read-only/i);
    }
    expect(await guarded.collection('dictionary_entries').find().toArray()).toHaveLength(1);
    expect(await guarded.collection('dictionary_entries').aggregate([{$match: {word: 'Bố'}}]).toArray()).toHaveLength(1);
    expect(await guarded.collection('dictionary_entries').countDocuments()).toBe(1);
    expect(await guarded.listCollections().toArray()).toHaveLength(2);
    expect(await guarded.command({connectionStatus: 1, showPrivileges: true})).toHaveProperty('authInfo');
    expect(await source.collection('dictionary_entries').countDocuments()).toBe(1);
  });

  it('snapshots aggregation pipelines so callers cannot add writes after validation', async () => {
    const guarded = createReadOnlySource(source);
    const pipeline = [{$match: {word: 'Bố'}}] as import('mongodb').Document[];
    const cursor = guarded.collection('dictionary_entries').aggregate(pipeline);
    pipeline.push({$out: 'forbidden'});
    expect(await cursor.toArray()).toHaveLength(1);
    expect(await source.listCollections({name: 'forbidden'}).toArray()).toEqual([]);
  });

  it('refuses read-write credentials by default and allows an explicitly acknowledged dry-run', async () => {
    const guarded = createReadOnlySource(source);
    const command = vi.fn().mockResolvedValue({authInfo: {authenticatedUserPrivileges: [{actions: ['find', 'insert']}]}});
    const credentials = {...guarded, command};
    await expect(verifySourcePrivileges(credentials)).rejects.toThrow(/read-only/i);
    const args = ['--source-env-file', 'prod.env', '--target-env-file', 'test.env', '--target-media-dir', directory];
    expect(parseSyncArguments(args).sourceReadwriteAcknowledged).not.toBe(true);
    const options = parseSyncArguments([...args, '--source-readwrite-acknowledged']);
    expect(options.targetTemplateDir).toBeUndefined();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await verifySourcePrivileges(credentials, options.sourceReadwriteAcknowledged);
      expect(warning).toHaveBeenCalledWith(expect.stringMatching(/WARNING.*write.*acknowledged/i));
      expect(await syncProdEntriesToTest(guarded, target, options)).toMatchObject({eligible: 1, inserted: 0});
      expect(await target.listCollections().toArray()).toEqual([]);
      command.mockRejectedValueOnce(new Error('privilege command failed'));
      await expect(verifySourcePrivileges(credentials, true)).rejects.toThrow('privilege command failed');
    } finally {warning.mockRestore();}
  });

  it('dry-run plans missing categories and media without any writes to either database', async () => {
    const before = await source.collection('dictionary_entries').find().toArray();
    expect(await run()).toMatchObject({scanned: 1, missing: 1, eligible: 1, inserted: 0,
      categoriesToCreate: ['Gia đình'], media: expect.arrayContaining([
        expect.objectContaining({reference: `/sign-media/${hash}.mp4`, available: true}),
        expect.objectContaining({field: 'derivedTemplate', required: false, available: false}),
      ])});
    expect(await target.listCollections().toArray()).toEqual([]);
    expect(await source.collection('dictionary_entries').find().toArray()).toEqual(before);
    expect(await source.collection('audit_logs').countDocuments()).toBe(0);
  });

  it('accepts a legacy recipe ID with a valid MP4 header and preserves its URL', async () => {
    const filename = `${'a'.repeat(64)}.mp4`;
    await writeFile(path.join(directory, filename), bytes);
    await source.collection('dictionary_entries').updateOne({}, {$set: {videoUrl: `/sign-media/${filename}`}});
    expect(await run(true)).toMatchObject({inserted: 1, mediaSkipped: 0, media: expect.arrayContaining([
      expect.objectContaining({field: 'videoUrl', available: true, reason: 'available:legacy-recipe-id'}),
    ])});
    expect((await target.collection('dictionary_entries').findOne())?.videoUrl).toBe(`/sign-media/${filename}`);
  });

  it.each(['missing', 'empty', 'directory', 'non-video', 'truncated-ftyp', 'invalid-ftyp-size', 'digest-matching-non-video'])(
    'rejects %s MP4 artifacts without inserting entries', async kind => {
      let filename = `${'c'.repeat(64)}.mp4`;
      const invalid = Buffer.from('not a video');
      if (kind === 'digest-matching-non-video') filename = `${createHash('sha256').update(invalid).digest('hex')}.mp4`;
      const file = path.join(directory, filename);
      await rm(file, {recursive: true, force: true});
      if (kind === 'directory') await mkdir(file);
      else if (kind !== 'missing') await writeFile(file, kind === 'empty' ? Buffer.alloc(0)
        : kind === 'truncated-ftyp' ? bytes.subarray(0, 12)
        : kind === 'invalid-ftyp-size' ? Buffer.from('000000096674797069736f6d0000020069736f6d6d703432', 'hex') : invalid);
      await source.collection('dictionary_entries').updateOne({}, {$set: {videoUrl: `/sign-media/${filename}`}});
      expect(await run(true)).toMatchObject({inserted: 0, mediaSkipped: 1, media: expect.arrayContaining([
        expect.objectContaining({field: 'videoUrl', available: false}),
      ])});
      expect(await target.collection('dictionary_entries').countDocuments()).toBe(0);
    });

  it('copies all content, maps categories/topics by name and inserts zero on rerun', async () => {
    const targetId = new ObjectId();
    await target.collection('categories').insertOne({_id: targetId, name: ' GIA ĐÌNH ', slug: 'family', status: 'ACTIVE'});
    await source.collection('dictionary_entries').updateOne({}, {$set: {topicId: categoryId}});
    const before = await source.collection('dictionary_entries').findOne();
    expect(await run(true)).toMatchObject({inserted: 1, categoriesCreated: 0});
    const copied = await target.collection('dictionary_entries').findOne();
    expect(copied).toMatchObject({...entry, categoryId: targetId, topicId: targetId, createdBy: null,
      editorialReview: {status: 'CHANGES_REQUESTED', version: 3}});
    expect(copied?._id).not.toEqual(before?._id);
    expect(await run(true)).toMatchObject({missing: 0, inserted: 0});
    expect(await target.collection('dictionary_entries').findOne()).toEqual(copied);
    expect(await source.collection('dictionary_entries').findOne()).toEqual(before);
    const audits = await target.collection('audit_logs').find().toArray();
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({action: 'ENTRY_CREATE', success: true,
      details: {operation: 'SYNC_PROD_ENTRIES_TO_TEST', inserted: 1}});
    expect((await target.collection('categories').findOne())?.wordCount).toBe(1);
  });

  it('creates a missing category and its parent in the target namespace', async () => {
    const parentId = new ObjectId();
    await source.collection('categories').insertOne({_id: parentId, name: 'Cuộc sống', slug: 'cuoc-song', status: 'ACTIVE'});
    await source.collection('categories').updateOne({_id: categoryId}, {$set: {parentId}});
    expect(await run(true)).toMatchObject({inserted: 1, categoriesCreated: 2});
    const child = await target.collection('categories').findOne({name: 'Gia đình'});
    const parent = await target.collection('categories').findOne({name: 'Cuộc sống'});
    expect(child?.parentId).toEqual(parent?._id);
    expect(child?.parentId).not.toEqual(parentId);
    expect(await run(true)).toMatchObject({inserted: 0, categoriesCreated: 0});
  });

  it('normalizes Vietnamese NFC, whitespace and underscores without folding accents', async () => {
    const targetId = new ObjectId();
    await target.collection('categories').insertOne({_id: targetId, name: 'Gia đình', status: 'ACTIVE'});
    await source.collection('dictionary_entries').updateOne({}, {$set: {word: 'Bố_mẹ'}});
    await target.collection('dictionary_entries').insertOne({word: ' BỐ   MẸ ', categoryId: targetId});
    expect(await run(true)).toMatchObject({existing: 1, inserted: 0});
  });

  it('skips duplicate source keys and ambiguous target category names', async () => {
    await source.collection('dictionary_entries').insertOne({...entry, word: ' BỐ '});
    expect(await run(true)).toMatchObject({inserted: 0, ambiguous: expect.arrayContaining([expect.objectContaining({reason: 'duplicate source word/category'})])});
    await source.collection('dictionary_entries').deleteOne({word: ' BỐ '});
    await target.collection('categories').insertMany([{name: 'Gia đình'}, {name: ' GIA ĐÌNH '}]);
    expect(await run(true)).toMatchObject({inserted: 0, ambiguous: expect.arrayContaining([expect.objectContaining({reason: 'ambiguous category name'})])});
    expect(await target.collection('dictionary_entries').countDocuments()).toBe(0);
  });

  it('skips missing, unsafe or unverified external media; reports optional derived template', async () => {
    await source.collection('dictionary_entries').updateOne({}, {$set: {thumbnailUrl: `/sign-media/${'b'.repeat(64)}-1.jpg`}});
    expect(await run(true)).toMatchObject({inserted: 0, mediaSkipped: 1, media: expect.arrayContaining([
      expect.objectContaining({available: false, required: true})])});
    await source.collection('dictionary_entries').updateOne({}, {$set: {videoUrl: 'https://external.example/video.mp4'}, $unset: {thumbnailUrl: ''}});
    expect(await run(true)).toMatchObject({inserted: 0, mediaSkipped: 1});
    await source.collection('dictionary_entries').updateOne({}, {$set: {videoUrl: `/sign-media/../${hash}.mp4`}});
    expect(await run(true)).toMatchObject({inserted: 0});
  });

  it('rolls back entries and categories if the single summary audit fails', async () => {
    await target.createCollection('audit_logs', {validator: {action: 'FORBIDDEN'}});
    await expect(run(true)).rejects.toThrow();
    expect(await target.collection('dictionary_entries').countDocuments()).toBe(0);
    expect(await target.collection('categories').countDocuments()).toBe(0);
  });

  it('keeps archived status and rewrites absolute bundled URLs to test-relative URLs', async () => {
    await source.collection('dictionary_entries').updateOne({}, {$set: {status: 'ARCHIVED',
      videoUrl: `https://production.example/sign-media/${hash}.mp4`}});
    expect(await run(true)).toMatchObject({inserted: 1});
    expect(await target.collection('dictionary_entries').findOne()).toMatchObject({status: 'ARCHIVED', videoUrl: `/sign-media/${hash}.mp4`});
    expect((await target.collection('categories').findOne())?.wordCount).toBe(0);
  });

  it('remaps related entry IDs and skips unresolved cross-database relations', async () => {
    const other = new ObjectId();
    await source.collection('dictionary_entries').insertOne({...entry, _id: other, word: 'Mẹ'});
    await source.collection('dictionary_entries').updateOne({word: 'Bố'}, {$set: {relatedWords: [{entryId: other, relationshipType: 'RELATED'}]}});
    expect(await run(true)).toMatchObject({inserted: 2});
    const mother = await target.collection('dictionary_entries').findOne({word: 'Mẹ'});
    expect((await target.collection('dictionary_entries').findOne({word: 'Bố'}))?.relatedWords).toEqual([{entryId: mother?._id, relationshipType: 'RELATED'}]);
    await target.dropDatabase();
    await source.collection('dictionary_entries').updateOne({word: 'Mẹ'}, {$set: {relatedWords: [{entryId: new ObjectId()}]}});
    expect(await run(true)).toMatchObject({inserted: 0, ambiguous: expect.arrayContaining([expect.objectContaining({reason: 'unresolved related entry'})])});
  });

  it('refuses a production target even when called directly', async () => {
    await expect(syncProdEntriesToTest(source, client.db('signvoice'), {apply: true, targetMediaDir: directory})).rejects.toThrow(/target/i);
  });

  it('validates both pinned targets and confirmation offline before connection', () => {
    const args = ['--source-env-file', 'prod.env', '--target-env-file', 'test.env', '--target-media-dir', directory];
    const prod = {MONGODB_URI: 'mongodb+srv://fixture:fixture@cluster0.mkxvifd.mongodb.net/signvoice'};
    const test = {MONGODB_URI: 'mongodb+srv://fixture:fixture@test-fixture.mongodb.net/signvoice_test', TEST_ATLAS_CLUSTER_HOST: 'test-fixture.mongodb.net'};
    expect(validateSyncEnvironment(prod, test, args).apply).toBe(false);
    expect(validateSyncEnvironment(prod, test, [...args, '--apply', '--confirm', 'signvoice_test']).apply).toBe(true);
    for (const bad of [{...test, MONGODB_URI: prod.MONGODB_URI}, {...test, TEST_ATLAS_CLUSTER_HOST: 'other.mongodb.net'},
      {...test, MONGODB_URI: test.MONGODB_URI + '?tls=false'}]) expect(() => validateSyncEnvironment(prod, bad, args)).toThrow();
    expect(() => validateSyncEnvironment(test, test, args)).toThrow();
    for (const extra of [['--apply'], ['--apply', '--dry-run', '--confirm', 'signvoice_test'], ['--confirm', 'signvoice'], ['--unknown']]) {
      expect(() => parseSyncArguments([...args, ...extra])).toThrow();
    }
  });

  it('requires source credentials whose effective privileges are read-only', () => {
    expect(() => assertReadOnlyPrivileges({authInfo: {authenticatedUserPrivileges: [{resource: {db: 'signvoice'}, actions: ['find', 'listCollections']}]}})).not.toThrow();
    for (const result of [{}, {authInfo: {authenticatedUserPrivileges: []}},
      {authInfo: {authenticatedUserPrivileges: [{actions: ['find', 'insert']}]}}]) {
      expect(() => assertReadOnlyPrivileges(result)).toThrow(/read-only/i);
    }
  });
});
