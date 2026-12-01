import { it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

it('imports 25 approved drafts idempotently with backups, preserves later edits, and only allowlists MIT media', async () => {
  const importer = pathToFileURL(path.resolve(__dirname, '../scripts/sentences/import-core.mjs')).href;
  const script = `
    import assert from 'node:assert/strict';
    import {createRequire} from 'node:module';
    import {mkdtemp,readFile,readdir,rm,mkdir,writeFile} from 'node:fs/promises';
    import {createHash} from 'node:crypto';
    import os from 'node:os';
    import path from 'node:path';
    import {candidates,buildSeed,applySeed,licensedPlan} from ${JSON.stringify(importer)};
    const require=createRequire(process.cwd()+'/package.json');
    const {MongoClient,ObjectId,BSON}=require('mongodb');
    const uri=new URL(process.env.MONGODB_URI);
    assert.equal(uri.hostname,'127.0.0.1'); assert.ok(uri.pathname.startsWith('/signvoice_test_'));
    const client=new MongoClient(uri.toString()); await client.connect();
    const temp=await mkdtemp(path.join(os.tmpdir(),'sentence-seed-check-'));
    try {
      const db=client.db();
      const names={G:'Giao tiếp: Chào hỏi và phép lịch sự 1',Q1:'Giao tiếp: Câu hỏi thường ngày 1',Q2:'Giao tiếp: Câu hỏi thường ngày 2'};
      const cats=Object.entries(names).map(([key,name])=>({_id:new ObjectId(),key,name,status:'ACTIVE'}));
      await db.collection('categories').insertMany(cats);
      const seen=new Set(); const words=[];
      for(const row of await candidates())for(const label of row.labels)if(!seen.has(label)) {
        seen.add(label); words.push({_id:new ObjectId(),word:label,categoryId:cats.find(c=>c.key===row.topic)._id,status:'PUBLISHED'});
      }
      await db.collection('dictionary_entries').insertMany(words);
      const rows=await buildSeed(db); assert.equal(rows.length,25);
      assert.ok(rows.every(r=>r.reviewStatus==='OWNER_APPROVED'&&r.status==='DRAFT_NO_MEDIA'&&!r.videoUrl&&!r.orderable));
      assert.equal((await applySeed(db,client,rows,temp)).inserted,25);
      await db.collection('sentence_units').updateOne({_id:rows[0]._id},{$set:{title:'Bản duyệt mới'}});
      const retry=await applySeed(db,client,rows,temp); assert.equal(retry.inserted,0); assert.equal(retry.existing,25);
      assert.equal((await db.collection('sentence_units').findOne({_id:rows[0]._id})).title,'Bản duyệt mới');
      const files=await readdir(temp); assert.equal(files.length,2);
      const backups=await Promise.all(files.map(async f=>BSON.EJSON.parse(await readFile(path.join(temp,f),'utf8'))));
      assert.ok(backups.some(b=>b.before.length===0&&b.insertedIds.length===25));
      assert.ok(backups.some(b=>b.before.length===25&&b.insertedIds.length===0));
      const assets=path.join(temp,'assets'); await mkdir(assets);
      const clipNames=['D0370','D0371','W03129N','W03129T','D0119B','D0119N','D0119T','D0122B','D0122N','D0122T','D0189B','D0189N','D0189T','W01911N','W03075','W00489'];
      const clipFiles=[];
      for(const name of clipNames) {
        const bytes=Buffer.from('Synthetic license/hash fixture, not video: '+name);
        await writeFile(path.join(assets,name+'.mp4'),bytes);
        clipFiles.push({file:name+'.mp4',sha256:createHash('sha256').update(bytes).digest('hex'),licenseOrTerms:'MIT declared (synthetic fixture)',title:name,originalUrl:'https://example.test/'+name,authorOrChannel:'Synthetic fixture'});
      }
      await writeFile(path.join(assets,'ledger.json'),JSON.stringify({files:clipFiles}));
      const media=await licensedPlan(assets); assert.equal(media.length,16);
      assert.ok(media.every(r=>r.license==='MIT'&&!r.fullMeaningMatch&&!r.input.toLowerCase().includes('youtube')));
      clipFiles[0].file='youtube.mp4'; await writeFile(path.join(assets,'ledger.json'),JSON.stringify({files:clipFiles}));
      await assert.rejects(licensedPlan(assets));
      console.log('sentence seed checks passed: 25 drafts, 16 licensed clips, backups and idempotency');
    } finally {await client.close();await rm(temp,{recursive:true,force:true});}
  `;
  const result = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: process.cwd(), timeout: 60000 });
  expect(result.stdout).toContain('sentence seed checks passed');
}, 70000);
