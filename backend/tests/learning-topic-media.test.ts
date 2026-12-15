import {beforeAll, afterAll, expect, it, vi} from 'vitest';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment} from '../src/models/Learning.model';
import request from 'supertest';
import {createApp} from '../src/app';
import {Types} from 'mongoose';
import {availableTopicImage, exploreTopics, topicImages} from '../src/services/learning.service';
vi.mock('node:fs', async () => ({...await vi.importActual<typeof import('node:fs')>('node:fs'), readdirSync:vi.fn(() => ['a'.repeat(64)+'-1.jpg', 'a'.repeat(64)+'-2.jpg', 'c'.repeat(64)+'-2.jpg'])}));
const firstImage = '/sign-media/' + 'a'.repeat(64) + '-1.jpg';
const secondImage = '/sign-media/' + 'a'.repeat(64) + '-2.jpg';
beforeAll(connectDatabase);
afterAll(disconnectDatabase);
it('uses the first available image across words, including images and derived thumbnails', async () => {
  const owner=new Types.ObjectId();
  const topics=await Category.create([0,1,2].map(i=>({name:`Media fallback ${i}`,slug:`v44-media-${i}`,status:'ACTIVE'})));
  await DictionaryEntry.create(topics.flatMap((t,i)=>[
    {word:'First',definition:'Missing image',categoryId:t._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://example.com/test.mp4',thumbnailUrl:'/sign-media/'+ 'b'.repeat(64)+'-1.jpg'},
    {word:'Second',definition:'Available image',categoryId:t._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://example.com/test.mp4',...(i===0?{thumbnailUrl:firstImage}:i===1?{imageUrls:[secondImage]}:{videoUrl:'https://example.com/sign-media/'+ 'a'.repeat(64)+'.mp4'})},
  ]));
  const images=await topicImages(topics.map(t=>t._id));
  const page=await exploreTopics(owner,1,'Media fallback');
  expect(page.items.map((item:any)=>item.imageUrl)).toEqual(topics.map(t=>images.get(String(t._id))));
  const parent=await Category.create({name:'Media parent',slug:'v44-parent',status:'ACTIVE'});
  await Category.updateOne({_id:topics[0]._id},{$set:{parentId:parent._id}});
  const app=await createApp();
  const response=await request(app).get('/api/v1/categories').expect(200);
  expect(response.headers['cache-control']).toBe('public, max-age=15');
  expect(response.headers.etag).toBeTruthy();
  await request(app).get('/api/v1/categories').set('If-None-Match',response.headers.etag).expect(304);
  expect(response.body.data.find((t:any)=>t._id===String(parent._id))).toMatchObject({imageUrl:firstImage});
  const single=await request(app).get('/api/v1/categories/v44-parent').expect(200);
  expect(single.body.data.imageUrl).toBe(firstImage);
  expect(topics.map(t=>images.get(String(t._id)))).toEqual([firstImage,secondImage,'/sign-media/'+ 'a'.repeat(64)+'-1.jpg']);
});
it('preserves nonempty topic pagination, search and owner enrollment when learners are joined after paging', async () => {
  const owner=new Types.ObjectId(),other=new Types.ObjectId();
  const topics=await Category.create(Array.from({length:24},(_,i)=>({name:`V44 Paging ${i}`,slug:`v44-paging-${i}`,sortOrder:i,status:'ACTIVE'})));
  await DictionaryEntry.create(topics.slice(0,23).map(t=>({word:'Word',definition:'Test word',categoryId:t._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://example.com/test.mp4',thumbnailUrl:firstImage})));
  await TopicEnrollment.create([{userId:owner,topicId:topics[11]._id},{userId:other,topicId:topics[11]._id}]);
  const result=await exploreTopics(owner,2,'V44 Paging');
  expect(result.pagination).toMatchObject({total:23,pages:3});
  expect(result.items.map((t:any)=>String(t._id))).toEqual(topics.slice(10,20).map(t=>String(t._id)));
  expect(result.items[1]).toMatchObject({wordCount:1,learnerCount:2,enrolled:true,imageUrl:firstImage});
  expect((await exploreTopics(other,3,'V44 Paging')).items.map((t:any)=>String(t._id))).toEqual(topics.slice(20,23).map(t=>String(t._id)));
});

it('keeps public covers cached briefly and refreshes them after the TTL', async () => {
  const owner=new Types.ObjectId();
  const topic=await Category.create({name:'TTL cover',slug:'v44-ttl',status:'ACTIVE'});
  const entry=await DictionaryEntry.create({word:'TTL word',definition:'TTL fixture',categoryId:topic._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://example.com/test.mp4',thumbnailUrl:firstImage});
  expect((await topicImages([topic._id])).get(String(topic._id))).toBe(firstImage);
  await DictionaryEntry.updateOne({_id:entry._id},{$set:{thumbnailUrl:secondImage}});
  expect((await topicImages([topic._id])).get(String(topic._id))).toBe(firstImage);
  const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+16000);
  try {expect((await topicImages([topic._id])).get(String(topic._id))).toBe(secondImage);}
  finally {clock.mockRestore();}
  const largeBatch = await topicImages([topic._id,...Array.from({length:1025},()=>new Types.ObjectId())]);
  expect(largeBatch.get(String(topic._id))).toBe(secondImage);
});

it.each([
  '/sign-media/../private.png',
  '/sign-media/%2e%2e/private.png',
  'https://example.invalid/x.jpg',
  'https://example.invalid/sign-media/../' + 'a'.repeat(64) + '-1.jpg',
  'https://user@example.invalid/sign-media/' + 'a'.repeat(64) + '-1.jpg',
  'https://example.invalid/sign-media/' + 'a'.repeat(64) + '-1.jpg?query=1',
  '/sign-media/' + 'a'.repeat(64) + '.mp4',
  '/private.png',
])('skips invalid original cover candidate %s before a usable managed image', candidate => {
  const image = '/sign-media/' + 'a'.repeat(64) + '-1.jpg';
  expect(availableTopicImage({thumbnailUrl:candidate,imageUrls:[image]})).toBe(image);
  expect(availableTopicImage({thumbnailUrl:candidate})).toBe('');
});
it('normalizes imported absolute managed URLs to local covers without fetching their origin', () => {
  const origin = 'https://example.invalid';
  expect(availableTopicImage({thumbnailUrl:origin+firstImage})).toBe(firstImage);
  expect(availableTopicImage({imageUrls:[origin+secondImage]})).toBe(secondImage);
  expect(availableTopicImage({videoUrl:origin+'/sign-media/'+'a'.repeat(64)+'.mp4'})).toBe(firstImage);
  expect(availableTopicImage({videoUrl:origin+'/unmanaged.mp4'})).toBe('');
  expect(availableTopicImage({thumbnailUrl:origin+'/sign-media/'+'b'.repeat(64)+'-1.jpg'})).toBe('');
});

it('returns a later existing frame when a video has no first frame', () => {
  expect(availableTopicImage({videoUrl:'/sign-media/'+'c'.repeat(64)+'.mp4'})).toBe('/sign-media/'+'c'.repeat(64)+'-2.jpg');
});

it('caches only the public catalog briefly and refreshes it after expiry', async () => {
  const app = await createApp();
  const find = vi.spyOn(Category, 'find');
  const first = await request(app).get('/api/v1/categories').expect(200);
  await request(app).get('/api/v1/categories').expect(200);
  expect(find.mock.calls.length).toBeLessThanOrEqual(1);
  const before = find.mock.calls.length;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 16000);
  try {
    await request(app).get('/api/v1/categories').expect(200);
    expect(find.mock.calls.length).toBe(before + 1);
  } finally {clock.mockRestore(); find.mockRestore();}
  expect(first.headers['cache-control']).toBe('public, max-age=15');
});

it('evicts older public slug entries instead of retaining an unbounded catalog cache', async () => {
  const topics = await Category.create(Array.from({length: 66}, (_, i) => ({name: `Cache bound ${i}`, slug: `v47-cache-bound-${i}`, status: 'ACTIVE'})));
  const app = await createApp(), find = vi.spyOn(Category, 'findOne');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  try {
    for (const topic of topics) await request(app).get(`/api/v1/categories/${topic.slug}`).expect(200);
    const before = find.mock.calls.length;
    await request(app).get(`/api/v1/categories/${topics[0].slug}`).expect(200);
    expect(find.mock.calls.length).toBe(before + 1);
  } finally {clock.mockRestore(); find.mockRestore();}
});
