import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {importVsl400Words, parseImportArguments, readVslManifest, runVslImport, runVslImportCli, validateImportEnvironment} from '../scripts/import-vsl400-words';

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

it('resolves test anchors with target ids, adds a fallback, and preserves all existing categories on rerun', async () => {
  const db=connection.db!, targetId=new mongoose.Types.ObjectId();
  await db.collection('categories').insertOne({_id:targetId,name:'Target family',slug:'target-family',status:'ACTIVE',wordCount:1,mutationVersion:7});
  await db.collection('dictionary_entries').updateOne({word:'bà ngoại'},{$set:{word:'  BÀ_NGOẠI ',categoryId:targetId}});
  const before=await db.collection('categories').find().toArray();
  const input=[row,{...row,word:'ông nội',categoryAnchor:'ông ngoại'},{...row,word:'cha',categoryAnchor:'mẹ'}];
  const result=await importVsl400Words(db,input,owner,true,'test');
  expect(result).toMatchObject({created:3,resolvedByAnchor:1,fallbackCategory:2,existing:0});
  const fallback=await db.collection('categories').findOne({slug:'vsl400-test'});
  expect(fallback).toMatchObject({name:'VSL400 (test)',status:'ACTIVE',sortOrder:0,wordCount:0,mutationVersion:0});
  expect(fallback!.createdAt).toBeInstanceOf(Date);
  expect(await db.collection('dictionary_entries').findOne({word:'bà nội'})).toMatchObject({categoryId:targetId});
  for (const word of ['ông nội','cha']) expect(await db.collection('dictionary_entries').findOne({word})).toMatchObject({categoryId:fallback!._id});
  expect(await db.collection('categories').find({_id:{$in:before.map(c=>c._id)}}).toArray()).toEqual(before);
  const categoriesAfter=await db.collection('categories').find().toArray();
  expect(await importVsl400Words(db,input,owner,true,'test')).toMatchObject({created:0,existing:3,resolvedByAnchor:0,fallbackCategory:0});
  expect(await db.collection('categories').find().toArray()).toEqual(categoriesAfter);
});

it('uses an existing active fallback without changing it and never creates fallback during planning', async () => {
  const db=connection.db!, input=[{...row,categoryAnchor:'missing'}];
  const before=await db.collection('categories').find().toArray();
  expect(await importVsl400Words(db,input,owner,false,'test')).toMatchObject({planned:1,fallbackCategory:1});
  expect(await db.collection('categories').find().toArray()).toEqual(before);
  const fallback={_id:new mongoose.Types.ObjectId(),slug:'vsl400-test',name:'VSL400 (test)',status:'ACTIVE',wordCount:8,mutationVersion:9,sortOrder:4};
  await db.collection('categories').insertOne(fallback);
  await importVsl400Words(db,input,owner,true,'test');
  expect(await db.collection('categories').findOne({_id:fallback._id})).toEqual(fallback);
});

it.each([
  [{role:'USER'},'role'],[{status:'SUSPENDED'},'status'],[{isGuest:true},'isGuest'],[{accountType:'GUEST'},'accountType'],
])('reports the failed test administrator field for %j before writes', async (fields,field) => {
  await connection.db!.collection('users').updateOne({_id:owner},{$set:fields});
  await expect(importVsl400Words(connection.db!,[row],owner,true,'test')).rejects.toThrow(`ADMIN_NOT_ACTIVE_ADMIN fields=${field}`);
  expect(await connection.db!.collection('dictionary_entries').countDocuments()).toBe(1);
});

it('reports a missing test administrator and unresolved inactive or ambiguous anchor without fallback writes', async () => {
  const db=connection.db!;
  await expect(importVsl400Words(db,[row],new mongoose.Types.ObjectId(),true,'test')).rejects.toThrow('ADMIN_NOT_ACTIVE_ADMIN fields=createdBy');
  await db.collection('categories').updateOne({_id:categoryId},{$set:{status:'ARCHIVED'}});
  await expect(importVsl400Words(db,[{...row,word:'cha',categoryAnchor:'missing'},row],owner,true,'test')).rejects.toThrow('CATEGORY_UNRESOLVED');
  expect(await db.collection('categories').countDocuments()).toBe(1);
  await db.collection('categories').updateOne({_id:categoryId},{$set:{status:'ACTIVE'}});
  await db.collection('dictionary_entries').insertOne({word:' BÀ NGOẠI ',categoryId:new mongoose.Types.ObjectId()});
  await expect(importVsl400Words(db,[row],owner,true,'test')).rejects.toThrow('CATEGORY_UNRESOLVED');
});

