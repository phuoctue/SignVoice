import request from 'supertest';
import {beforeAll, afterAll, afterEach, describe, it, expect, vi} from 'vitest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {env, parseDemoRecorders} from '../src/config/env';
import {User} from '../src/models';
import {DemoRecording} from '../src/models/DemoRecording.model';
import {Role} from '../src/models/Role.model';
import {guestGrantBody} from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>;
let allowed: string, other: string, guest: string, noPermission: string;
let demoRoleId: unknown;
const endpoint = '/api/v1/demo-recordings';
const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200, 7)]).toString('base64');
const body = (extra = {}) => ({word: 'ô tô', mimeType: 'video/webm', durationMs: 3000, video: webm, ...extra});
async function account(email?: string, grant = false) {
  const r = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  if (email) await User.updateOne({_id: r.body.data.user.id}, {$set: {isGuest: false, email, ...(grant ? {customRoleId: demoRoleId} : {})}});
  return `Bearer ${r.body.data.tokens.accessToken}`;
}
const driveReply = (reply: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(reply)));

beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  Object.assign(env, {DEMO_DRIVE_URL: 'https://script.example/exec', DEMO_DRIVE_SECRET: 's3cret', DEMO_RECORDERS: new Map([['ban@example.com', 'Thành Danh'], ['nogrant@example.com', 'Công Trí']])});
  demoRoleId = (await Role.create({name: 'Quay demo', key: 'DEMO_RECORDER', permissions: ['demo:record']}))._id;
  allowed = await account('Ban@Example.com', true); other = await account('khac@example.com', true); guest = await account();
  noPermission = await account('nogrant@example.com');
});
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);

