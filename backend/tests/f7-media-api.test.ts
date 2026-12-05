import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase,disconnectDatabase} from '../src/config/database';
import {User,Category,DictionaryEntry} from '../src/models';
let app:Awaited<ReturnType<typeof createApp>>,token:string,id:string;
beforeAll(async()=>{await connectDatabase();app=await createApp();const created=await request(app).post('/api/v1/auth/register').send({email:'f7-media@example.invalid',password:'F7MediaRegression123!',displayName:'F7 QA'}).expect(201);token=created.body.data.tokens.accessToken;const userId=created.body.data.user.id;await User.updateOne({_id:userId},{$set:{role:'ADMIN'}});const category=await Category.create({name:'F7 media',slug:'f7-media'});const entry=await DictionaryEntry.create({word:'F7 media',definition:'F7 local media',categoryId:category._id,createdBy:userId,status:'DRAFT',videoUrl:'https://example.org/valid.mp4'});id=entry.id;});
afterAll(async()=>{vi.unstubAllEnvs();vi.restoreAllMocks();await disconnectDatabase();});
it('rejects configured same-host and local files, but never trusts spoofed request hosts or probes unknown external hosts',async()=>{
 vi.stubEnv('RENDER_EXTERNAL_URL','https://signvoice-test.onrender.com');
 const probe=vi.spyOn(globalThis,'fetch');
 const missing='/sign-media/'+'f'.repeat(64)+'.mp4';
 for(const host of ['','https://signvoice-test.onrender.com','http://localhost:4281']){
  const result=await request(app).patch('/api/v1/admin/dictionary/'+id).set('Authorization','Bearer '+token).send({videoUrl:host+missing}).expect(422);
  expect(result.body.error.code).toBe('MANAGED_MEDIA_NOT_FOUND');
 }
 const external='https://spoofed.invalid'+missing;
 await request(app).patch('/api/v1/admin/dictionary/'+id).set('Authorization','Bearer '+token).set('Host','spoofed.invalid').set('X-Forwarded-Host','spoofed.invalid').send({videoUrl:external}).expect(200);
 expect((await DictionaryEntry.findById(id))?.videoUrl).toBe(external);
 expect(probe).not.toHaveBeenCalled();
});
