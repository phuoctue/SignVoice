import {randomBytes} from 'node:crypto';
import {presentationQuestion} from './presentation-question.service';
import mongoose, {Types} from 'mongoose';
import {Response} from 'express';
import {AppError} from '../common/errors/AppError';
import {sharedCollection} from './sign-collection.service';
import {SignCollection} from '../models/SignCollection.model';
import {realtimeBus} from './realtime-bus.service';
import {teachingCollection} from './collection-teaching.service';
import {userTransaction} from './user-data.service';
import {Classroom, ClassMembership} from '../models/Class.model';
import {loadClassForTeacher, classMissing, eligibleClassMembers} from './class-access.service';
import {classConsentVersion} from './class-policy';
import {publishRealtime} from './realtime.service';

type Session = {secret?: string; question?: Awaited<ReturnType<typeof presentationQuestion>>; id: string; userId: string; collectionId: string; code: string; position: number; hidden: boolean;
  quiz: boolean; version: number; expiresAt: Date; deadline: Date; ended: boolean; classId?: string; studentPath?: string};
export type PresentationState = Pick<Session, 'position' | 'hidden' | 'quiz'>;
const sessions = () => mongoose.connection.db!.collection<Session>('presentation_sessions');
const missing = () => new AppError('Phiên cùng xem đã kết thúc hoặc không còn hiệu lực.', 404, 'PRESENTATION_NOT_FOUND');
const publicState = (row: Session) => ({...(!row.quiz && !row.hidden ? {position: row.position} : {}), hidden: row.hidden, quiz: row.quiz, version: row.version, question: row.question});
const live = () => ({ended: false, expiresAt: {$gt: new Date()}, deadline: {$gt: new Date()}});
const scope = (id: string) => `presentation:${id}`;
const signal = async (id: string) => {await realtimeBus.publish(scope(id), 'position').catch(() => console.warn('Presentation publication unavailable'));};
// Background tabs can throttle/freeze timers; retain a bounded grace without extending the four-hour deadline.
const inactivityMs = 30 * 60000;

export async function createPresentation(userId: Types.ObjectId, collectionId: string, state: PresentationState) {
  collectionId = new Types.ObjectId(collectionId).toHexString();
  return userTransaction(userId, async session => {
    const owner = await teachingCollection(userId, collectionId, session);
    if (!owner?.shareToken) throw missing();
    await sharedCollection(owner.shareToken, session);
    // Serialize admission with owner revoke/unshare so a late start cannot survive revocation.
    await SignCollection.updateOne({_id: owner._id}, {$inc: {moderationVersion: 1}}, {session});
    const row: Session = {id: randomBytes(16).toString('hex'), secret: randomBytes(32).toString('hex'), userId: String(userId), collectionId: String(owner._id), code: owner.shareToken,
      ...state, version: 1, expiresAt: new Date(Date.now() + inactivityMs), deadline: new Date(Date.now() + 4 * 3600000), ended: false};
    await sessions().insertOne(row, {session});
    row.question = await presentationQuestion(row);
    return {id: row.id, ...publicState(row)};
  });
}

export async function updatePresentation(userId: Types.ObjectId, id: string, state?: Pick<PresentationState, 'position' | 'hidden'>) {
  const current = await sessions().findOne({id, userId: String(userId), ...live()});
  if (!current) throw missing();
  if (state) {
    try {await teachingCollection(userId, current.collectionId);} catch (error) {
      if (error instanceof AppError && error.statusCode === 404) throw missing();
      throw error;
    }
    await sharedCollection(current.code);
    const row = await sessions().findOneAndUpdate({id, userId: String(userId), ...live()}, {
      $set: {...state, expiresAt: new Date(Math.min(Date.now() + inactivityMs, +current.deadline))}, $inc: {version: 1},
    }, {returnDocument: 'after'});
    if (!row) throw missing();
    row.question = await presentationQuestion(row);
    await signal(id); return publicState(row);
  }
  await sessions().updateOne({id, userId: String(userId)}, {$set: {ended: true, expiresAt: new Date()}});
  await signal(id); return undefined;
}

async function readSession(code: string, id: string, includeQuestion = true) {
  const row = await sessions().findOne({id, code, ...live()});
  if (!row) throw missing();
  try {
    const shared = await teachingCollection(new Types.ObjectId(row.userId), row.collectionId);
    if (shared.shareToken !== code || shared.moderationState === 'BLOCKED') throw missing();
    if (includeQuestion) row.question = await presentationQuestion(row, shared);
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) throw missing();
    throw error;
  }
  return row;
}

