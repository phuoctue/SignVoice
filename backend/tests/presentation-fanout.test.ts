import {afterAll, afterEach, beforeAll, expect, it, vi} from 'vitest';
import {EventEmitter} from 'node:events';
import type {Response} from 'express';
import mongoose, {mongo, Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {createPresentation, openPresentation, updatePresentation} from '../src/services/presentation-live.service';
import {ensureRealtimeCollections, realtimeBus} from '../src/services/realtime-bus.service';
import {legacyGuestResponse} from './guest-fixture';

let owner: Types.ObjectId, collectionId: string;
const code = 'e'.repeat(32), responses: Response[] = [];
const state = {position: 1, hidden: false, quiz: false};
beforeAll(async () => {
  await connectDatabase(); await ensureRealtimeCollections();
  const actor = (await legacyGuestResponse()).body.data;
  owner = new Types.ObjectId(actor.user.id);
  await User.updateOne({_id: owner}, {$set: {isGuest: false}});
  await TeacherApplication.create({userId: owner, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  collectionId = String((await SignCollection.create({userId: owner, name: 'Fanout', shareToken: code}))._id);
});
afterEach(() => {for (const res of responses.splice(0)) res.end(); vi.restoreAllMocks();});
afterAll(disconnectDatabase);
function response() {
  const res = Object.assign(new EventEmitter(), {destroyed: false, writableEnded: false,
    status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), flushHeaders: vi.fn(), write: vi.fn(() => true),
    end: vi.fn(function(this: {writableEnded: boolean; emit: (event: string) => void}) {this.writableEnded = true; this.emit('close');})});
  responses.push(res as unknown as Response); return res as unknown as Response;
}
function intervals() {
  const callbacks = new Map<number, (() => void)[]>(), original = globalThis.setInterval;
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((callback: () => void, ms: number, ...args: unknown[]) => {
    callbacks.set(ms, [...callbacks.get(ms) ?? [], callback]); return original(callback, ms, ...args);
  }) as typeof setInterval);
  return (ms: number) => {for (const callback of callbacks.get(ms) ?? []) callback();};
}
const frames = (res: Response) => vi.mocked(res.write).mock.calls.map(call => String(call[0])).join('');

it('bounds DB reads by sessions for 100 concurrent listeners, moves, heartbeats and shared revalidation', async () => {
  const ids = await Promise.all([1, 2].map(() => createPresentation(owner, collectionId, state)));
  const tick = intervals(), read = vi.spyOn(mongo.Collection.prototype, 'findOne');
  const clients = Array.from({length: 100}, () => response());
  await Promise.all(clients.map((res, index) => openPresentation(code, ids[index % 2].id, `ip-${index}`, res)));
  // Each refresh verifies session, collection, owner, presenter and teacher approval once, independent of audience size.
  expect(read.mock.calls.length).toBeLessThanOrEqual(10);
  expect(clients.every(res => frames(res).includes('"position":1'))).toBe(true);
  read.mockClear(); tick(15000);
  expect(clients.every(res => frames(res).includes(': heartbeat'))).toBe(true);
  expect(read).not.toHaveBeenCalled();
  await mongoose.connection.db!.collection('presentation_sessions').updateMany({id: {$in: ids.map(row => row.id)}}, {$set: {position: 2}, $inc: {version: 1}});
  for (const row of ids) await realtimeBus.publish(`presentation:${row.id}`, 'position');
  await vi.waitFor(() => expect(clients.every(res => frames(res).includes('"position":2'))).toBe(true));
  expect(read.mock.calls.length).toBeLessThanOrEqual(10);
  await mongoose.connection.db!.collection('presentation_sessions').updateMany({id: {$in: ids.map(row => row.id)}}, {$set: {position: 3}, $inc: {version: 1}});
  read.mockClear(); tick(20000);
  await vi.waitFor(() => expect(clients.every(res => frames(res).includes('"position":3'))).toBe(true));
  expect(read.mock.calls.length).toBeLessThanOrEqual(10);
  expect(clients.every(res => !res.writableEnded)).toBe(true);
});

it('keeps transient failures live, backs off and recovers the latest position', async () => {
  const session = await createPresentation(owner, collectionId, state), res = response();
  await openPresentation(code, session.id, 'retry', res);
  const read = vi.spyOn(mongo.Collection.prototype, 'findOne').mockRejectedValueOnce(new Error('pool timeout'));
  await realtimeBus.publish(`presentation:${session.id}`, 'position');
  await vi.waitFor(() => expect(read).toHaveBeenCalled());
  expect(res.writableEnded).toBe(false); expect(frames(res)).not.toContain('event: ended');
  for (let index = 0; index < 10; index++) await realtimeBus.publish(`presentation:${session.id}`, 'position');
  expect(read).toHaveBeenCalledTimes(1);
  await mongoose.connection.db!.collection('presentation_sessions').updateOne({id: session.id}, {$set: {position: 3}, $inc: {version: 1}});
  await vi.waitFor(() => expect(frames(res)).toContain('"position":3'), {timeout: 4000});
  expect(res.writableEnded).toBe(false);
});

it.each(['revoke', 'rotate', 'suspend'])('stops all cached streams on %s at shared revalidation', async reason => {
  const session = await createPresentation(owner, collectionId, state), tick = intervals();
  const clients = [response(), response()];
  try {
    await Promise.all(clients.map((res, index) => openPresentation(code, session.id, `revoke-${index}`, res)));
    if (reason === 'suspend') await User.updateOne({_id: owner}, {$set: {status: 'SUSPENDED'}});
    else await SignCollection.updateOne({_id: collectionId}, reason === 'revoke' ? {$unset: {shareToken: 1}} : {$set: {shareToken: 'f'.repeat(32)}});
    tick(20000);
    await vi.waitFor(() => expect(clients.every(res => res.writableEnded && frames(res).includes('event: ended'))).toBe(true));
  } finally {await SignCollection.updateOne({_id: collectionId}, {$set: {shareToken: code}}); await User.updateOne({_id: owner}, {$set: {status: 'ACTIVE'}});}
});

it('enforces IP/session caps before DB work and releases reservations on close', async () => {
  const session = await createPresentation(owner, collectionId, state);
  const clients = Array.from({length: 60}, () => response());
  await Promise.all(clients.map(res => openPresentation(code, session.id, 'school-nat', res)));
  const read = vi.spyOn(mongo.Collection.prototype, 'findOne');
  await expect(openPresentation(code, session.id, 'school-nat', response())).rejects.toMatchObject({code: 'PRESENTATION_LIMIT'});
  expect(read).not.toHaveBeenCalled();
  clients[0].end(); await openPresentation(code, session.id, 'school-nat', response());
  await Promise.all(Array.from({length: 60}, (_, index) => openPresentation(code, session.id, `other-${index}`, response())));
  await expect(openPresentation(code, session.id, 'overflow', response())).rejects.toMatchObject({code: 'PRESENTATION_LIMIT'});
});

it('renews after a hidden-tab pause longer than two minutes but never beyond the four-hour deadline', async () => {
  const session = await createPresentation(owner, collectionId, state), now = Date.now(), tick = intervals(), res = response();
  vi.useFakeTimers({toFake: ['Date']}); vi.setSystemTime(now + 3 * 60000);
  try {
    await expect(updatePresentation(owner, session.id, {position: 2, hidden: false})).resolves.toMatchObject({position: 2});
    await openPresentation(code, session.id, 'deadline-live', res);
    vi.setSystemTime(now + 4 * 3600000);
    tick(15000);
    expect(res.writableEnded).toBe(true); expect(frames(res)).toContain('event: ended');
    // Keep inactivity valid to prove the absolute deadline itself rejects renewals and reads.
    await mongoose.connection.db!.collection('presentation_sessions').updateOne({id: session.id}, {$set: {expiresAt: new Date(now + 5 * 3600000)}});
    await expect(updatePresentation(owner, session.id, {position: 3, hidden: false})).rejects.toMatchObject({code: 'PRESENTATION_NOT_FOUND'});
    await expect(openPresentation(code, session.id, 'deadline', response())).rejects.toMatchObject({code: 'PRESENTATION_NOT_FOUND'});
  } finally {vi.useRealTimers();}
});

it('isolates a broken socket and rejects a mismatched share code even with a warm session cache', async () => {
  const session = await createPresentation(owner, collectionId, state), broken = response(), healthy = response();
  await openPresentation(code, session.id, 'broken', broken);
  await openPresentation(code, session.id, 'healthy', healthy);
  await expect(openPresentation('f'.repeat(32), session.id, 'wrong-code', response())).rejects.toMatchObject({code: 'PRESENTATION_NOT_FOUND'});
  vi.mocked(broken.write).mockImplementationOnce(() => {throw new Error('socket failed');});
  await updatePresentation(owner, session.id, {position: 4, hidden: false});
  await vi.waitFor(() => expect(frames(healthy)).toContain('"position":4'));
  expect(broken.writableEnded).toBe(true); expect(healthy.writableEnded).toBe(false);
});
