#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import {readFile, stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db, ObjectId} from 'mongodb';
import {validateProdMediaEnvironment} from './check-prod-dictionary-media';
const {assertTestAtlasUri} = require('./test-atlas-target.cjs') as {assertTestAtlasUri(uri:string):string};
type ImportTarget = 'production' | 'test';

type Clip = {word:string; sourceClip:string; mediaId:string; definition:string; usageExample:string;
  tags:string[]; aliases:string[]; difficulty:string; categoryId:string; categoryAnchor:string};
type Manifest = {version:2; complete:true; publication:'PUBLISHED'; comparison:'PRODUCTION_EXPORT'; exportSha256:string; entries:Clip[]};
const normalize = (word:string) => word.normalize('NFC').toLowerCase().replace(/_/g,' ').trim().replace(/\s+/g,' ');
const folded = (word:string) => normalize(word).normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
const attribution = 'VSL400; CC BY 4.0 as declared by the Kaggle mirror (An Nguyễn / nguyenanfms; creator Bowboochua9), '+
  'https://www.kaggle.com/datasets/nguyenanfms/vsl-vietnamese-sign-language-v2; '+
  'original record https://zenodo.org/records/17943574; license https://creativecommons.org/licenses/by/4.0/; '+
  'changes: crop/trim/re-encode/audio removed. Nội dung tiếng Việt do AI biên soạn; xuất bản tự động theo chỉ định của chủ dự án.';

