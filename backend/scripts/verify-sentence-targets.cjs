// Read-only operator verification: no models, automatic DDL, seed or repair calls.
const {readFileSync,writeFileSync}=require('node:fs');
const path=require('node:path');
const {parseArgs}=require('node:util');
const {MongoClient}=require('mongodb');
const {parse}=require('dotenv');
const backend=path.resolve(__dirname,'..');
function safeError(error,uri) {
  const result={name:error.name,code:error.code,codeName:error.codeName};
  if([8000,13].includes(error.code)) {
    let message=String(error.message);
    const url=new URL(uri);
    for(const part of [url.username,url.password,url.hostname])for(const value of new Set([part,decodeURIComponent(part)]))if(value)message=message.split(value).join('[redacted]');
    result.serverMessage=message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[redacted]');
  }
  return result;
}
async function verify(target) {
  const uri=target==='test'?require('./test-atlas-target.cjs').readTestAtlasConfig(backend).MONGODB_URI:
    parse(readFileSync(path.join(backend,'.env.production.local'))).MONGODB_URI;
  const url=new URL(uri);
  if(url.pathname!==(target==='test'?'/signvoice_test':'/signvoice'))throw Error('UNSAFE_TARGET');
  await require('./test-dns-fallback.cjs').ensureSrvResolvable(url.hostname);
  const client=new MongoClient(uri,{serverSelectionTimeoutMS:15000,connectTimeoutMS:15000,socketTimeoutMS:30000});
  const result={target,indexes:{},errors:{}};
  try {
    await client.connect(); const db=client.db();
    const names=['sentence_units','sentence_progress','sentence_exercises'];
    try {
      const data=await db.command({listCollections:1,nameOnly:true,authorizedCollections:true,filter:{name:/^sentence_(units|progress|exercises)$/},cursor:{}});
      result.collections=data.cursor.firstBatch.map(row=>row.name);
    } catch(error) {result.errors.authorizedCollections=safeError(error,uri);}
    for(const name of names)try {
      result.indexes[name]=(await db.collection(name).listIndexes().toArray()).map(({name,key,unique,sparse,expireAfterSeconds,partialFilterExpression})=>({name,key,unique,sparse,expireAfterSeconds,partialFilterExpression}));
    } catch(error) {result.errors[name]=safeError(error,uri);}
    try {
      const rows=await db.collection('sentence_units').find({seedKey:/^V21-H\d{2}$/},{projection:{seedKey:1,status:1,reviewStatus:1,videoUrl:1,mediaId:1,topicId:1,constituentEntryIds:1}}).toArray();
      const expected=Array.from({length:25},(_,i)=>`V21-H${String(i+1).padStart(2,'0')}`).sort();
      result.drafts={count:rows.length,ids:rows.map(r=>r.seedKey).sort(),
        exactCandidates:JSON.stringify(rows.map(r=>r.seedKey).sort())===JSON.stringify(expected),
        allHidden:rows.length===25&&rows.every(r=>r.status==='DRAFT_NO_MEDIA'&&r.reviewStatus==='OWNER_APPROVED'&&!r.videoUrl&&!r.mediaId),
        validReferences:rows.length===25&&rows.every(r=>r.topicId&&r.constituentEntryIds?.length>0)};
      const topicIds=[...new Map(rows.filter(r=>r.topicId).map(r=>[String(r.topicId),r.topicId])).values()];
      const entryIds=[...new Map(rows.flatMap(r=>r.constituentEntryIds??[]).map(id=>[String(id),id])).values()];
      const topics=await db.collection('categories').find({_id:{$in:topicIds},status:'ACTIVE'},{projection:{_id:1}}).toArray();
      const entries=await db.collection('dictionary_entries').find({_id:{$in:entryIds},status:'PUBLISHED'},{projection:{_id:1}}).toArray();
      result.drafts.referenceCounts={topicsRequired:topicIds.length,topicsFound:topics.length,entriesRequired:entryIds.length,entriesFound:entries.length};
      result.drafts.validReferences=result.drafts.validReferences&&topicIds.length===topics.length&&entryIds.length===entries.length;
    } catch(error) {result.errors.drafts=safeError(error,uri);}
    return result;
  } catch(error) {result.errors.connection=safeError(error,uri);return result;}
  finally {await client.close();}
}
async function main() {
  const {values}=parseArgs({options:{db:{type:'string',default:'both'},output:{type:'string'}}});
  if(!['test','main','both'].includes(values.db)||!values.output)throw Error('Usage: --db test|main|both --output FILE');
  const report={readOnly:true,checkedAt:new Date().toISOString(),targets:[]};
  for(const target of values.db==='both'?['test','main']:[values.db])report.targets.push(await verify(target));
  writeFileSync(values.output,JSON.stringify(report,null,2));
  for(const row of report.targets)console.log(JSON.stringify({target:row.target,drafts:row.drafts,indexCollections:Object.keys(row.indexes),errorOperations:Object.keys(row.errors)}));
}
if(require.main===module)main().catch(()=>{console.error('Read-only verification failed; connection details hidden.');process.exitCode=1;});