describe('demo recordings', () => {
  it('protects samples with all recording guards and validates inputs before Drive', async () => {
    const spy = driveReply({ok: true});
    const sample = `${endpoint}/samples/1?word=${encodeURIComponent('ô tô')}`;
    await request(app).get(sample).expect(401);
    for (const token of [guest, other, noPermission]) {
      await request(app).get(sample).set('Authorization', token).expect(403);
    }
    for (const suffix of ['/0?word=ô tô', '/4?word=ô tô', '/1.5?word=ô tô', '/01?word=ô tô', '/1?word=unknown', '/1']) {
      await request(app).get(encodeURI(`${endpoint}/samples${suffix}`)).set('Authorization', allowed).expect(400);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(['video/webm', 'video/mp4'])('serves private sample bytes as %s without exposing the secret', async mimeType => {
    const bytes = mimeType === 'video/webm' ? Buffer.from(webm, 'base64') : Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom')]);
    const spy = driveReply({ok: true, mimeType, data: bytes.toString('base64'), secret: 's3cret'});
    const reply = await request(app).get(`${endpoint}/samples/2`).query({word: 'ô tô'}).set('Authorization', allowed).expect(200);
    expect(reply.body).toEqual(bytes);
    expect(reply.headers['content-type']).toBe(mimeType);
    expect(reply.headers['cache-control']).toBe('private, max-age=86400');
    expect(reply.headers['x-content-type-options']).toBe('nosniff');
    expect(JSON.parse(String(spy.mock.calls[0][1]!.body))).toMatchObject({action: 'sample', word: 'ô tô', index: 2, secret: 's3cret'});
    expect(reply.body.toString()).not.toContain('s3cret');
  });

  it('distinguishes missing samples from upstream failures and rejects invalid media', async () => {
    const spy = driveReply({ok: false, missing: true, secret: 's3cret'});
    const get = () => request(app).get(`${endpoint}/samples/1`).query({word: 'ô tô'}).set('Authorization', allowed);
    const missing = await get().expect(404);
    expect(missing.body.error.code).toBe('DEMO_SAMPLE_NOT_FOUND');
    expect(JSON.stringify(missing.body)).not.toContain('s3cret');
    for (const payload of [{ok: false}, {ok: true, mimeType: 'text/html', data: webm}, {ok: true, mimeType: 'video/mp4', data: '!'}, {ok: true, mimeType: 'video/mp4', data: webm}]) {
      spy.mockResolvedValue(new Response(JSON.stringify(payload)));
      await get().expect(502);
    }
  });
  it('parses the server-only email to folder mapping case-insensitively', () => {
    expect([...parseDemoRecorders(' Ban@Example.com = Thành Danh ;khac@example.com=Công Trí;broken;empty= ;=name')])
      .toEqual([['ban@example.com', 'Thành Danh'], ['khac@example.com', 'Công Trí']]);
  });
  it('only admits listed permanent accounts', async () => {
    await request(app).get(endpoint).expect(401);
    await request(app).get(endpoint).set('Authorization', guest).expect(403);
    const forbidden = await request(app).get(endpoint).set('Authorization', noPermission).expect(403);
    expect(forbidden.body.error.code).toBe('AUTH_FORBIDDEN');
    await request(app).post(endpoint).set('Authorization', noPermission).send(body()).expect(403);
    await request(app).delete(`${endpoint}/${'a'.repeat(24)}`).set('Authorization', noPermission).expect(403);
    const denied = await request(app).get(endpoint).set('Authorization', other).expect(403);
    expect(denied.body.error.code).toBe('DEMO_NOT_ALLOWED');
    expect(denied.body.error.message).toContain('email');
    const ok = await request(app).get(endpoint).set('Authorization', allowed).expect(200);
    expect(ok.body.data.words).toHaveLength(200);
    expect(ok.body.data.configured).toBe(true);
    expect(ok.body.data.person).toBe('Thành Danh');
  });

  it('validates the video before contacting Drive', async () => {
    const fetchSpy = driveReply({ok: true, id: 'x'});
    for (const bad of [{word: 'không có'}, {mimeType: 'video/avi'}, {durationMs: 100}, {video: 'not base64!'}, {userId: 'x'},
      {video: Buffer.from('plain text file').toString('base64')}]) {
      await request(app).post(endpoint).set('Authorization', allowed).send(body(bad)).expect(400);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('saves to Drive with the secret, counts per word and trashes on delete', async () => {
    const fetchSpy = driveReply({ok: true, id: 'drive-file-1'});
    const saved = await request(app).post(endpoint).set('Authorization', allowed).send(body()).expect(201);
    expect(saved.body.data.counts['ô tô']).toBe(1);
    const sent = JSON.parse(String(fetchSpy.mock.calls[0][1]!.body));
    expect(sent).toMatchObject({action: 'save', person: 'Thành Danh', word: 'ô tô', secret: 's3cret', mimeType: 'video/webm', data: webm});
    expect(JSON.stringify(saved.body)).not.toContain('s3cret');

    await request(app).delete(`${endpoint}/${saved.body.data.id}`).set('Authorization', other).expect(403);
    const removed = await request(app).delete(`${endpoint}/${saved.body.data.id}`).set('Authorization', allowed).expect(200);
    expect(removed.body.data.counts['ô tô']).toBeUndefined();
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]!.body))).toMatchObject({action: 'trash', id: 'drive-file-1'});
    expect(await DemoRecording.findById(saved.body.data.id).lean()).toMatchObject({deletedAt: expect.any(Date)});
    await request(app).delete(`${endpoint}/${saved.body.data.id}`).set('Authorization', allowed).expect(404);
  });

  it('keeps nothing when Drive fails and reports missing configuration', async () => {
    driveReply({ok: false});
    await request(app).post(endpoint).set('Authorization', allowed).send(body()).expect(502);
    expect(await DemoRecording.countDocuments({driveFileId: {$exists: true}, deletedAt: null})).toBe(0);
    Object.assign(env, {DEMO_DRIVE_URL: ''});
    await request(app).post(endpoint).set('Authorization', allowed).send(body()).expect(503);
    Object.assign(env, {DEMO_DRIVE_URL: 'https://script.example/exec'});
  });
});
