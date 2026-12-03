import request from 'supertest';
import {beforeAll, afterAll, describe, it, expect} from 'vitest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry, User} from '../src/models';
import {guestGrantBody} from './guest-fixture';
import {ScoringReport} from '../src/models/ScoringReport.model';
import {clearOwnedData, userTransaction} from '../src/services/user-data.service';
import {Types} from 'mongoose';
let app: Awaited<ReturnType<typeof createApp>>;
let auth: string, admin: string, staff: string, entryId: string;
const hash = 'a'.repeat(64), endpoint = '/api/v1/scoring-reports';
const payload = () => ({entryId, templateHash: hash, templateVersion: '1', verdict: 'FAIL', score: .4,
  quality: .8, reasons: ['SCORE_TOO_LOW'], client: 'web', appVersion: '0.0.0'});
async function account(role?: string) {
  const r = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  if (role) await User.updateOne({_id: r.body.data.user.id}, {$set: {role, isGuest: false}});
  return `Bearer ${r.body.data.tokens.accessToken}`;
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  auth = await account(); admin = await account('ADMIN'); staff = await account('STAFF');
  const topic = await Category.create({name:'Reports', slug:'reports', status:'ACTIVE'});
  const owner = await User.findOne();
  entryId = String((await DictionaryEntry.create({word:'Test', definition:'Test definition',
    videoUrl:`https://example.org/sign-media/${hash}.mp4`, categoryId:topic._id,
    createdBy:owner!._id, status:'PUBLISHED'}))._id);
});
afterAll(disconnectDatabase);
describe('scoring reports', () => {
  it('requires auth and rejects PII, ownership injection, media and oversized metadata', async () => {
    await request(app).post(endpoint).send(payload()).expect(401);
    for (const extra of [{userId:entryId}, {video:'data:video'}, {landmarks:[]}, {email:'x@y.z'},
      {score:2}, {reasons:['arbitrary private text']}, {templateVersion:'x'.repeat(65)}, {client:'other'}]) {
      await request(app).post(endpoint).set('Authorization',auth).send({...payload(),...extra}).expect(400);
    }
    await request(app).post(endpoint).set('Authorization',auth).send({...payload(), padding:'x'.repeat(5000)}).expect(413);
  });
  it('deduplicates races and exposes only aggregates to admins', async () => {
    const results = await Promise.all([1,2].map(() => request(app).post(endpoint).set('Authorization',auth).send(payload())));
    expect(results.map(r=>r.status).sort()).toEqual([200,201]);
    for (const token of [auth, staff]) {
      await request(app).get(endpoint+'/admin').set('Authorization',token).expect(403);
      await request(app).patch(endpoint+`/admin/${entryId}/resolve`).set('Authorization',token)
        .send({through:new Date().toISOString()}).expect(403);
    }
    const listed = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    expect(listed.body.data.items[0]).toMatchObject({entryId, count:1, avgScore:.4, priority:'NEEDS_RE_RECORD'});
    expect(JSON.stringify(listed.body.data)).not.toContain('userId');
    await request(app).patch(endpoint+`/admin/${entryId}/resolve`).set('Authorization',admin)
      .send({through:listed.body.data.items[0].lastSeen}).expect(200);
    const empty = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    expect(empty.body.data.items).toEqual([]);
    await request(app).post(endpoint).set('Authorization',auth).send(payload()).expect(200);
  });
  it('does not let client-chosen revision fields multiply the weight of a single reporter for a word', async () => {
    const reporter = await account();
    await request(app).post(endpoint).set('Authorization',reporter).send(payload()).expect(201);
    for (const templateVersion of ['2', '3', 'audit-4']) {
      const again = await request(app).post(endpoint).set('Authorization',reporter).send({...payload(), templateVersion}).expect(200);
      expect(again.body.data.duplicate).toBe(true);
    }
    const listed = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    expect(listed.body.data.items.find((row: {entryId: string}) => row.entryId === entryId).count).toBe(1);
    const second = await account();
    await request(app).post(endpoint).set('Authorization',second).send({...payload(), templateVersion: '9'}).expect(201);
    const two = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    expect(two.body.data.items.find((row: {entryId: string}) => row.entryId === entryId).count).toBe(2);
  });
  it('rejects nonexistent entries and foreign templates', async () => {
    await request(app).post(endpoint).set('Authorization',auth).send({...payload(),entryId:'b'.repeat(24)}).expect(404);
    await request(app).post(endpoint).set('Authorization',auth).send({...payload(),templateHash:'b'.repeat(64)}).expect(400);
    await DictionaryEntry.updateOne({_id:entryId}, {$set:{status:'ARCHIVED'}});
    await request(app).post(endpoint).set('Authorization',auth).send(payload()).expect(404);
    await DictionaryEntry.updateOne({_id:entryId}, {$set:{status:'PUBLISHED'}});
  });
  it('enforces guest expiry and clears owned report metadata on data deletion', async () => {
    const guest = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
    const token = `Bearer ${guest.body.data.tokens.accessToken}`;
    const userId = new Types.ObjectId(guest.body.data.user.id);
    await request(app).post(endpoint).set('Authorization',token).send(payload()).expect(201);
    await userTransaction(userId, session => clearOwnedData(userId, session));
    expect(await ScoringReport.countDocuments({userId})).toBe(0);
    await User.collection.updateOne({_id:userId}, {$set:{guestGrantedAt:new Date(Date.now()-601000)}});
    await request(app).post(endpoint).set('Authorization',token).send(payload()).expect(403);
  });
  it('accepts checksum metadata and resolves only the reports visible at the admin cutoff', async () => {
    const token = await account();
    const body = {...payload(),templateId:hash,templateHash:'c'.repeat(64)};
    await request(app).post(endpoint).set('Authorization',token).send(body).expect(201);
    const before = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    const item = before.body.data.items.find((row: {entryId:string}) => row.entryId===entryId);
    const later = await account();
    await request(app).post(endpoint).set('Authorization',later).send(body).expect(201);
    await request(app).patch(endpoint+`/admin/${entryId}/resolve`).set('Authorization',admin)
      .send({through:item.lastSeen}).expect(200);
    const after = await request(app).get(endpoint+'/admin').set('Authorization',admin).expect(200);
    expect(after.body.data.items.find((row: {entryId:string}) => row.entryId===entryId).count).toBe(1);
    await request(app).post(endpoint).set('Authorization',token).send({...body,templateId:'f'.repeat(64)}).expect(400);
  });
  it('accepts a bypass with explicitly unavailable template metadata, but never a scored null template', async () => {
    const token = await account();
    const body = {...payload(),templateHash:null,templateVersion:'none',verdict:'BYPASS'};
    await request(app).post(endpoint).set('Authorization',token).send(body).expect(201);
    await request(app).post(endpoint).set('Authorization',token).send(body).expect(200);
    await request(app).post(endpoint).set('Authorization',token).send({...body,verdict:'PASS'}).expect(400);
  });
  it('limits each user to 20 distinct reports per UTC day', async () => {
    const token = await account();
    const original = (await DictionaryEntry.findById(entryId).lean())!;
    for(let i=0;i<21;i++) {
      const templateHash = i.toString(16).padStart(64,'0');
      const entry = await DictionaryEntry.create({word:`Limit ${i}`, definition:'Test definition',
        categoryId:original.categoryId, createdBy:original.createdBy, status:'PUBLISHED',
        videoUrl:`https://example.org/sign-media/${templateHash}.mp4`});
      await request(app).post(endpoint).set('Authorization',token)
        .send({...payload(),entryId:String(entry._id),templateHash}).expect(i<20?201:429);
    }
  });
});
