import {Response} from 'express';
import {authClock} from './auth-clock';
import {realtimeBus} from './realtime-bus.service';

export type RealtimeEvent = 'notification' | 'teacher-application' | 'teacher-review' | 'collection-teaching' | 'classroom' | 'appearance';
type Connection = {res: Response; reviewer: boolean};
const connections = new Map<string, Set<Connection>>();
let draining = false;
export function closeRealtime() {
  draining = true;
  for (const group of connections.values()) for (const connection of group) connection.res.end();
}
export function publishRealtime(userId: string, event: RealtimeEvent) {
  void realtimeBus.publish(`user:${userId}`, event).catch(() => console.warn('Realtime publication unavailable'));
}
export function publishTeacherReview() {
  void realtimeBus.publish('reviewers', 'teacher-review').catch(() => console.warn('Realtime publication unavailable'));
}
export function publishAppearance() {
  void realtimeBus.publish('appearance', 'appearance').catch(() => console.warn('Realtime publication unavailable'));
}
function send(res: Response, event: RealtimeEvent) {
  if (!res.destroyed && !res.writableEnded && !res.write(`event: ${event}\ndata: {}\n\n`)) res.end();
}
export function openRealtime(userId: string, reviewer: boolean, res: Response, revalidate: () => Promise<boolean | null>, expiresAt: number) {
  if (draining) {res.status(503).set('Retry-After', '30').end(); return;}
  const group = connections.get(userId) ?? new Set<Connection>();
  if (group.size >= 3) {
    res.status(429).set('Retry-After', '30').json({success: false, error: {code: 'REALTIME_LIMIT', message: 'Đã mở quá nhiều kết nối cập nhật.'}});
    return;
  }
  const connection = {res, reviewer};
  const stopUser = realtimeBus.subscribe(`user:${userId}`, event => {
    if (event === 'notification' || event === 'teacher-application' || event === 'collection-teaching' || event === 'classroom') send(res, event);
  });
  const stopReview = realtimeBus.subscribe('reviewers', () => {if (connection.reviewer) send(res, 'teacher-review');});
  const stopAppearance = realtimeBus.subscribe('appearance', () => send(res, 'appearance'));
  group.add(connection); connections.set(userId, group);
  res.status(200).set({'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform',
    'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'});
  res.flushHeaders(); res.write(': connected\n\n');
  const expiry = setTimeout(() => res.end(), Math.max(0, expiresAt - +authClock.now()));
  expiry.unref();
  let checking = false;
  let checkedAt = +authClock.now();
  const heartbeat = setInterval(() => {
    if (res.destroyed || res.writableEnded || +authClock.now() >= expiresAt) {res.end(); return;}
    if (+authClock.now() - checkedAt < 60000) {
      if (!res.write(': heartbeat\n\n')) res.end();
      return;
    }
    if (checking) return;
    checking = true;
    void revalidate().then(current => {
      if (res.destroyed || res.writableEnded) return;
      if (current === null) {res.end(); return;}
      checkedAt = +authClock.now();
      connection.reviewer = current;
      if (!res.destroyed && !res.writableEnded && !res.write(': heartbeat\n\n')) res.end();
    }).catch(() => res.end()).finally(() => {checking = false;});
  }, 20000);
  heartbeat.unref();
  res.once('close', () => {
    stopUser(); stopReview(); stopAppearance();
    clearInterval(heartbeat); clearTimeout(expiry); group.delete(connection);
    if (!group.size) connections.delete(userId);
  });
}
