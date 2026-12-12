import {randomBytes} from 'node:crypto';
import mongoose, {Types} from 'mongoose';
import {Response} from 'express';
import {AppError} from '../common/errors/AppError';
import {sharedCollection} from './sign-collection.service';
import {SignCollection} from '../models/SignCollection.model';
import {realtimeBus} from './realtime-bus.service';

type Session = {id: string; userId: string; collectionId: string; code: string; position: number; hidden: boolean;
  quiz: boolean; version: number; expiresAt: Date; deadline: Date; ended: boolean};
export type PresentationState = Pick<Session, 'position' | 'hidden' | 'quiz'>;
const sessions = () => mongoose.connection.db!.collection<Session>('presentation_sessions');
const missing = () => new AppError('Phiên cùng xem đã kết thúc hoặc không còn hiệu lực.', 404, 'PRESENTATION_NOT_FOUND');
const publicState = (row: Session) => ({position: row.position, hidden: row.hidden, quiz: row.quiz, version: row.version});
const live = () => ({ended: false, expiresAt: {$gt: new Date()}, deadline: {$gt: new Date()}});
const scope = (id: string) => `presentation:${id}`;
const signal = async (id: string) => {await realtimeBus.publish(scope(id), 'position').catch(() => console.warn('Presentation publication unavailable'));};

export async function createPresentation(userId: Types.ObjectId, collectionId: string, state: PresentationState) {
  const owner = await SignCollection.findOne({_id: collectionId, userId}).select('+shareToken').lean();
  if (!owner?.shareToken) throw missing();
  const shared = await sharedCollection(owner.shareToken);
  if (String(shared.userId) !== String(userId)) throw missing();
  const row: Session = {id: randomBytes(16).toString('hex'), userId: String(userId), collectionId, code: owner.shareToken,
    ...state, version: 1, expiresAt: new Date(Date.now() + 120000), deadline: new Date(Date.now() + 4 * 3600000), ended: false};
  await sessions().insertOne(row);
  return {id: row.id, ...publicState(row)};
}

export async function updatePresentation(userId: Types.ObjectId, id: string, state?: Pick<PresentationState, 'position' | 'hidden'>) {
  const current = await sessions().findOne({id, userId: String(userId), ...live()});
  if (!current) throw missing();
  if (state) {
    await sharedCollection(current.code);
    const row = await sessions().findOneAndUpdate({id, userId: String(userId), ...live()}, {
      $set: {...state, expiresAt: new Date(Math.min(Date.now() + 120000, +current.deadline))}, $inc: {version: 1},
    }, {returnDocument: 'after'});
    if (!row) throw missing();
    await signal(id); return publicState(row);
  }
  await sessions().updateOne({id, userId: String(userId)}, {$set: {ended: true, expiresAt: new Date()}});
  await signal(id); return undefined;
}

async function readSession(code: string, id: string) {
  const row = await sessions().findOne({id, code, ...live()});
  if (!row) throw missing();
  const shared = await sharedCollection(code);
  if (String(shared._id) !== row.collectionId) throw missing();
  return row;
}

const connections = new Set<Response>();
const byIp = new Map<string, number>(), bySession = new Map<string, number>();
let draining = false;
export function closePresentationStreams() {draining = true; for (const res of connections) res.end();}

export async function openPresentation(code: string, id: string, ip: string, res: Response) {
  if (draining) {res.status(503).set('Retry-After', '30').end(); return;}
  if ((byIp.get(ip) ?? 0) >= 200 || (bySession.get(id) ?? 0) >= 500 || connections.size >= 2000) {
    throw new AppError('Đã mở quá nhiều kết nối cùng xem.', 429, 'PRESENTATION_LIMIT');
  }
  await readSession(code, id);
  if (res.destroyed || res.writableEnded) return;
  if (draining || (byIp.get(ip) ?? 0) >= 200 || (bySession.get(id) ?? 0) >= 500 || connections.size >= 2000) {
    throw new AppError('Đã mở quá nhiều kết nối cùng xem.', 429, 'PRESENTATION_LIMIT');
  }
  connections.add(res); byIp.set(ip, (byIp.get(ip) ?? 0) + 1); bySession.set(id, (bySession.get(id) ?? 0) + 1);
  res.status(200).set({'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform',
    'Connection': 'keep-alive', 'X-Accel-Buffering': 'no', 'Referrer-Policy': 'no-referrer'});
  res.flushHeaders();
  let running = false, dirty = false, version = 0;
  const write = (event: string, data: object) => {
    if (!res.destroyed && !res.writableEnded && !res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) res.end();
  };
  async function refresh() {
    if (res.destroyed || res.writableEnded) return;
    if (running) {dirty = true; return;}
    running = true;
    try {
      const row = await readSession(code, id);
      if (row.version > version) {version = row.version; write('position', publicState(row));}
      else if (!res.destroyed && !res.writableEnded && !res.write(': heartbeat\n\n')) res.end();
    } catch {write('ended', {}); res.end();}
    finally {running = false; if (dirty) {dirty = false; void refresh();}}
  }
  const unsubscribe = realtimeBus.subscribe(scope(id), () => {void refresh();});
  const heartbeat = setInterval(() => {void refresh();}, 20000); heartbeat.unref();
  res.once('close', () => {
    clearInterval(heartbeat); unsubscribe(); connections.delete(res);
    for (const [map, key] of [[byIp, ip], [bySession, id]] as const) {
      const remaining = (map.get(key) ?? 1) - 1;
      if (remaining) map.set(key, remaining); else map.delete(key);
    }
  });
  // Subscribe before reading the initial state so a concurrent teacher move cannot be missed.
  await refresh();
}
