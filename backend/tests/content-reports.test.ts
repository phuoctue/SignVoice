import request from 'supertest';
import {beforeAll, afterAll, describe, it, expect} from 'vitest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry, User} from '../src/models';
import {AuditLog} from '../src/models/AuditLog.model';
import {Role} from '../src/models/Role.model';
import {createReportSchema,updateReportSchema,reportInput} from '../src/services/content-reports.service';
import {guestGrantBody} from './guest-fixture';
let app: Awaited<ReturnType<typeof createApp>>, user: string, staff: string, admin: string, entryId: string;
const root = '/api/v1';
async function account(role?: string) {
  const r = await request(app).post(root+'/auth/guest').send(guestGrantBody()).expect(201);
  if (role) await User.updateOne({_id:r.body.data.user.id}, {$set:{role,isGuest:false}});
  return `Bearer ${r.body.data.tokens.accessToken}`;
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  user = await account(); staff = await account('STAFF'); admin = await account('ADMIN');
  const category = await Category.create({name:'Reports',slug:'reports',status:'ACTIVE'});
  entryId = String((await DictionaryEntry.create({word:'Report word',definition:'Definition',
    videoUrl:'https://example.org/test.mp4', categoryId:category._id,createdBy:(await User.findOne())!._id,status:'PUBLISHED'}))._id);
});
afterAll(disconnectDatabase);
describe('content reports and scoped statistics', () => {
  it('validates free text, notes and unknown fields at the service boundary', () => {
    for (const body of [{entryId,reason:'OTHER'}, {entryId,reason:'UNKNOWN'}, {entryId:'invalid',reason:'OTHER'}]) {
      expect(()=>reportInput(createReportSchema,body)).toThrow();
    }
    for (const body of [{status:'REJECTED',resolutionNote:'  '},{status:'INVALID'}, {status:'RESOLVED',notes:'x'.repeat(1001)},
      {status:'OPEN',handledBy:entryId}]) expect(()=>reportInput(updateReportSchema,body)).toThrow();
  });
  it('validates creation, deduplicates races, filters with reporter and entry details', async () => {
    const body = {entryId,reason:'INCORRECT_CONTENT',description:'Wrong meaning'};
    await request(app).post(root+'/reports').send(body).expect(401);
    await request(app).post(root+'/reports').set('Authorization',user).send({...body,reporterId:entryId}).expect(400);
    await request(app).post(root+'/reports').set('Authorization',user).send({...body,description:'x'.repeat(1001)}).expect(400);
    const created = await Promise.all([1,2].map(() => request(app).post(root+'/reports').set('Authorization',user).send(body)));
    expect(created.map(r=>r.status).sort()).toEqual([200,201]);
    const list = await request(app).get(root+'/staff/reports?status=OPEN&search=Report').set('Authorization',staff).expect(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0]).toMatchObject({entryId,entryTitle:'Report word',reason:body.reason,status:'OPEN'});
    expect(list.body.data.items[0].reporter.displayName).toBeTruthy();
    await request(app).get(root+'/staff/reports?status=oops').set('Authorization',staff).expect(400);
    await request(app).get(root+'/staff/reports').set('Authorization',user).expect(403);
  });
  it('requires terminal notes, records audit, preserves deleted-entry reports and rejects a losing handler', async () => {
    const list = await request(app).get(root+'/staff/reports').set('Authorization',staff).expect(200);
    const id = list.body.data.items[0]._id;
    const url = root+'/staff/reports/'+id;
    await request(app).patch(url).set('Authorization',staff).send({status:'RESOLVED'}).expect(400);
    await request(app).patch(url).set('Authorization',user).send({status:'RESOLVED',note:'test'}).expect(403);
    await request(app).patch(url).set('Authorization',staff).send({status:'IN_REVIEW',expectedStatus:'OPEN'}).expect(200);
    await DictionaryEntry.deleteOne({_id:entryId});
    const deleted = await request(app).get(root+'/staff/reports').set('Authorization',staff).expect(200);
    expect(deleted.body.data.items[0]).toMatchObject({entryId,entryDeleted:true,entryTitle:'Mục từ đã xóa'});
    const races = await Promise.all([staff,admin].map(token=>request(app).patch(url).set('Authorization',token)
      .send({status:'RESOLVED',resolutionNote:'Checked',expectedStatus:'IN_REVIEW'})));
    expect(races.map(r=>r.status).sort()).toEqual([200,409]);
    const done = races.find(r=>r.status===200)!.body.data;
    expect(done.handledBy).toBeTruthy(); expect(done.handledAt).toBeTruthy();
    expect(await AuditLog.countDocuments({resourceType:'ContentReport',resourceId:id})).toBe(2);
    await request(app).patch(url).set('Authorization',staff).send({status:'OPEN'}).expect(409);
  });
  it('restricts admin stats and provides real report counts in both scoped dashboards', async () => {
    await request(app).get(root+'/admin/stats').set('Authorization',staff).expect(403);
    const all = await request(app).get(root+'/admin/stats').set('Authorization',admin).expect(200);
    expect(all.body.data.reports).toMatchObject({open:0,inReview:0,resolved:1,rejected:0});
    const scoped = await request(app).get(root+'/staff/stats').set('Authorization',staff).expect(200);
    expect(scoped.body.data.users).toBeUndefined(); expect(scoped.body.data.sessions).toBeUndefined();
    expect(scoped.body.data.reports).toMatchObject({open:0,inReview:0,resolved:1});
    expect(scoped.body.data.content.total).toBe(0);
  });
  it('denies content readers without moderation permission and records rejection without hiding content', async () => {
    const category=await Category.findOne();
    const entry=await DictionaryEntry.create({word:'Second',definition:'Definition',videoUrl:'https://example.org/test.mp4',
      categoryId:category!._id,createdBy:(await User.findOne())!._id,status:'PUBLISHED'});
    const reporter=await account('USER');
    const created=await request(app).post(root+'/reports').set('Authorization',reporter).send({entryId:String(entry._id),reason:'OTHER',description:'QA'}).expect(201);
    const id=created.body.data.report._id;
    const role=await Role.create({name:'Reader',key:'REPORT_READER',permissions:['staff:access','dictionary:read']});
    const guest=await request(app).post(root+'/auth/guest').send(guestGrantBody()).expect(201);
    await User.updateOne({_id:guest.body.data.user.id},{$set:{isGuest:false,customRoleId:role._id}});
    const reader=`Bearer ${guest.body.data.tokens.accessToken}`;
    await request(app).get(root+'/staff/reports').set('Authorization',reader).expect(403);
    await request(app).patch(root+'/staff/reports/'+id).set('Authorization',reader).send({status:'REJECTED',resolutionNote:'QA'}).expect(403);
    const scoped=await request(app).get(root+'/staff/stats').set('Authorization',reader).expect(200);
    expect(scoped.body.data.reports).toBeUndefined();
    const rejected=await request(app).patch(root+'/staff/reports/'+id).set('Authorization',staff).send({status:'REJECTED',resolutionNote:'Not an issue'}).expect(200);
    expect(rejected.body.data.resolutionNote).toBe('Not an issue');
    expect((await DictionaryEntry.findById(entry._id))!.status).toBe('PUBLISHED');
    await request(app).post(root+'/reports').set('Authorization',reporter).send({entryId:String(entry._id),reason:'INCORRECT_VIDEO'}).expect(201);
    const open=await request(app).get(root+'/staff/reports?status=OPEN').set('Authorization',staff).expect(200);
    expect(open.body.data.items).toHaveLength(1);
    const resolved=await request(app).get(root+'/staff/reports?status=RESOLVED').set('Authorization',staff).expect(200);
    expect(resolved.body.data.items).toHaveLength(1);
  });
});