it('refuses an archived fallback and folded test word collisions without writes', async () => {
  const db=connection.db!;
  await db.collection('categories').insertOne({slug:'vsl400-test',name:'VSL400 (test)',status:'ARCHIVED'});
  await expect(importVsl400Words(db,[{...row,categoryAnchor:'missing'}],owner,true,'test')).rejects.toThrow('CATEGORY_UNRESOLVED');
  await db.collection('dictionary_entries').insertOne({word:'bo',categoryId});
  await expect(importVsl400Words(db,[row,{...row,word:'bò'}],owner,true,'test')).rejects.toThrow('WORD_COLLISION');
  expect(await db.collection('dictionary_entries').countDocuments()).toBe(2);
});

it('gives safe test target, media and database diagnostics without disclosing driver messages', async () => {
  const source={MONGODB_URI:'mongodb+srv://fixture:private@cluster0.nxr34vk.mongodb.net/signvoice_test',TEST_ATLAS_CLUSTER_HOST:'cluster0.nxr34vk.mongodb.net'};
  await expect(runVslImport({MONGODB_URI:uri},args,()=>{},'test')).rejects.toThrow('TARGET_REFUSED');
  await expect(runVslImport(source,[...args,'--media-dir',path.join(directory,'absent')],()=>{},'test')).rejects.toThrow('MEDIA_MISSING');
  const connect=vi.spyOn(mongoose.mongo.MongoClient.prototype,'connect').mockRejectedValue(Object.assign(new Error('mongodb+srv://secret:password@private'),{name:'MongoServerError',code:18}));
  try {
    await expect(runVslImport(source,[...args,'--media-dir',directory,'--apply','--confirm','signvoice_test'],()=>{},'test')).rejects.toThrow(/^DB_ERROR name=MongoServerError code=18$/);
  } finally {connect.mockRestore();}
});

it('wires test apply to category resolution and prints the anchor, fallback and skip summary', async () => {
  const db=connection.db!, targetId=new mongoose.Types.ObjectId();
  await db.collection('categories').insertOne({_id:targetId,status:'ACTIVE'});
  await db.collection('dictionary_entries').updateOne({word:'bà ngoại'},{$set:{categoryId:targetId}});
  const connect=vi.spyOn(mongoose.mongo.MongoClient.prototype,'connect').mockImplementation(async function (this:InstanceType<typeof mongoose.mongo.MongoClient>) {return this;});
  const selectDb=vi.spyOn(mongoose.mongo.MongoClient.prototype,'db').mockReturnValue(db);
  const lines:string[]=[];
  try {
    await runVslImport({MONGODB_URI:'mongodb+srv://fixture:private@cluster0.nxr34vk.mongodb.net/signvoice_test',TEST_ATLAS_CLUSTER_HOST:'cluster0.nxr34vk.mongodb.net'},
      [...args,'--media-dir',directory,'--apply','--confirm','signvoice_test'],line=>lines.push(line),'test');
    expect(await db.collection('dictionary_entries').findOne({word:'bà nội'})).toMatchObject({categoryId:targetId});
    expect(lines.join('\n')).toContain('resolved by anchor 1, fallback category 0, skipped existing 0');
    expect(lines.join('\n')).not.toMatch(/private|fixture|mongodb|:\/\//);
  } finally {connect.mockRestore(); selectDb.mockRestore();}
});

it('prints safe test CLI diagnostics while preserving the production CLI failure message', async () => {
  const argv=process.argv, exitCode=process.exitCode;
  const output=vi.spyOn(console,'error').mockImplementation(()=>{});
  try {
    process.argv=['node','import','--invalid'];
    await runVslImportCli('test');
    expect(output.mock.calls).toEqual([['VSL400 test import refused or failed: TARGET_REFUSED.']]);
    expect(process.exitCode).toBe(1);
    output.mockClear();
    await runVslImportCli();
    expect(output.mock.calls).toEqual([['VSL400 import refused or failed; verify approved target, complete manifest, media, creator and confirmation. Connection details hidden.']]);
  } finally {process.argv=argv; process.exitCode=exitCode; output.mockRestore();}
});
