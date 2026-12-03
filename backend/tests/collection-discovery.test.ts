import {beforeAll,afterAll,it,expect} from 'vitest';
import request from 'supertest';
import {vi} from 'vitest';
import {createHmac} from 'node:crypto';
import {env} from '../src/config/env';
import {createApp} from '../src/app';
import {connectDatabase,disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {CollectionImport} from '../src/models/CollectionImport.model';
import {guestGrantBody} from './guest-fixture';
import {Types} from 'mongoose';
import {clearOwnedData,userTransaction} from '../src/services/user-data.service';
let app:Awaited<ReturnType<typeof createApp>>, owner:string, reader:string, readerId:string, topic:string, word:string;
const endpoint='/api/v1/shared-collections';
beforeAll(async()=>{
  await connectDatabase();app=await createApp();await SignCollection.init();
  await CollectionImport.createCollection();await CollectionImport.createIndexes();
  const actors=[];
  for(let i=0;i<2;i++){
    const row=(await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201)).body.data;
    await User.updateOne({_id:row.user.id},{$set:{isGuest:false}});actors.push(row);
  }
  owner=actors[0].user.id;reader=actors[1].tokens.accessToken;readerId=actors[1].user.id;
  topic=String((await Category.create({name:'Discovery',slug:'discovery-test',status:'ACTIVE'}))._id);
  word=String((await DictionaryEntry.create({word:'Discovery',definition:'testing',videoUrl:'https://example.com/test.mp4',createdBy:owner,status:'PUBLISHED',categoryId:topic}))._id);
});
afterAll(disconnectDatabase);
async function make(name:string,extra={}) {
  return SignCollection.create({userId:owner,name,entryIds:[word],shareToken:Math.random().toString(16).slice(2).padEnd(32,'0'),discoverable:true,publishedAt:new Date('2026-01-01'),...extra});
}
it('validates cursor, query bounds and categories',async()=>{
  for(const query of [{limit:99999},{limit:0},{cursor:'tampered'},{search:'x'.repeat(81)},{topic:'bad'},{sort:'evil'}])await request(app).get(endpoint).query(query).expect(400);
});
it('rejects expired signed cursors',async()=>{
  const payload=Buffer.from(JSON.stringify({v:1,at:Date.now()-3600001,sort:'newest',search:'',topic:'',id:'a'.repeat(24),published:1,score:0})).toString('base64url');
  const mac=createHmac('sha256',env.JWT_ACCESS_SECRET).update('collection-discovery:v1:'+payload).digest('base64url');
  await request(app).get(endpoint).query({cursor:payload+'.'+mac}).expect(400);
});
it('keeps keyset order under inserts and excludes private, hidden and missing owners',async()=>{
  await SignCollection.deleteMany({});
  const a=await make('A'),b=await make('B'),c=await make('C');
  await make('Private',{discoverable:false});await make('Hidden',{moderationState:'HIDDEN'});
  await make('Missing owner',{userId:'000000000000000000000001'});
  const first=(await request(app).get(endpoint).query({limit:1,topic}).expect(200)).body.data;
  expect(first.items.map((r:{name:string})=>r.name)).toEqual(['A']);expect(first.nextCursor).toBeTruthy();
  // Joins run only on a bounded newest-first window; the bound is advertised so clients can explain totals.
  expect(first.candidateCap).toBe(1000);
  await make('New',{publishedAt:new Date()});
  const second=(await request(app).get(endpoint).query({limit:2,topic,cursor:first.nextCursor}).expect(200)).body.data;
  expect(second.items.map((r:{_id:string})=>r._id)).toEqual([String(b._id),String(c._id)]);
  expect(first.items[0]._id).toBe(String(a._id));
  await request(app).get(endpoint).query({cursor:first.nextCursor,topic,sort:'popular'}).expect(400);
  await request(app).get(endpoint).query({cursor:first.nextCursor.slice(0,-3)+'abc',topic}).expect(400);
  await request(app).get(endpoint).query({cursor:first.nextCursor+'!',topic}).expect(400);
  await request(app).get(endpoint).query({page:2}).expect(200);
});
it('counts one import atomically and orders popular deterministically',async()=>{
  await SignCollection.deleteMany({});
  const a=await make('A'),b=await make('B');
  await CollectionImport.create({collectionId:a._id,userId:new Types.ObjectId(),createdAt:new Date(Date.now()-31*86400000)});
  const save=()=>request(app).post('/api/v1/sign-collections/import').set('Authorization',`Bearer ${reader}`).send({code:b.shareToken});
  await Promise.all([save().expect(200),save().expect(200)]);
  const first=(await request(app).get(endpoint).query({sort:'popular',limit:1}).expect(200)).body.data;
  expect(first.items[0]._id).toBe(String(b._id));expect(first.items[0].saveCount).toBe(1);expect(first.items[0].importCount).toBe(1);
  await request(app).post('/api/v1/sign-collections/import').set('Authorization',`Bearer ${reader}`).send({code:a.shareToken}).expect(200);
  const next=(await request(app).get(endpoint).query({sort:'popular',cursor:first.nextCursor,limit:1}).expect(200)).body.data;
  expect(next.items[0]._id).toBe(String(a._id));
  expect(next.items[0].saveCount).toBe(1);
  expect(await CollectionImport.countDocuments({collectionId:b._id})).toBe(1);
});
it('keeps inactive categories and inactive owners out of filtered discovery',async()=>{
  await SignCollection.deleteMany({});
  await make('Active');
  await User.updateOne({_id:owner},{$set:{status:'SUSPENDED'}});
  expect((await request(app).get(endpoint).query({topic}).expect(200)).body.data.items).toEqual([]);
  await User.updateOne({_id:owner},{$set:{status:'ACTIVE'}});
  await Category.updateOne({_id:topic},{$set:{status:'INACTIVE'}});
  expect((await request(app).get(endpoint).query({topic}).expect(200)).body.data.items).toEqual([]);
  await Category.updateOne({_id:topic},{$set:{status:'ACTIVE'}});
});
it('clears counter shards with account data',async()=>{
  expect(await CollectionImport.countDocuments({collectionId:{$exists:true}})).toBeGreaterThan(0);
  await userTransaction(new Types.ObjectId(readerId),session=>clearOwnedData(new Types.ObjectId(readerId),session));
  expect(await CollectionImport.countDocuments({userId:readerId})).toBe(0);
});
it('rolls back the copy if its atomic counter write fails',async()=>{
  const source=await make('Rollback');
  const failure=vi.spyOn(CollectionImport,'updateOne').mockRejectedValueOnce(new Error('counter write failed'));
  try {
    await request(app).post('/api/v1/sign-collections/import').set('Authorization',`Bearer ${reader}`).send({code:source.shareToken}).expect(500);
  } finally {failure.mockRestore();}
  expect(await SignCollection.countDocuments({userId:readerId,importedFrom:source._id})).toBe(0);
  expect(await CollectionImport.countDocuments({collectionId:source._id})).toBe(0);
});