export function parseImportArguments(args:string[],target:ImportTarget='production') {
  const database=target==='test' ? 'signvoice_test' : 'signvoice';
  const options:{apply:boolean; dryRun?:boolean; confirm?:string; envFile?:string; manifest?:string; mediaDir?:string; createdBy?:string}={apply:false};
  const names={'--env-file':'envFile','--manifest':'manifest','--media-dir':'mediaDir','--created-by':'createdBy','--confirm':'confirm'} as const;
  for (let i=0;i<args.length;i++) {
    if (args[i]==='--apply' && !options.apply) options.apply=true;
    else if (args[i]==='--dry-run' && !options.dryRun) options.dryRun=true;
    else {
      const key=Object.hasOwn(names,args[i]) ? names[args[i] as keyof typeof names] : undefined;
      const value=args[++i];
      if (!key || options[key]!==undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid import arguments.');
      options[key]=value;
    }
  }
  if (!options.manifest || !/^[a-f0-9]{24}$/i.test(options.createdBy??'') || options.apply && options.dryRun ||
    options.confirm!==undefined && options.confirm!==database || options.apply && options.confirm!==database) {
    throw new Error(`Import requires --manifest, --created-by and writes require --apply --confirm ${database}.`);
  }
  return {...options,manifest:options.manifest,createdBy:options.createdBy!};
}

export function validateImportEnvironment(source:NodeJS.ProcessEnv,args:string[],target:ImportTarget='production') {
  const options=parseImportArguments(args,target);
  if (target==='production') validateProdMediaEnvironment(source);
  else {
    try {
      const uri=source.MONGODB_URI!, url=new URL(uri);
      const host=assertTestAtlasUri(uri);
      if (!source.TEST_ATLAS_CLUSTER_HOST || host!==source.TEST_ATLAS_CLUSTER_HOST ||
          host==='cluster0.mkxvifd.mongodb.net' || host===source.PROD_ATLAS_CLUSTER_HOST ||
          url.hash || url.pathname!=='/signvoice_test' || source.DEPLOY_TARGET && source.DEPLOY_TARGET!=='render-test') throw new Error();
    } catch {throw new Error('Test import target refused; verify TEST_ATLAS_CLUSTER_HOST, signvoice_test and options.');}
  }
  return options;
}

function validateClips(entries:Clip[]) {
  if (!Array.isArray(entries) || entries.length>400) throw new Error('Invalid VSL400 entries.');
  const words=new Set<string>(), folds=new Set<string>();
  for (const row of entries) {
    if (!row || typeof row.word!=='string' || row.word!==normalize(row.word) || row.word.length<2 || row.word.length>200 ||
      !/^[\p{L}]+(?:[ -][\p{L}]+)*(?: \([\p{L}]+(?: [\p{L}]+)*\))?$/u.test(row.word) ||
      !/^P[1-7]_\d{6}$/.test(row.sourceClip) || !/^[a-f0-9]{64}$/.test(row.mediaId) ||
      words.has(row.word) || folds.has(folded(row.word))) throw new Error('Invalid or ambiguous VSL400 entry.');
    const text=(value:unknown,max:number) => typeof value==='string' && value.trim()===value && value.length>=5 && value.length<=max &&
      !/[\p{Cc}]|:\/\//u.test(value) && !/cần duyệt nghĩa|từ mới từ vsl400/i.test(value);
    if (!text(row.definition,2000) || !text(row.usageExample,1000) || !['BEGINNER','INTERMEDIATE','ADVANCED'].includes(row.difficulty) ||
      !/^[a-f0-9]{24}$/.test(row.categoryId) || typeof row.categoryAnchor!=='string' || row.categoryAnchor!==normalize(row.categoryAnchor) || !row.categoryAnchor ||
      !Array.isArray(row.tags) || row.tags.length>20 || !row.tags.includes('vsl400') || new Set(row.tags).size!==row.tags.length ||
      row.tags.some(tag=>typeof tag!=='string' || !tag || tag.length>100 || tag!==normalize(tag)) ||
      !Array.isArray(row.aliases) || row.aliases.length>20 || row.aliases.some(alias=>typeof alias!=='string' || !alias.trim() || alias.length>200)) {
      throw new Error('Complete confident meaning, example and existing-category evidence are required.');
    }
    words.add(row.word); folds.add(folded(row.word));
  }
}

export async function readVslManifest(file:string,mediaDir:string):Promise<Manifest> {
  const manifest=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,'')) as Manifest;
  if (manifest.version!==2 || manifest.complete!==true || manifest.publication!=='PUBLISHED' || manifest.comparison!=='PRODUCTION_EXPORT' || !/^[a-f0-9]{64}$/.test(manifest.exportSha256)) {
    throw new Error('A complete owner production export comparison is required.');
  }
  validateClips(manifest.entries);
  for (const row of manifest.entries) {
    const video=await readFile(path.join(mediaDir,`${row.mediaId}.mp4`));
    if (createHash('sha256').update(video).digest('hex')!==row.mediaId) throw new Error('Packaged video hash mismatch.');
    for (let i=1;i<=5;i++) {
      const frame=await stat(path.join(mediaDir,`${row.mediaId}-${i}.jpg`));
      if (!frame.isFile() || frame.size===0) throw new Error('Packaged frame missing.');
    }
  }
  return manifest;
}

