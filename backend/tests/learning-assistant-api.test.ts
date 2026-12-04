import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase,disconnectDatabase} from '../src/config/database';
import {Category,DictionaryEntry} from '../src/models';
import {TopicEnrollment,WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {guestGrantBody} from './guest-fixture';

let app:Awaited<ReturnType<typeof createApp>>, auth:string, other:string, userId:Types.ObjectId, topicId:Types.ObjectId, entryId:Types.ObjectId;
beforeAll(async () => {
  await connectDatabase(); app=await createApp();
  const a=await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const b=await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth=`Bearer ${a.body.data.tokens.accessToken}`; other=`Bearer ${b.body.data.tokens.accessToken}`;
  userId=new Types.ObjectId(a.body.data.user.id);
  const topic=await Category.create({name:'Chào hỏi',slug:`assistant-${Date.now()}`,status:'ACTIVE'}); topicId=topic._id;
  const word=await DictionaryEntry.create({word:'Xin chào',definition:'Lời chào.',categoryId:topicId,createdBy:userId,status:'PUBLISHED',videoUrl:'https://fixture.invalid/sign.mp4'}); entryId=word._id;
  await DictionaryEntry.create({word:'Hidden',definition:'Not visible.',categoryId:topicId,createdBy:userId,status:'DRAFT',videoUrl:'https://fixture.invalid/sign.mp4'});
  await TopicEnrollment.create({userId,topicId});
  await WordProgress.create({userId,topicId,entryId,stage:'REVIEW',camera:{bestScore:0.4,attempts:2}});
});
afterAll(async () => {vi.restoreAllMocks(); await disconnectDatabase();});
it('requires authentication and rejects a caller owner or prompt',async () => {
  await request(app).get('/api/v1/learning/assistant').expect(401);
  await request(app).get('/api/v1/learning/assistant?userId=abc').set('Authorization',auth).expect(400);
  await request(app).get('/api/v1/learning/assistant?prompt=abc').set('Authorization',other).expect(400);
});
it('returns factual owner-scoped actions, respects publication, and reads without progress writes',async () => {
  const before=JSON.stringify(await WordProgress.find({userId}).lean());
  const first=await request(app).get('/api/v1/learning/assistant').set('Authorization',auth).expect(200);
  expect(first.headers['cache-control']).toBe('no-store');
  expect(first.body.data.actions).toHaveLength(3);
  expect(first.body.data.actions[0]).toMatchObject({kind:'review',count:1,topicId:String(topicId)});
  expect(first.body.data.actions[1]).toMatchObject({kind:'practice',entryId:String(entryId)});
  expect(first.body.data.weekly.source).toBe('rules');
  expect(JSON.stringify(first.body)).not.toContain('Hidden');
  const second=await request(app).get('/api/v1/learning/assistant').set('Authorization',auth).expect(200);
  expect(second.body.data.generatedAt).toBe(first.body.data.generatedAt);
  expect(JSON.stringify(await WordProgress.find({userId}).lean())).toBe(before);
  const isolated=await request(app).get('/api/v1/learning/assistant').set('Authorization',other).expect(200);
  expect(isolated.body.data.actions.map((a:{kind:string}) => a.kind)).toEqual(['goal','explore','progress']);
  expect(JSON.stringify(isolated.body)).not.toContain(String(topicId));
});
it('invalidates cached weekly prose on new activity and progress',async () => {
  const first=await request(app).get('/api/v1/learning/assistant').set('Authorization',auth).expect(200);
  await LearningEvent.create({userId,topicId,entryId,kind:'SELF_RATED',topicName:'Chào hỏi',word:'Xin chào',stage:'REMEMBERED',firstLearning:true});
  await WordProgress.updateOne({userId,entryId},{$set:{stage:'REMEMBERED',nextReviewAt:new Date(Date.now()+86400000)}});
  const next=await request(app).get('/api/v1/learning/assistant').set('Authorization',auth).expect(200);
  expect(next.body.data.generatedAt).not.toBe(first.body.data.generatedAt);
  expect(next.body.data.actions.some((a:{kind:string}) => a.kind === 'review')).toBe(false);
  expect(next.body.data.weekly.text).toContain('1/35');
});
it('rate limits per authenticated owner',async () => {
  let status=200;
  for(let i=0;i<13 && status!==429;i++) status=(await request(app).get('/api/v1/learning/assistant').set('Authorization',auth)).status;
  expect(status).toBe(429);
  await request(app).get('/api/v1/learning/assistant').set('Authorization',other).expect(200);
});
