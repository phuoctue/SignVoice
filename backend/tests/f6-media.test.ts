import {afterAll, afterEach, beforeAll, expect, it, vi} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User, Category, DictionaryEntry} from '../src/models';

let app: Awaited<ReturnType<typeof createApp>>, token: string, entryId: string;
beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
  const registered = await request(app).post('/api/v1/auth/register').send({email:'f6-api@example.invalid',password:'F6ApiRegression123!',displayName:'F6 API Creator'}).expect(201);
  const id = registered.body.data.user.id;
  token = registered.body.data.tokens.accessToken;
  await User.updateOne({_id:id}, {$set:{role:'ADMIN'}});
  const category = await Category.create({name:'F6 API',slug:'f6-api'});
  const entry = await DictionaryEntry.create({word:'F6 media',definition:'Isolated QA entry',videoUrl:'https://external.example/old.mp4',categoryId:category._id,createdBy:id,status:'DRAFT'});
  entryId = entry.id;
});
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals();});
afterAll(disconnectDatabase);

it.each([{status:404,type:'video/mp4'},{status:200,type:'text/html'}])('rejects known-host $status/$type before writing the dictionary', async ({status,type}) => {
  vi.stubEnv('MEDIA_VIDEO_PROBE_HOSTS','media.signvoice.example');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status,headers:{'content-type':type}})));
  const response = await request(app).patch(`/api/v1/admin/dictionary/${entryId}`).set('Authorization',`Bearer ${token}`).send({videoUrl:'https://media.signvoice.example/bad.mp4'}).expect(422);
  expect(response.body.error.code).toBe('VIDEO_UNAVAILABLE');
  expect((await DictionaryEntry.findById(entryId))?.videoUrl).toBe('https://external.example/old.mp4');
  console.log('F6_API_EVIDENCE',JSON.stringify({upstream:'simulated HEAD',upstreamStatus:status,contentType:type,status:response.status,code:response.body.error.code,unchanged:true}));
});

it('staff detail projects the existing creator and creation date', async () => {
  const response = await request(app).get(`/api/v1/staff/content/${entryId}`).set('Authorization',`Bearer ${token}`).expect(200);
  expect(response.body.data.createdBy.displayName).toBe('F6 API Creator');
  expect(response.body.data.createdAt).toBeTruthy();
});
