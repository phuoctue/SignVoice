import {createRequire} from 'node:module';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../package.json',import.meta.url));
const {ObjectId,BSON}=require('mongodb');
export const RECIPE='rgb-reference-h264-640-crf20-slow-sourcefps30-5frames-v3';
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const mediaIdentity=sourceHash=>digest(sourceHash+RECIPE);
export async function safePath(root,...parts) {
 const base=path.resolve(root),target=path.resolve(base,...parts);
 assert.ok(target===base||target.startsWith(base+path.sep),'Path outside source root');
 let current=target;
 while(true){try{assert.equal((await lstat(current)).isSymbolicLink(),false,'Symbolic links rejected');}catch(e){if(e.code!=='ENOENT')throw e;}if(current===path.dirname(current))break;current=path.dirname(current);}
 return target;
}
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalize = s => s.normalize('NFC').trim().toLocaleLowerCase('vi');
const stableId = key => new ObjectId(hash(`sentence-v21:${key}`).slice(0,24));
const topicNames = {G:'Giao tiếp: Chào hỏi và phép lịch sự 1', Q1:'Giao tiếp: Câu hỏi thường ngày 1', Q2:'Giao tiếp: Câu hỏi thường ngày 2'};

export async function candidates() {
 const rows=JSON.parse(await readFile(new URL('./candidates.json',import.meta.url),'utf8'));
 assert.equal(rows.length,25);assert.equal(new Set(rows.map(r=>r.id)).size,25);return rows;
}
export async function buildSeed(db) {
  const rows = await candidates();
  const categories = await db.collection('categories').find({status:'ACTIVE', name:{$in:Object.values(topicNames)}}).toArray();
  const words = await db.collection('dictionary_entries').find({status:'PUBLISHED'}).toArray();
  return rows.map((row,index) => {
    const topics = categories.filter(c=>c.name===topicNames[row.topic]);
    assert.equal(topics.length,1,`Chủ đề thiếu/trùng: ${row.topic}`);
    const allowed = categories.filter(c=>Object.keys(topicNames).indexOf(Object.entries(topicNames).find(([,v])=>v===c.name)?.[0]) <= Object.keys(topicNames).indexOf(row.topic));
    const ids = row.labels.map(label => {
      const matches=words.filter(w=>normalize(w.word)===normalize(label) && allowed.some(c=>String(c._id)===String(w.categoryId)));
      assert.equal(matches.length,1,`Mục từ thiếu/trùng: ${row.id}/${label}`);
      return matches[0]._id;
    });
    // No licensed clip covers a whole approved brief; a short question alone must not impersonate greeting + question/dialogue.
    return {_id:stableId(row.id),seedKey:`V21-${row.id}`,topicId:topics[0]._id,order:index+1,title:`Câu mẫu ${row.id}`,
      vietnameseMeaning:row.meaning,signGloss:row.gloss,constituentEntryIds:ids,type:row.gloss.includes('A:')?'DIALOGUE':'SENTENCE',
      reviewStatus:'OWNER_APPROVED',status:'DRAFT_NO_MEDIA',contentVersion:1,videoUrl:'',mediaId:'',
      source:'V21 mục 8; chủ dự án duyệt 25 ý định; vẫn khuyến nghị chuyên gia ngôn ngữ ký hiệu rà soát.',license:'',attribution:'',
      orderable:false,orderReviewStatus:'NEEDS_EXPERT_REVIEW',allowedOrderings:[]};
  });
}

export async function applySeed(db,client,rows,backupDir) {
  assert.ok(backupDir,'An explicit backup directory is required');
  const collection=db.collection('sentence_units');
  const previous=await collection.find({seedKey:{$in:rows.map(r=>r.seedKey)}}).toArray();
  const backup=path.join(backupDir,`sentence-backup-${db.databaseName}-${Date.now()}-${randomUUID()}.ejson`);
  await writeFile(backup,BSON.EJSON.stringify({before:previous,insertedIds:rows.filter(r=>!previous.some(p=>p.seedKey===r.seedKey)).map(r=>r._id)},null,2),{flag:'wx'});
  // Existing content is immutable here: retries never replace a later reviewed/published version.
  const session=client.startSession(); let inserted=0;
  try { await session.withTransaction(async()=>{
    inserted=0;
    for(const row of rows) {
      const existing=await collection.findOne({seedKey:row.seedKey},{session});
      if(existing) { assert.equal(String(existing._id),String(row._id),'ID seed không khớp'); continue; }
      await collection.insertOne({...row,createdAt:new Date(),updatedAt:new Date()},{session}); inserted++;
    }
  }); } finally {await session.endSession();}
  return {inserted,existing:rows.length-inserted,backup};
}

const clipMatches = {
  'D0370.mp4':['H19','H24'], 'D0371.mp4':['H20'], 'W03129N.mp4':['H18'], 'W03129T.mp4':['H18'],
  'D0119B.mp4':['H16'], 'D0119N.mp4':['H16'], 'D0119T.mp4':['H16'],
  'D0122B.mp4':['H13'], 'D0122N.mp4':['H13'], 'D0122T.mp4':['H13'],
  'D0189B.mp4':['H14'], 'D0189N.mp4':['H14'], 'D0189T.mp4':['H14'], 'W01911N.mp4':['H11'],
  'W03075.mp4':[], 'W00489.mp4':['H02','H08','H13']
};
export async function licensedPlan(sourceRoot) {
  assert.ok(sourceRoot,'An explicit source root is required');
  const source=path.resolve(sourceRoot);
  const ledger=JSON.parse(await readFile(path.join(source,'ledger.json'),'utf8'));
  assert.equal(ledger.files.length,16);
  const rows=[];
  for(const item of ledger.files) {
    assert.ok(Object.hasOwn(clipMatches,item.file),'Chỉ 16 clip SignConnect được owner cho phép');
    assert.match(item.licenseOrTerms,/MIT declared/);
    const input=await safePath(source,item.file);
    assert.equal(digest(await readFile(input)),item.sha256,`Hash nguồn: ${item.file}`);
    rows.push({file:item.file,input,sourceSha256:item.sha256,mediaId:mediaIdentity(item.sha256),recipe:RECIPE,
      meaning:item.title,source:item.originalUrl,license:'MIT',attribution:item.authorOrChannel,
      candidates:clipMatches[item.file],confidence:clipMatches[item.file].length?'HIGH_PARTIAL_ONLY':'NO_MATCH',
      fullMeaningMatch:false,rightsDecision:'Owner task C2 explicitly authorizes these 16 MIT-declared clips; upstream clearance remains ledger evidence, not independently certified.'});
  }
  return rows;
}
