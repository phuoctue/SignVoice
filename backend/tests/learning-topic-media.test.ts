import {beforeAll, afterAll, expect, it, vi} from 'vitest';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment} from '../src/models/Learning.model';
import request from 'supertest';
import {createApp} from '../src/app';
import {Types} from 'mongoose';
import {availableTopicImage, exploreTopics, topicImages} from '../src/services/learning.service';
import express from 'express';
import {mkdirSync, writeFileSync, unlinkSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createSignMediaRouter} from '../src/routes/sign-media.routes';
vi.mock('node:fs', async () => ({...await vi.importActual<typeof import('node:fs')>('node:fs'), readdirSync:vi.fn(() => ['a'.repeat(64)+'-1.jpg', 'a'.repeat(64)+'-2.jpg', 'c'.repeat(64)+'-2.jpg', 'e'.repeat(64)+'-1.jpg', 'f'.repeat(64)+'-1.jpg'])}));
const firstImage = '/sign-media/' + 'a'.repeat(64) + '-1.jpg';
const secondImage = '/sign-media/' + 'a'.repeat(64) + '-2.jpg';
beforeAll(connectDatabase);
afterAll(disconnectDatabase);
it('serves catalog covers from published videos, skips frameless words and denies unpublished sources', async () => {
  const folder = path.join(tmpdir(), 'signvoice-topicavfix', randomUUID());
  mkdirSync(folder, {recursive:true});
  const frames = ['c'.repeat(64)+'-2.jpg', 'e'.repeat(64)+'-1.jpg', 'f'.repeat(64)+'-1.jpg', 'e'.repeat(64)+'.mp4'];
  frames.forEach(file => writeFileSync(path.join(folder, file), Buffer.from([0xff,0xd8,0xff,0xd9])));
  try {
    const owner = new Types.ObjectId();
    const topics = await Category.create(['video-only','next-word','unpublished','frameless'].map(name => ({name,slug:`fix1-${name}`,status:'ACTIVE'})));
    const [video] = await DictionaryEntry.create([
      {word:'Video only',definition:'Existing second frame',categoryId:topics[0]._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://old.example/sign-media/'+ 'c'.repeat(64)+'.mp4'},
      {word:'First broken',definition:'No available frame',categoryId:topics[1]._id,createdBy:owner,status:'PUBLISHED',videoUrl:'/sign-media/'+ 'd'.repeat(64)+'.mp4'},
      {word:'Later valid',definition:'Direct available image',categoryId:topics[1]._id,createdBy:owner,status:'PUBLISHED',videoUrl:'https://example.com/word.mp4',thumbnailUrl:'/sign-media/'+frames[1]},
      {word:'Private video',definition:'Not published',categoryId:topics[2]._id,createdBy:owner,status:'DRAFT',videoUrl:'/sign-media/'+ 'f'.repeat(64)+'.mp4',thumbnailUrl:'/sign-media/'+frames[2]},
      {word:'No poster',definition:'Media follow-up',categoryId:topics[3]._id,createdBy:owner,status:'PUBLISHED',videoUrl:'/sign-media/'+ 'd'.repeat(64)+'.mp4'},
    ]);
    const app = express().use('/sign-media',createSignMediaRouter(folder)).use(await createApp());
    const catalog = await Promise.all(topics.map(topic => request(app).get('/api/v1/categories/'+topic.slug).expect(200)));
    const covers = catalog.map(response => response.body.data.imageUrl);
    expect(covers).toEqual(['/sign-media/'+frames[0],'/sign-media/'+frames[1],'','']);
    for (const cover of covers.filter(Boolean)) await request(app).get(cover).expect(200).expect('Content-Type',/image\/jpeg/);
    await request(app).get('/sign-media/'+frames[3]).expect(404);
    await request(app).get('/sign-media/'+frames[2]).expect(404);
    await DictionaryEntry.updateOne({_id:video._id},{$set:{status:'DRAFT'}});
    await request(app).get(covers[0]).expect(404);
    const clock = vi.spyOn(Date,'now').mockReturnValue(Date.now()+16000);
    try {expect((await topicImages([topics[0]._id])).get(String(topics[0]._id))).toBe('');}
    finally {clock.mockRestore();}
  } finally {
    frames.forEach(file => unlinkSync(path.join(folder,file)));
    rmdirSync(folder);
  }
});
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

it('resolves covers for all affected TOPICFIX groups and subtopics with no first-N word cap', async () => {
  const owner = new Types.ObjectId();
  const groupNames = [
    'Cơ thể và sức khỏe',
    'Ăn uống',
    'Thời gian',
    'Thiên nhiên và động vật',
    'Mua bán và số lượng',
    'Đặc điểm và tính chất',
    'Chữ cái và số',
  ];
  const emotionParent = await Category.create({
    name: 'Cảm xúc và thái độ',
    slug: 'topicfix-cam-xuc',
    sortOrder: 1,
    status: 'ACTIVE',
  });
  const emotionSubtopics = await Category.create([
    { name: 'Cảm xúc và thái độ — Ngạc nhiên và ấn tượng', slug: 'topicfix-09-nn', parentId: emotionParent._id, sortOrder: 9, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Tình yêu và sự quan tâm 1', slug: 'topicfix-10-ty', parentId: emotionParent._id, sortOrder: 10, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Tình yêu và sự quan tâm 2', slug: 'topicfix-11-ty', parentId: emotionParent._id, sortOrder: 11, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Bình tĩnh và niềm tin 1', slug: 'topicfix-13-bt', parentId: emotionParent._id, sortOrder: 13, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Bình tĩnh và niềm tin 2', slug: 'topicfix-14-bt', parentId: emotionParent._id, sortOrder: 14, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Nỗ lực và ý chí 1', slug: 'topicfix-15-nl', parentId: emotionParent._id, sortOrder: 15, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Nỗ lực và ý chí 2', slug: 'topicfix-16-nl', parentId: emotionParent._id, sortOrder: 16, status: 'ACTIVE' },
    { name: 'Cảm xúc và thái độ — Phẩm chất và phép ứng xử 1', slug: 'topicfix-17-pc', parentId: emotionParent._id, sortOrder: 17, status: 'ACTIVE' },
  ]);
  const parents = await Category.create(groupNames.map((name, i) => ({
    name, slug: `topicfix-group-${i}`, sortOrder: i + 2, status: 'ACTIVE',
  })));
  const groupChildren = await Category.create(parents.flatMap((parent, i) => [
    { name: `${parent.name} — Trống`, slug: `topicfix-child-${i}-empty`, parentId: parent._id, sortOrder: 1, status: 'ACTIVE' },
    { name: `${parent.name} — Có media`, slug: `topicfix-child-${i}-media`, parentId: parent._id, sortOrder: 2, status: 'ACTIVE' },
  ]));
  const standalone = await Category.create({ name: 'Chủ đề độc lập', slug: 'topicfix-standalone', sortOrder: 99, status: 'ACTIVE' });
  const trulyEmpty = await Category.create({ name: 'Không có media', slug: 'topicfix-truly-empty', sortOrder: 100, status: 'ACTIVE' });

  // Put 25 frameless entries before a valid video-only entry in 09 NN to ensure no first-N word cap exists.
  const entries = [
    ...Array.from({ length: 25 }, (_, i) => ({
      word: `Frameless ${i}`, definition: 'Missing poster', categoryId: emotionSubtopics[0]._id, createdBy: owner, status: 'PUBLISHED',
      videoUrl: `/sign-media/${'d'.repeat(64)}.mp4`,
    })),
    {
      word: 'Ngạc nhiên', definition: 'Valid video poster after 25 frameless words',
      categoryId: emotionSubtopics[0]._id, createdBy: owner, status: 'PUBLISHED',
      videoUrl: `http://localhost:3002/sign-media/${'c'.repeat(64)}.mp4`,
    },
    ...emotionSubtopics.slice(1).map((sub, i) => ({
      word: `Subword ${i}`, definition: 'Video poster', categoryId: sub._id, createdBy: owner, status: 'PUBLISHED',
      videoUrl: `https://old.example/sign-media/${i % 2 === 0 ? 'a'.repeat(64) : 'c'.repeat(64)}.mp4`,
    })),
    ...groupChildren.filter((_, idx) => idx % 2 === 1).map((child, i) => ({
      word: `GroupWord ${i}`, definition: 'Second child poster', categoryId: child._id, createdBy: owner, status: 'PUBLISHED',
      videoUrl: `/sign-media/${'a'.repeat(64)}.mp4`,
    })),
    {
      word: 'StandaloneWord', definition: 'Standalone poster', categoryId: standalone._id, createdBy: owner, status: 'PUBLISHED',
      thumbnailUrl: firstImage, videoUrl: 'https://example.invalid/video.mp4',
    },
    {
      word: 'NoMediaWord', definition: 'No poster anywhere', categoryId: trulyEmpty._id, createdBy: owner, status: 'PUBLISHED',
      videoUrl: `/sign-media/${'d'.repeat(64)}.mp4`,
    },
  ];
  await DictionaryEntry.create(entries);

  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 32000);
  try {
    const app = await createApp();
    const res = await request(app).get('/api/v1/categories').expect(200);
    const byId = new Map<string, { imageUrl?: string }>(
      res.body.data.map((row: { _id: string; imageUrl?: string }) => [row._id, row]),
    );
    expect(byId.get(String(emotionSubtopics[0]._id))?.imageUrl).toBe(`/sign-media/${'c'.repeat(64)}-2.jpg`);
    for (const sub of emotionSubtopics.slice(1)) {
      expect(byId.get(String(sub._id))?.imageUrl).toMatch(/^\/sign-media\/[a-f0-9]{64}-[1-5]\.jpg$/);
    }
    expect(byId.get(String(emotionParent._id))?.imageUrl).toBe(`/sign-media/${'c'.repeat(64)}-2.jpg`);
    for (const parent of parents) {
      expect(byId.get(String(parent._id))?.imageUrl).toBe(firstImage);
    }
    expect(byId.get(String(standalone._id))?.imageUrl).toBe(firstImage);
    expect(byId.get(String(trulyEmpty._id))?.imageUrl).toBe('');
  } finally { clock.mockRestore(); }
});