/** Native collections avoid application startup, hooks and implicit DDL. Existing documents never receive $set. */
export async function importVsl400Words(db:Db,entries:Clip[],createdBy:ObjectId,apply:boolean) {
  validateClips(entries);
  if (!await db.collection('users').findOne({_id:createdBy,role:'ADMIN',status:'ACTIVE',isGuest:{$ne:true}},{projection:{_id:1}})) {
    throw new Error('Publishing creator must be an existing active administrator.');
  }
  const report={planned:0,created:0,existing:0,manualReview:0};
  const words=new Set<string>(), folds=new Set<string>(), anchors=new Map<string,Set<string>>();
  const cursor=db.collection('dictionary_entries').find({},{projection:{word:1,categoryId:1,_id:0},batchSize:100});
  try {
    for await (const row of cursor) {
      if (typeof row.word!=='string') throw new Error('Existing word is invalid; owner review required.');
      words.add(normalize(row.word)); folds.add(folded(row.word));
      const key=normalize(row.word), categories=anchors.get(key)??new Set<string>();
      categories.add(String(row.categoryId)); anchors.set(key,categories);
    }
  } finally {await cursor.close();}
  const pending=entries.filter(row=>{
    if (words.has(row.word)) {report.existing++; return false;}
    if (folds.has(folded(row.word))) {report.manualReview++; return false;}
    return true;
  });
  report.planned=pending.length;
  if (!pending.length) return report;
  const categories=db.collection('categories');
  const categoryIds=[...new Set(pending.map(row=>row.categoryId))];
  const active=await categories.find({_id:{$in:categoryIds.map(id=>new mongoose.Types.ObjectId(id))},status:'ACTIVE'},{projection:{_id:1}}).toArray();
  if (active.length!==categoryIds.length || pending.some(row=>!anchors.get(row.categoryAnchor)?.has(row.categoryId))) {
    throw new Error('Existing category is unavailable or its anchor changed; regenerate the package.');
  }
  if (!apply) return report;
  const now=new Date();
  const session=db.client.startSession();
  try {
    for (const row of pending) {
      const created=await session.withTransaction(async()=>{
        const root=`/sign-media/${row.mediaId}`, categoryId=new mongoose.Types.ObjectId(row.categoryId);
        const result=await db.collection('dictionary_entries').updateOne({word:{$eq:row.word}},{$setOnInsert:{
          word:row.word,definition:row.definition,usageExample:row.usageExample,difficulty:row.difficulty,aliases:row.aliases,
          status:'PUBLISHED',publishedAt:now,contentSource:'AI_DRAFT',contentReview:{needsReview:false},
          categoryId,tags:row.tags,videoUrl:`${root}.mp4`,thumbnailUrl:`${root}-1.jpg`,imageUrls:[1,2,3,4,5].map(i=>`${root}-${i}.jpg`),
          notes:`${attribution} Source clip: ${row.sourceClip}.`,createdBy,lastModifiedBy:createdBy,createdAt:now,updatedAt:now,
          referenceMissing:false,relatedWords:[],viewCount:0,favoriteCount:0,
        }},{upsert:true,session});
        if (!result.upsertedCount) return false;
        // Fence category archival/deletion and keep published counts consistent with the application writer.
        const category=await categories.updateOne({_id:categoryId,status:'ACTIVE'},{$inc:{mutationVersion:1}},{session});
        if (!category.matchedCount) throw new Error('Category changed during import.');
        const wordCount=await db.collection('dictionary_entries').countDocuments({categoryId,status:'PUBLISHED'},{session});
        await categories.updateOne({_id:categoryId},{$set:{wordCount,updatedAt:now}},{session});
        return true;
      });
      if (created) report.created++; else report.existing++;
    }
  } finally {await session.endSession();}
  return report;
}

export async function runVslImport(source:NodeJS.ProcessEnv,args:string[],log=console.log,target:ImportTarget='production') {
  const database=target==='test' ? 'signvoice_test' : 'signvoice';
  const options=validateImportEnvironment(source,args,target);
  const manifest=await readVslManifest(path.resolve(options.manifest),path.resolve(options.mediaDir??path.join(__dirname,'../../deploy/sign-library-media')));
  if (!options.apply) {
    log(`VSL400 dry-run: ${manifest.entries.length} validated media entries; offline plan, no database connection or writes.`);
    log(`Apply rechecks existing words, folded ambiguities, administrator and active categories; use --apply --confirm ${database}.`);
    return;
  }
  const client=new mongoose.mongo.MongoClient(source.MONGODB_URI!,{serverSelectionTimeoutMS:15000});
  try {
    await client.connect();
    const report=await importVsl400Words(client.db(database),manifest.entries,new mongoose.Types.ObjectId(options.createdBy),true);
    log(`VSL400 apply: ${JSON.stringify(report)}; PUBLISHED; database ${database}.`);
  } finally {await client.close();}
}

export function runVslImportCli(target:ImportTarget='production') {
  return Promise.resolve().then(async()=>{
    const args=process.argv.slice(2), options=parseImportArguments(args,target);
    const file=path.resolve(options.envFile??path.join(__dirname,target==='test' ? '../.env.test' : '../.env.production.local'));
    await runVslImport(parse(readFileSync(file)),args,console.log,target);
  }).catch(()=>{
    console.error('VSL400 import refused or failed; verify approved target, complete manifest, media, creator and confirmation. Connection details hidden.');
    process.exitCode=1;
  });
}
if (require.main===module) void runVslImportCli();
