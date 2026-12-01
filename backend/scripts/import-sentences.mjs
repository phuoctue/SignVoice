import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir,copyFile,access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {buildSeed,applySeed,licensedPlan,digest,mediaIdentity,RECIPE,safePath} from './sentences/import-core.mjs';
export {candidates,buildSeed,applySeed,licensedPlan} from './sentences/import-core.mjs';
const backend=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(backend,'package.json'));
const {MongoClient}=require('mongodb');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function copyLicensed(rows,{project,sourceRoot,recorderCore}) {
  const {convert,inspect,RECIPE:recorderRecipe}=await import(pathToFileURL(recorderCore).href);
  assert.equal(recorderRecipe,RECIPE);
  const media=path.join(project,'.runtime/sign-library-media'),deploy=path.join(project,'deploy/sign-library-media');
  await mkdir(media,{recursive:true}); await mkdir(deploy,{recursive:true});
  for(const row of rows) {
    const target=await safePath(media,row.mediaId+'.mp4');
    let exists=true; try {await access(target);} catch {exists=false;}
    if(!exists) {
      const temp=await safePath(media,`${row.mediaId}.${randomUUID()}.mp4`);
      const sourceFormat=await inspect(row.input);
      assert.equal(sourceFormat.codec,'h264'); assert.equal(sourceFormat.audio,false);
      await convert(row.input,temp,row.input);
      // Exclusive copy: never overwrite an existing asset, including a concurrent importer.
      try {await copyFile(temp,target,1);} catch(e) {if(e.code!=='EEXIST')throw e;assert.equal(digest(await readFile(temp)),digest(await readFile(target)));}
      const {unlink}=await import('node:fs/promises'); await unlink(temp);
    }
    const outputSha256=digest(await readFile(target));
    const metadataFile=await safePath(media,row.mediaId+'.sentence-license.json');
    const metadata={...row,input:undefined,outputSha256,normalization:'Recorder convert(); source aspect 1280x720, no crop/mirror/audio; H264/yuv420p/faststart, crf20 slow <=30fps'};
    if(exists) {
      const previous=JSON.parse(await readFile(metadataFile,'utf8'));
      assert.equal(previous.outputSha256,outputSha256,'Asset đã đổi, dừng nhập');
    } else await writeFile(metadataFile,JSON.stringify(metadata,null,2),{flag:'wx'});
    const destination=await safePath(deploy,row.mediaId+'.mp4');
    try {await copyFile(target,destination,1);} catch(e) {if(e.code!=='EEXIST')throw e;assert.equal(digest(await readFile(destination)),outputSha256);}
    const deployedMetadata=await safePath(deploy,row.mediaId+'.sentence-license.json');
    try {await copyFile(metadataFile,deployedMetadata,1);} catch(e) {if(e.code!=='EEXIST')throw e;assert.equal(digest(await readFile(deployedMetadata)),digest(await readFile(metadataFile)));}
    row.outputSha256=outputSha256;
  }
  const evidence=path.resolve(sourceRoot,'SOURCE-README.md');
  const deployedEvidence=await safePath(deploy,'sentence-SignConnect-SOURCE-README.md');
  try {await copyFile(evidence,deployedEvidence,1);} catch(e) {if(e.code!=='EEXIST')throw e;assert.equal(digest(await readFile(evidence)),digest(await readFile(deployedEvidence)));}
}
async function connect(target) {
  let uri;
  if(target==='test')uri=require('./scripts/test-atlas-target.cjs').readTestAtlasConfig(backend).MONGODB_URI;
  else uri=require('dotenv').parse(await readFile(path.join(backend,'.env.production.local'))).MONGODB_URI;
  assert.ok(uri?.startsWith('mongodb+srv://'));
  assert.equal(new URL(uri).pathname,target==='test'?'/signvoice_test':'/signvoice');
  await require('./scripts/test-dns-fallback.cjs').ensureSrvResolvable(new URL(uri).hostname);
  const client=new MongoClient(uri,{serverSelectionTimeoutMS:15000});
  try {await client.connect(); return {db:client.db(),client};} catch {await client.close(); throw Error('Không kết nối được DB đã chọn.');}
}
export async function main() {
  const {values}=parseArgs({options:{apply:{type:'boolean',default:false},db:{type:'string',default:'test'},help:{type:'boolean'},'source-root':{type:'string'},'project-root':{type:'string'},'recorder-core':{type:'string'},'output-dir':{type:'string'}}});
  if(values.help){console.log('Usage: node backend/scripts/import-sentences.mjs --db test|main --source-root DIR --output-dir DIR [--apply --project-root DIR --recorder-core FILE]; dry-run is default. No private artifacts are needed to import the core module.');return;}
  assert.ok(['test','main'].includes(values.db));
  assert.ok(values['source-root']&&values['output-dir'],'Explicit source and output directories required');
  const root=path.resolve(values['output-dir']);
  await mkdir(root,{recursive:true});
  if(values.apply)assert.ok(values['project-root']&&values['recorder-core'],'Explicit media project and recorder required for apply');
  const media=await licensedPlan(values['source-root']);
  const {db,client}=await connect(values.db);
  try {
    const rows=await buildSeed(db);
    const plan={target:values.db,rows,media,decision:'25 OWNER_APPROVED briefs remain DRAFT_NO_MEDIA: licensed clips are partial meanings, not full approved utterances.'};
    const planHash=hash(plan),dryFile=path.join(root,`sentence-dry-run-${values.db}.json`);
    if(!values.apply) {await writeFile(dryFile,JSON.stringify({...plan,planHash},null,2));console.log(JSON.stringify({dryRun:true,target:values.db,units:rows.length,drafts:rows.length,licensedClips:media.length,planHash}));return;}
    const reviewed=JSON.parse(await readFile(dryFile,'utf8'));
    assert.equal(reviewed.planHash,planHash,'Cần dry-run mới và xem xét trước apply');
    await db.collection('sentence_units').createIndex({seedKey:1},{unique:true,sparse:true});
    const result=await applySeed(db,client,rows,root);
    await copyLicensed(media,{project:path.resolve(values['project-root']),sourceRoot:values['source-root'],recorderCore:path.resolve(values['recorder-core'])});
    const verification=await db.collection('sentence_units').find({seedKey:{$in:rows.map(r=>r.seedKey)}}).toArray();
    assert.equal(verification.length,25);
    assert.ok(verification.every(r=>r.reviewStatus==='OWNER_APPROVED'&&r.status==='DRAFT_NO_MEDIA'&&!r.videoUrl));
    await writeFile(path.join(root,`sentence-apply-${values.db}.json`),JSON.stringify({...result,target:values.db,planHash,verified:verification.length,media},null,2));
    console.log(JSON.stringify({target:values.db,inserted:result.inserted,existing:result.existing,verified:verification.length,licensedClips:media.length}));
  } finally {await client.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Nhập câu thất bại; thông tin kết nối đã được ẩn. Kiểm tra dry-run, backup và cấu hình đích.');process.exitCode=1;});
