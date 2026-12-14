import {afterAll, beforeAll, expect, it} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {ensureRealtimeCollections, realtimeBus} from '../src/services/realtime-bus.service';
import mongoose from 'mongoose';

let app: Awaited<ReturnType<typeof createApp>>, token: string, other: string, collectionId: string;
const code = 'a'.repeat(32), base = '/api/v1/presentations';
const auth = () => ({Authorization: `Bearer ${token}`});
beforeAll(async () => {
  await connectDatabase(); await ensureRealtimeCollections(); await realtimeBus.start(); app = await createApp();
  const actor = (await legacyGuestResponse()).body.data;
  const stranger = (await legacyGuestResponse()).body.data;
  token = actor.tokens.accessToken; other = stranger.tokens.accessToken;
  await User.updateMany({_id: {$in: [actor.user.id, stranger.user.id]}}, {$set: {isGuest: false}});
  await TeacherApplication.create({userId: actor.user.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  collectionId = String((await SignCollection.create({userId: actor.user.id, name: 'Shared lesson', shareToken: code}))._id);
});
afterAll(async () => {await realtimeBus.stop(); await disconnectDatabase();});

it('requires an approved teacher and an owned shared collection, with strict read-only public capabilities', async () => {
  const body = {collectionId, position: 1, hidden: true, quiz: true};
  await request(app).post(base).send(body).expect(401);
  await request(app).post(base).set('Authorization', `Bearer ${other}`).send(body).expect(403);
  await request(app).post(base).set(auth()).send({...body, collectionId: new mongoose.Types.ObjectId()}).expect(404);
  await request(app).post(base).set(auth()).send({...body, position: 0}).expect(400);
  await request(app).post(base).set(auth()).send({...body, userId: 'spoofed'}).expect(400);
  const privateCollection = await SignCollection.create({userId: (await SignCollection.findById(collectionId))!.userId, name: 'Private lesson'});
  await request(app).post(base).set(auth()).send({...body, collectionId: String(privateCollection._id)}).expect(404);
  await request(app).post(`/api/v1/shared-collections/${code}/presentations/${'b'.repeat(32)}/events`).send({position: 2}).expect(404);
});

it('streams only safe state, follows teacher changes, ends on delete and rejects expired or mismatched sessions', async () => {
  const session = (await request(app).post(base).set(auth()).send({collectionId, position: 1, hidden: true, quiz: false}).expect(201)).body.data;
  expect(session.id).toMatch(/^[a-f0-9]{32}$/);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  const path = `/api/v1/shared-collections/${code}/presentations/${session.id}/events`;
  const controller = new AbortController();
  try {
    await request(app).get(path.replace(code, 'c'.repeat(32))).expect(404);
    await request(app).get(path + '?token=forbidden').expect(400);
    const response = await fetch(origin + path, {signal: controller.signal});
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const reader = response.body!.getReader(), decoder = new TextDecoder();
    let text = decoder.decode((await reader.read()).value);
    expect(text).not.toContain('"position"'); expect(text).toContain('"hidden":true');
    for (const privateField of ['userId', 'collectionId', 'displayName', 'organisation']) expect(text).not.toContain(privateField);
    await request(app).patch(`${base}/${session.id}`).set('Authorization', `Bearer ${other}`).send({position: 2, hidden: false}).expect(403);
    await request(app).patch(`${base}/${session.id}`).set(auth()).send({position: 2, hidden: false}).expect(200);
    text = decoder.decode((await reader.read()).value);
    expect(text).toContain('"position":2'); expect(text).toContain('"hidden":false');
    await request(app).delete(`${base}/${session.id}`).set(auth()).expect(204);
    expect(decoder.decode((await reader.read()).value)).toContain('event: ended');
    await request(app).get(path).expect(404);
    const stale = (await request(app).post(base).set(auth()).send({collectionId, position: 1, hidden: false, quiz: false})).body.data;
    await mongoose.connection.db!.collection('presentation_sessions').updateOne({id: stale.id}, {$set: {expiresAt: new Date(0)}});
    await request(app).get(path.replace(session.id, stale.id)).expect(404);
  } finally {controller.abort(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));}
}, 15000);

it('rate limits anonymous SSE attempts, including invalid capabilities', async () => {
  const responses = await Promise.all(Array.from({length: 121}, () => request(app).get('/api/v1/shared-collections/bad/presentations/bad/events')));
  expect(responses.some(response => response.status === 429 && Number(response.headers['retry-after']) > 0)).toBe(true);
  expect(responses.every(response => response.status === 400 || response.status === 429)).toBe(true);
});

it('denies another approved teacher create, update and delete access to an owned session', async () => {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false}});
  await TeacherApplication.create({userId: actor.user.id, displayName: 'Second teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const second = {Authorization: `Bearer ${actor.tokens.accessToken}`};
  const body = {collectionId, position: 1, hidden: false, quiz: false};
  const session = (await request(app).post(base).set(auth()).send(body).expect(201)).body.data;
  await request(app).post(base).set(second).send(body).expect(404);
  await request(app).patch(`${base}/${session.id}`).set(second).send({position: 2, hidden: false}).expect(404);
  await request(app).delete(`${base}/${session.id}`).set(second).expect(404);
  await request(app).patch(`${base}/${session.id}`).set(auth()).send({position: 2, hidden: false}).expect(200);
  await request(app).delete(`${base}/${session.id}`).set(auth()).expect(204);
});
