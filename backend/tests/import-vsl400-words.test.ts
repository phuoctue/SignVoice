import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {importVsl400Words, parseImportArguments, readVslManifest, runVslImport, validateImportEnvironment} from '../scripts/import-vsl400-words';

const uri = 'mongodb+srv://fixture:private@cluster0.mkxvifd.mongodb.net/signvoice';
const owner = new mongoose.Types.ObjectId();
const categoryId = new mongoose.Types.ObjectId();
const directory = mkdtempSync(path.join(tmpdir(), 'vsl1-test-'));
const media = Buffer.from('local-test-video');
const hash = createHash('sha256').update(media).digest('hex');
const row = {word: 'bà nội', sourceClip: 'P4_013238', mediaId: hash,definition:'Mẹ của bố, xét trong quan hệ với người con.',
  usageExample:'Bà nội kể chuyện cho cháu nghe.',tags:['vsl400','gia đình'],aliases:[],difficulty:'BEGINNER',categoryId:categoryId.toHexString(),categoryAnchor:'bà ngoại'};
const manifest = {version: 2, complete:true, publication:'PUBLISHED', comparison: 'PRODUCTION_EXPORT', exportSha256: 'a'.repeat(64), entries: [row]};
const manifestFile = path.join(directory, 'manifest.json');
const args = ['--manifest', manifestFile, '--created-by', owner.toHexString()];
let connection: mongoose.Connection;
beforeAll(async () => {
  connection = await mongoose.createConnection(process.env.MONGODB_URI!, {autoCreate:false, autoIndex:false}).asPromise();
  writeFileSync(path.join(directory, `${hash}.mp4`), media);
  for (let i=1;i<=5;i++) writeFileSync(path.join(directory, `${hash}-${i}.jpg`), 'fixture-frame');
  writeFileSync(manifestFile, JSON.stringify(manifest));
});
beforeEach(async () => {
  await connection.db!.dropDatabase();
  await connection.db!.collection('users').insertOne({_id:owner, role:'ADMIN', status:'ACTIVE'});
  await connection.db!.collection('categories').insertOne({_id:categoryId,name:'Gia đình',slug:'gia-dinh',status:'ACTIVE',wordCount:1,mutationVersion:0});
  await connection.db!.collection('dictionary_entries').insertOne({word:'bà ngoại',categoryId,status:'PUBLISHED'});
});
afterAll(async () => { await connection.close(); rmSync(directory, {recursive:true, force:true}); });

it('refuses wrong targets and requires exact confirmation before any connection', () => {
  expect(validateImportEnvironment({MONGODB_URI:uri}, args).apply).toBe(false);
  expect(() => validateImportEnvironment({MONGODB_URI:uri}, [...args,'--apply'])).toThrow();
  for (const target of [uri.replace('signvoice','other'), uri.replace('cluster0.mkxvifd','cluster0.other'),
    'mongodb://127.0.0.1/signvoice', uri+'?tls=false', uri+'?proxyHost=evil']) {
    expect(() => validateImportEnvironment({MONGODB_URI:target}, args)).toThrow();
  }
  expect(() => parseImportArguments([...args,'--apply','--confirm','signvoice','--dry-run'])).toThrow();
  expect(() => parseImportArguments([...args,'--mystery'])).toThrow();
});

it('isolates test and production targets and confirmations before any connection', async () => {
  const testUri = 'mongodb+srv://fixture:private@cluster0.nxr34vk.mongodb.net/signvoice_test';
  const source = {MONGODB_URI:testUri, TEST_ATLAS_CLUSTER_HOST:'cluster0.nxr34vk.mongodb.net', DEPLOY_TARGET:'render-test'};
  expect(validateImportEnvironment(source,args,'test').apply).toBe(false);
  expect(validateImportEnvironment(source,[...args,'--apply','--confirm','signvoice_test'],'test').apply).toBe(true);
  expect(() => validateImportEnvironment(source,args)).toThrow();
  for (const invalid of [uri, testUri.replace('/signvoice_test','/signvoice'), testUri.replace('nxr34vk','other'),
    testUri+'?tls=false', testUri+'?proxyHost=evil', testUri+'#fragment']) {
    await expect(runVslImport({...source,MONGODB_URI:invalid},args,()=>{},'test')).rejects.toThrow();
  }
  expect(() => validateImportEnvironment({...source,TEST_ATLAS_CLUSTER_HOST:undefined},args,'test')).toThrow();
  expect(() => validateImportEnvironment({MONGODB_URI:uri.replace('/signvoice','/signvoice_test'),
    TEST_ATLAS_CLUSTER_HOST:'cluster0.mkxvifd.mongodb.net'},args,'test')).toThrow();
  expect(() => validateImportEnvironment(source,[...args,'--apply','--confirm','signvoice'],'test')).toThrow();
  expect(() => validateImportEnvironment({MONGODB_URI:uri},[...args,'--apply','--confirm','signvoice_test'])).toThrow();
});

