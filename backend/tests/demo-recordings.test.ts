import request from 'supertest';
import {randomUUID} from 'node:crypto';
import {beforeAll, afterAll, afterEach, describe, it, expect, vi} from 'vitest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {env, parseDemoRecorders} from '../src/config/env';
import {User} from '../src/models';
import {DemoRecording} from '../src/models/DemoRecording.model';
import {Role} from '../src/models/Role.model';

let app: Awaited<ReturnType<typeof createApp>>;
let allowed: string, other: string, guest: string, noPermission: string;
let demoRoleId: unknown;
const endpoint = '/api/v1/demo-recordings';
const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200, 7)]).toString('base64');
const body = (extra = {}) => ({takeId: randomUUID(), word: 'ô tô', mimeType: 'video/webm', durationMs: 3000, video: webm, ...extra});
async function account(email?: string, grant = false) {
  // Guest trial was removed (GCLEAN); build fixtures through normal registration instead.
  const address = email ?? `guest-${randomUUID()}@example.test`;
  const r = await request(app).post('/api/v1/auth/register').send({email: address, password: 'Fixture123!', displayName: 'Demo fixture'}).expect(201);
  const id = r.body.data.user.id;
  if (!email) await User.updateOne({_id: id}, {$set: {isGuest: true}});
  else if (grant) await User.updateOne({_id: id}, {$set: {customRoleId: demoRoleId}});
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
  it('uses the v9 vocabulary without exposing removed words, and can still delete their old takes', async () => {
    const user = await User.findOne({email: 'ban@example.com'});
    const old = await DemoRecording.create({userId: user!._id, word: 'máy điều hòa', driveFileId: 'legacy-word-file', mimeType: 'video/webm', durationMs: 3000, sizeBytes: 204});
    const spy = driveReply({ok: true, id: 'new-word-file', mimeType: 'video/webm', data: webm});
    try {
      const overview = await request(app).get(endpoint).set('Authorization', allowed).expect(200);
      expect(overview.body.data.words).toHaveLength(208);
      expect(overview.body.data.words.slice(-8)).toEqual(['tôi', 'bạn', 'không biết', 'là gì', 'ở đâu', 'mấy giờ', 'ai', 'ngon miệng']);
      for (const word of ['có', 'cho', 'xin', 'cần', 'không cần', 'gọi', 'tìm', 'nói chuyện', 'giới thiệu', 'quen', 'bận', 'ốm', 'cảm thấy', 'cười', 'thời tiết', 'đắt', 'rẻ']) {
        expect(overview.body.data.words).toContain(word);
      }
      expect(overview.body.data.words).not.toContain(old.word);
      expect(overview.body.data.counts[old.word]).toBeUndefined();
      expect(overview.body.data.recent).toEqual([]);
      expect((await DemoRecording.findById(old.id))!.deletedAt).toBeNull();
      await request(app).post(endpoint).set('Authorization', allowed).send(body({word: old.word})).expect(400);
      const saved = await request(app).post(endpoint).set('Authorization', allowed).send(body({word: 'nói chuyện'})).expect(201);
      expect(saved.body.data.counts).toEqual({'nói chuyện': 1});
      await request(app).get(`${endpoint}/samples/1`).query({word: 'nói chuyện'}).set('Authorization', allowed).expect(200);
      const deleted = await request(app).delete(`${endpoint}/${old.id}`).set('Authorization', allowed).expect(200);
      expect(deleted.body.data.counts).toEqual({'nói chuyện': 1});
      expect(JSON.parse(String(spy.mock.calls.at(-1)![1]!.body))).toMatchObject({action: 'trash', id: 'legacy-word-file'});
      expect((await DemoRecording.findById(old.id))!.deletedAt).toBeInstanceOf(Date);
    } finally { await DemoRecording.deleteMany({userId: user!._id}); }
  });
  it('replays a completed take without another Drive save, even after deletion', async () => {
    const spy = driveReply({ok: true, id: 'idempotent-file'});
    const take = body();
    const post = () => request(app).post(endpoint).set('Authorization', allowed).send(take);
    const first = await post().expect(201);
    const second = await post().expect(201);
    expect(second.body.data).toEqual(first.body.data);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await DemoRecording.countDocuments({takeId: take.takeId})).toBe(1);
    await request(app).delete(`${endpoint}/${first.body.data.id}`).set('Authorization', allowed).expect(200);
    const deleted = await post().expect(201);
    expect(deleted.body.data.id).toBe(first.body.data.id);
    expect(deleted.body.data.counts['ô tô']).toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(2); // One save and one trash, never a second save.
    await DemoRecording.deleteMany({takeId: take.takeId});
  });

  it('reserves parallel requests once and hides the in-progress take from reads and delete', async () => {
    let finish!: (value: Response) => void;
    let started!: () => void;
    const inDrive = new Promise<void>(resolve => { started = resolve; });
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      started(); return new Promise(resolve => { finish = resolve; });
    });
    const take = body();
    const post = () => request(app).post(endpoint).set('Authorization', allowed).send(take);
    const competing = [post().then(response => response), post().then(response => response)];
    await inDrive;
    try {
      const pending = await Promise.race(competing);
      expect(pending.status).toBe(409);
      expect(pending.body.error.code).toBe('DEMO_RECORDING_SAVING');
      expect(pending.headers['retry-after']).toBe('2');
      for (let n = 0; n < 21; n++) await post().expect(409);
      const reservation = await DemoRecording.findOne({takeId: take.takeId});
      expect(reservation).not.toBeNull();
      expect(reservation!.driveFileId).toBe('');
      const overview = await request(app).get(endpoint).set('Authorization', allowed).expect(200);
      expect(overview.body.data.counts['ô tô']).toBeUndefined();
      expect(overview.body.data.recent).toEqual([]);
      const takes = await request(app).get(`${endpoint}/takes`).query({word: take.word}).set('Authorization', allowed).expect(200);
      expect(takes.body.data.takes).toEqual([]);
      await request(app).delete(`${endpoint}/${reservation!.id}`).set('Authorization', allowed).expect(404);
      await request(app).get(`${endpoint}/${reservation!.id}/video`).set('Authorization', allowed).expect(404);
    } finally { finish(new Response(JSON.stringify({ok: true, id: 'parallel-file'}))); }
    const responses = await Promise.all(competing);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    const saved = responses.find(response => response.status === 201)!;
    expect(saved.body.data.counts['ô tô']).toBe(1);
    const replay = await post().expect(201);
    expect(replay.body.data.id).toBe(saved.body.data.id);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await DemoRecording.countDocuments({takeId: take.takeId})).toBe(1);
    await DemoRecording.deleteMany({takeId: take.takeId});
  });

  it('releases a failed Drive reservation so the same take can be retried', async () => {
    const spy = driveReply({ok: false});
    const take = body();
    await request(app).post(endpoint).set('Authorization', allowed).send(take).expect(502);
    expect(await DemoRecording.countDocuments({takeId: take.takeId})).toBe(0);
    spy.mockResolvedValue(new Response(JSON.stringify({ok: true, id: 'retry-file'})));
    const retry = await request(app).post(endpoint).set('Authorization', allowed).send(take).expect(201);
    expect(retry.body.data.counts['ô tô']).toBe(1);
    expect(await DemoRecording.countDocuments({takeId: take.takeId})).toBe(1);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls.map(call => JSON.parse(String(call[1]!.body)).name)).toEqual([`${take.takeId}.webm`, `${take.takeId}.webm`]);
    await DemoRecording.deleteMany({takeId: take.takeId});
  });
  it('guards take listing and playback, validates inputs, and isolates owners', async () => {
    const spy = driveReply({ok: true, mimeType: 'video/webm', data: webm, secret: 's3cret'});
    const user = await User.findOne({email: 'ban@example.com'});
    const foreign = await User.findOne({email: 'nogrant@example.com'});
    const own = await DemoRecording.create({userId: user!._id, word: 'ô tô', driveFileId: 'own-video', mimeType: 'video/webm', durationMs: 3000, sizeBytes: 204});
    const another = await DemoRecording.create({userId: foreign!._id, word: 'ô tô', driveFileId: 'other-video', mimeType: 'video/webm', durationMs: 3000, sizeBytes: 204});
    const paths = [`${endpoint}/takes?word=${encodeURIComponent('ô tô')}`, `${endpoint}/${own.id}/video`];
    for (const path of paths) {
      await request(app).get(path).expect(401);
      for (const token of [guest, other, noPermission]) await request(app).get(path).set('Authorization', token).expect(403);
    }
    for (const suffix of ['/takes', '/takes?word=unknown', '/bad/video']) await request(app).get(endpoint + suffix).set('Authorization', allowed).expect(400);
    await request(app).get(`${endpoint}/${another.id}/video`).set('Authorization', allowed).expect(404);
    const list = await request(app).get(paths[0]).set('Authorization', allowed).expect(200);
    expect(list.body.data.takes).toEqual([{id: own.id, createdAt: own.createdAt.toISOString(), durationMs: 3000, sizeBytes: 204}]);
    expect(spy).not.toHaveBeenCalled();
    const video = await request(app).get(paths[1]).set('Authorization', allowed).expect(200);
    expect(video.body).toEqual(Buffer.from(webm, 'base64'));
    expect(video.headers).toMatchObject({'content-type': 'video/webm', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff'});
    expect(JSON.parse(String(spy.mock.calls[0][1]!.body))).toEqual({action: 'get', id: 'own-video', secret: 's3cret'});
    expect(JSON.stringify(list.body) + video.body.toString()).not.toContain('s3cret');
    for (const payload of [{ok: false, secret: 's3cret'}, {ok: true, mimeType: 'text/html', data: webm}, {ok: true, mimeType: 'video/mp4', data: webm}, {ok: true, mimeType: 'video/webm', data: '!'}, {ok: true, mimeType: 'video/webm', data: 'A'.repeat(11184816)}, {ok: true, mimeType: 'video/webm', data: Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64')}]) {
      spy.mockResolvedValue(new Response(JSON.stringify(payload)));
      const failed = await request(app).get(paths[1]).set('Authorization', allowed).expect(502);
      expect(JSON.stringify(failed.body)).not.toContain('s3cret');
    }
    spy.mockResolvedValue(new Response(JSON.stringify({ok: true, mimeType: 'video/mp4', data: Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom')]).toString('base64')})));
    await request(app).get(paths[1]).set('Authorization', allowed).expect('Content-Type', 'video/mp4').expect(200);
    own.deletedAt = new Date(); await own.save();
    await request(app).get(paths[1]).set('Authorization', allowed).expect(404);
    const docs = await DemoRecording.insertMany(Array.from({length: 52}, (_, index) => ({userId: user!._id, word: 'ô tô', driveFileId: `list-${index}`, mimeType: 'video/webm', durationMs: 3000, sizeBytes: index, createdAt: new Date(1700000000000 + index * 1000)})));
    const limited = await request(app).get(paths[0]).set('Authorization', allowed).expect(200);
    expect(limited.body.data.takes).toHaveLength(50);
    expect(limited.body.data.takes.map((row: {sizeBytes: number}) => row.sizeBytes)).toEqual(Array.from({length: 50}, (_, i) => 51 - i));
    await DemoRecording.deleteMany({_id: {$in: docs.map(doc => doc._id)}});
    await DemoRecording.deleteMany({_id: {$in: [own._id, another._id]}});
  });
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
    expect(ok.body.data.words).toHaveLength(208);
    expect(ok.body.data.configured).toBe(true);
    expect(ok.body.data.person).toBe('Thành Danh');
  });

  it('validates the video before contacting Drive', async () => {
    const fetchSpy = driveReply({ok: true, id: 'x'});
    for (const bad of [{takeId: undefined}, {takeId: 'invalid'}, {word: 'không có'}, {mimeType: 'video/avi'}, {durationMs: 100}, {video: 'not base64!'}, {userId: 'x'},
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