export async function shareClassPresentation(userId: Types.ObjectId, classId: string, sessionId: string, studentPath: string) {
  classId = new Types.ObjectId(classId).toHexString();
  const result = await userTransaction(userId, async transaction => {
    await loadClassForTeacher(classId, userId, transaction, true);
    const row = await sessions().findOne({id: sessionId, userId: String(userId), ...live()}, {session: transaction});
    if (!row) throw missing();
    await teachingCollection(userId, row.collectionId, transaction);
    await sharedCollection(row.code, transaction);
    const url = new URL(studentPath, 'https://signvoice.invalid');
    const allowed = new Set(['follow', 'sign', 'mode', 'session', 'choices', 'order', 'masks']);
    if (!/^\/(?:en\/)?bo-suu-tap\/chia-se\/[a-f0-9]{32}$/.test(url.pathname) || !url.pathname.endsWith(`/${row.code}`) ||
      url.origin !== 'https://signvoice.invalid' || url.hash || url.searchParams.get('session') !== row.id || url.searchParams.get('follow') !== '1' ||
      [...url.searchParams.keys()].some(key => !allowed.has(key) || url.searchParams.getAll(key).length !== 1) ||
      (url.searchParams.has('sign') && !/^(?:[1-9]\d?|1\d\d|200)$/.test(url.searchParams.get('sign')!)) ||
      (url.searchParams.has('mode') && url.searchParams.get('mode') !== 'quiz') ||
      (url.searchParams.has('choices') && url.searchParams.get('choices') !== '4') ||
      (url.searchParams.has('order') && !/^[a-zA-Z0-9-]{1,64}$/.test(url.searchParams.get('order')!)) ||
      (url.searchParams.has('masks') && !/^[a-f0-9]{24}:[tbn](?:,[a-f0-9]{24}:[tbn]){0,199}$/.test(url.searchParams.get('masks')!))) {
      throw new AppError('Liên kết trình chiếu không hợp lệ.', 422, 'VALIDATION_ERROR');
    }
    // Serialize publication with class archive/removal operations.
    if (row.quiz) for (const key of ['sign', 'order', 'masks']) url.searchParams.delete(key);
    await Classroom.updateOne({_id: classId, status: 'ACTIVE'}, {$set: {updatedAt: new Date()}}, {session: transaction});
    await sessions().updateOne({id: row.id, userId: String(userId), ...live()}, {$set: {classId, studentPath: url.pathname + url.search}}, {session: transaction});
    return {shared: true};
  });
  for (const member of await eligibleClassMembers(new Types.ObjectId(classId), 'ACTIVE')) publishRealtime(String(member.userId), 'classroom');
  return result;
}

export async function classPresentation(userId: Types.ObjectId, classId: string) {
  classId = new Types.ObjectId(classId).toHexString();
  const classroom = await Classroom.findOne({_id: classId, status: 'ACTIVE'});
  if (!classroom) throw classMissing();
  const member = await ClassMembership.findOne({classId, userId, state: 'ACTIVE'});
  if (!member || (member.role !== 'TEACHER' && (member.role !== 'STUDENT' || member.consentVersion !== classConsentVersion || !member.consentAt || !member.eligibilityConfirmedAt))) throw classMissing();
  await loadClassForTeacher(classId, classroom.ownerUserId);
  const rows = await sessions().find({classId, userId: String(classroom.ownerUserId), ...live()}).sort({deadline: -1}).limit(1).toArray();
  const row = rows[0];
  if (!row?.studentPath) return {studentPath: null};
  try {await readSession(row.code, row.id, false); await sharedCollection(row.code);}
  catch (error) {if (error instanceof AppError && [403, 404, 410].includes(error.statusCode)) return {studentPath: null}; throw error;}
  return {studentPath: row.studentPath};
}

export async function classPresentationPaths(classes: {classId: string; userId: string}[]) {
  const paths = new Map<string, string>();
  if (!classes.length) return paths;
  const rows = await sessions().aggregate<Session>([{$match: {$or: classes.map(({classId, userId}) => ({classId, userId})), ...live()}}, {$sort: {deadline: -1}},
    {$group: {_id: '$classId', row: {$first: '$$ROOT'}}}, {$replaceRoot: {newRoot: '$row'}}, {$limit: 60}]).toArray();
  for (const row of rows) {
    if (!row.classId || !row.studentPath || paths.has(row.classId)) continue;
    try {await loadClassForTeacher(row.classId, new Types.ObjectId(row.userId)); await readSession(row.code, row.id, false); await sharedCollection(row.code); paths.set(row.classId, row.studentPath);}
    catch (error) {if (!(error instanceof AppError && [403, 404, 410].includes(error.statusCode))) throw error;}
  }
  return paths;
}