it('keeps the test CLI default offline and redacts credentials', async () => {
  const lines:string[]=[];
  await runVslImport({MONGODB_URI:'mongodb+srv://fixture:private@cluster0.nxr34vk.mongodb.net/signvoice_test',
    TEST_ATLAS_CLUSTER_HOST:'cluster0.nxr34vk.mongodb.net'},[...args,'--media-dir',directory],line=>lines.push(line),'test');
  expect(lines.join('\n')).toContain('dry-run');
  expect(lines.join('\n')).toContain('--confirm signvoice_test');
  expect(lines.join('\n')).not.toMatch(/private|fixture|mongodb|:\/\//);
});

it('validates the entire manifest and packaged files before writes', async () => {
  expect(await readVslManifest(manifestFile, directory)).toEqual(manifest);
  writeFileSync(manifestFile, JSON.stringify({...manifest, comparison:'PROVISIONAL_PARTIAL_REFERENCE'}));
  await expect(readVslManifest(manifestFile,directory)).rejects.toThrow();
  writeFileSync(manifestFile, JSON.stringify({...manifest,complete:false}));
  await expect(readVslManifest(manifestFile,directory)).rejects.toThrow();
  writeFileSync(manifestFile, JSON.stringify({...manifest,entries:[row,{...row,word:' BÀ_NỘI '}]}));
  await expect(readVslManifest(manifestFile,directory)).rejects.toThrow();
  writeFileSync(manifestFile, JSON.stringify(manifest));
  writeFileSync(path.join(directory,`${hash}.mp4`),'altered');
  await expect(readVslManifest(manifestFile,directory)).rejects.toThrow();
  writeFileSync(path.join(directory,`${hash}.mp4`),media);
});

it('dry-run changes neither categories nor dictionary documents', async () => {
  const before=await connection.db!.collection('categories').find().toArray();
  const report = await importVsl400Words(connection.db!, manifest.entries, owner, false);
  expect(report.planned).toBe(1);
  expect(await connection.db!.collection('dictionary_entries').countDocuments()).toBe(1);
  expect(await connection.db!.collection('categories').find().toArray()).toEqual(before);
});

it('CLI default plan stays offline and does not expose target credentials', async () => {
  const connect = vi.spyOn(mongoose.mongo.MongoClient.prototype,'connect').mockImplementation(() => {throw new Error('network forbidden');});
  const lines:string[]=[];
  try {
    await runVslImport({MONGODB_URI:uri}, [...args,'--media-dir',directory], line=>lines.push(line));
    expect(connect).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('dry-run');
    expect(lines.join('\n')).not.toMatch(/private|fixture|mongodb|:\/\//);
  } finally {connect.mockRestore();}
});

it('publishes complete entries in existing categories atomically, is idempotent and preserves existing words', async () => {
  const entries=connection.db!.collection('dictionary_entries');
  await entries.insertMany([{word:'  SÁCH ',categoryId,status:'PUBLISHED',definition:'giữ nguyên'}, {word:'bo',categoryId,status:'ARCHIVED',notes:'giữ nguyên'}]);
  const before=await entries.find().toArray();
  const input=[row,{...row,word:'sách'},{...row,word:'bò'}];
  const result=await importVsl400Words(connection.db!,input,owner,true);
  expect(result).toMatchObject({created:1,existing:1,manualReview:1});
  expect(await entries.find({_id:{$in:before.map(r=>r._id)}}).toArray()).toEqual(before);
  const created=await entries.findOne({word:'bà nội'});
  expect(created).toMatchObject({status:'PUBLISHED',contentSource:'AI_DRAFT',contentReview:{needsReview:false},tags:['vsl400','gia đình'],
    definition:row.definition,usageExample:row.usageExample,difficulty:'BEGINNER',aliases:[],videoUrl:`/sign-media/${hash}.mp4`,thumbnailUrl:`/sign-media/${hash}-1.jpg`,createdBy:owner,categoryId});
  expect(created!.imageUrls).toEqual([1,2,3,4,5].map(i=>`/sign-media/${hash}-${i}.jpg`));
  expect(created!.publishedAt).toBeInstanceOf(Date);
  expect(created!.notes).toContain('CC BY 4.0 as declared by the Kaggle mirror');
  expect(created!.notes).toContain('https://zenodo.org/records/17943574');
  const categoryAfter=await connection.db!.collection('categories').findOne({_id:categoryId});
  expect(categoryAfter).toMatchObject({name:'Gia đình',wordCount:3,mutationVersion:1});
  expect((await importVsl400Words(connection.db!,input,owner,true)).created).toBe(0);
  expect(await entries.countDocuments()).toBe(4);
  expect(await connection.db!.collection('categories').find().toArray()).toEqual([categoryAfter]);
});

it('refuses nonexistent creators, unverified meanings and inactive categories without writes', async () => {
  await expect(importVsl400Words(connection.db!,[row],new mongoose.Types.ObjectId(),true)).rejects.toThrow();
  await expect(importVsl400Words(connection.db!,[{...row,definition:''}],owner,true)).rejects.toThrow();
  await connection.db!.collection('categories').updateOne({_id:categoryId},{$set:{status:'ARCHIVED'}});
  await expect(importVsl400Words(connection.db!,[row],owner,true)).rejects.toThrow();
  expect(await connection.db!.collection('dictionary_entries').countDocuments()).toBe(1);
});

it('rolls back publication if the category mutation fails inside the transaction', async () => {
  await connection.db!.command({collMod:'categories',validator:{mutationVersion:0},validationLevel:'strict'});
  await expect(importVsl400Words(connection.db!,[row],owner,true)).rejects.toThrow();
  expect(await connection.db!.collection('dictionary_entries').countDocuments()).toBe(1);
  expect(await connection.db!.collection('categories').findOne({_id:categoryId})).toMatchObject({wordCount:1,mutationVersion:0});
});