const connections = new Set<Response>();
const byIp = new Map<string, number>(), bySession = new Map<string, number>();
// A NAT can serve a classroom; 60/IP and 120/session bound abuse but large shared-NAT schools may need separate egress.
const maxPerIp = 60, maxPerSession = 120, maxConnections = 1000;
const groups = new Map<string, ReturnType<typeof createGroup>>();
let draining = false;
export function closePresentationStreams() {draining = true; for (const res of connections) res.end();}

function write(res: Response, frame: string) {
  try {if (!res.destroyed && !res.writableEnded && !res.write(frame)) res.end();}
  catch {res.end();}
}
const frame = (row: Session) => `event: position\ndata: ${JSON.stringify(publicState(row))}\n\n`;

/** One read in flight, cache, subscription and validation clock per local session, including concurrent opens. */
function createGroup(code: string, id: string) {
  const clients = new Map<Response, number>();
  let row: Session | undefined, pending: Promise<void> | undefined, dirty = false, stopped = false, failures = 0;
  let retry: NodeJS.Timeout | undefined;
  const stop = () => {
    stopped = true; clearInterval(heartbeat); clearInterval(validation); clearTimeout(retry); unsubscribe();
    if (groups.get(id) === group) groups.delete(id);
  };
  const finish = () => {
    stop();
    for (const res of clients.keys()) {write(res, 'event: ended\ndata: {}\n\n'); res.end();}
  };
  const refresh = (invalidated = false): Promise<void> => {
    if (stopped) return Promise.reject(missing());
    if (pending) {dirty ||= invalidated; return pending;}
    if (retry) return Promise.resolve();
    dirty = false;
    pending = (async () => {
      try {
        const current = await readSession(code, id);
        if (stopped) return;
        row = current; failures = 0;
        for (const [res, version] of clients) if (row.version > version) {clients.set(res, row.version); write(res, frame(row));}
      } catch (error) {
        if (error instanceof AppError && error.code === 'PRESENTATION_NOT_FOUND') finish();
        else if (!stopped) {
          retry = setTimeout(() => {retry = undefined; void refresh().catch(() => undefined);}, Math.min(20000, 1000 * 2 ** Math.min(failures++, 5)));
          retry.unref();
        }
        throw error;
      } finally {
        pending = undefined;
        if (dirty && !stopped && !retry) {dirty = false; void refresh().catch(() => undefined);}
      }
    })();
    return pending;
  };
  // Subscribe before the initial read so a concurrent teacher move triggers a subsequent read.
  const unsubscribe = realtimeBus.subscribe(scope(id), () => {void refresh(true).catch(() => undefined);});
  const heartbeat = setInterval(() => {
    if (row && (+row.expiresAt <= Date.now() || +row.deadline <= Date.now())) {finish(); return;}
    for (const res of clients.keys()) write(res, ': heartbeat\n\n');
  }, 15000); heartbeat.unref();
  // Revocation/account checks are shared, independent of transport heartbeats and listener count.
  const validation = setInterval(() => {void refresh().catch(() => undefined);}, 20000); validation.unref();
  const group = {code, clients, refs: 0, stop, refresh, get row() {return row;}, get stopped() {return stopped;}};
  return group;
}

export async function openPresentation(code: string, id: string, ip: string, res: Response) {
  if (draining) {res.status(503).set('Retry-After', '30').end(); return;}
  if ((byIp.get(ip) ?? 0) >= maxPerIp || (bySession.get(id) ?? 0) >= maxPerSession || connections.size >= maxConnections) {
    throw new AppError('Đã mở quá nhiều kết nối cùng xem.', 429, 'PRESENTATION_LIMIT');
  }
  let group = groups.get(id);
  if (group && group.code !== code) throw missing();
  if (!group) {group = createGroup(code, id); groups.set(id, group);}
  const current = group;
  // Reserve before awaiting DB: parallel opens must count toward all admission limits.
  current.refs++; connections.add(res); byIp.set(ip, (byIp.get(ip) ?? 0) + 1); bySession.set(id, (bySession.get(id) ?? 0) + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true; current.clients.delete(res); connections.delete(res);
    for (const [map, key] of [[byIp, ip], [bySession, id]] as const) {
      const remaining = (map.get(key) ?? 1) - 1;
      if (remaining) map.set(key, remaining); else map.delete(key);
    }
    if (!--current.refs) current.stop();
  };
  res.once('close', release);
  try {
    if (!current.row) await current.refresh();
    if (res.destroyed || res.writableEnded || draining) {release(); return;}
    const row = current.row;
    if (!row || current.stopped || +row.expiresAt <= Date.now() || +row.deadline <= Date.now()) throw missing();
    res.status(200).set({'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no', 'Referrer-Policy': 'no-referrer'});
    res.flushHeaders(); current.clients.set(res, row.version); write(res, frame(row));
  } catch (error) {release(); throw error;}
}
