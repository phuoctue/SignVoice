import mongoose, {Connection, mongo} from 'mongoose';

type EventRow = {_id: mongo.ObjectId; scope: string; event: string; createdAt: Date};
type Listener = (event: string) => void;

export async function ensureRealtimeCollections(connection = mongoose.connection) {
  for (const name of ['realtime_events', 'presentation_sessions']) {
    try {await connection.db!.createCollection(name);} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
  }
  await connection.db!.collection('realtime_events').createIndex({createdAt: 1}, {expireAfterSeconds: 300});
  await connection.db!.collection('presentation_sessions').createIndex({expiresAt: 1}, {expireAfterSeconds: 0});
  await connection.db!.collection('presentation_sessions').createIndex({id: 1}, {unique: true});
}

/** Mongo is the transport; each instance retains only its own live subscribers. */
export function createRealtimeBus(connection: Connection) {
  const listeners = new Map<string, Set<Listener>>();
  const seen = new Map<string, number>();
  let stopped = true;
  let stream: mongo.ChangeStream<EventRow> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let recovery: NodeJS.Timeout | undefined;
  let pending: Promise<void> | undefined;
  let connecting: Promise<void> | undefined;
  let polling = false, failures = 0;
  let resumeToken: mongo.ResumeToken | undefined;
  let since = Date.now();
  const collection = () => connection.db!.collection<EventRow>('realtime_events');
  const prune = () => {for (const [key, time] of seen) if (time < Date.now() - 300000) seen.delete(key);};
  const deliver = (row: EventRow & {_id: mongo.ObjectId}) => {
    const id = String(row._id);
    if (stopped || seen.has(id)) return;
    seen.set(id, Date.now());
    notify(row.scope, row.event);
    prune();
  };
  function notify(scope: string, event: string) {
    for (const callback of listeners.get(scope) ?? []) {
      try {callback(event);} catch {console.warn('Realtime listener unavailable');}
    }
  }
  async function poll() {
    const until = Date.now();
    try {
      // Overlap includes writes that started before the preceding scan committed.
      const cursor = collection().find({createdAt: {$gte: new Date(since - 30000), $lte: new Date(until)}}).batchSize(500);
      for await (const row of cursor) if (+row.createdAt > Date.now() - 300000) deliver(row);
      since = until;
    } catch { /* Retry once per instance, independently of the number of browser clients. */ }
    if (!stopped && !stream) {timer = setTimeout(() => {pending = poll();}, 1000); timer.unref();}
    else polling = false;
  }
  function recover() {
    if (stopped) return;
    if (!polling) {polling = true; pending = poll();}
    if (!recovery) {
      recovery = setTimeout(() => {recovery = undefined; connecting = watch();}, Math.min(30000, 1000 * 2 ** Math.min(failures++, 5)));
      recovery.unref();
    }
  }
  async function watch() {
    try {
      const hello = await connection.db!.command({hello: 1});
      if (stopped) return;
      const current = collection().watch([{$match: {operationType: 'insert'}}], {
        ...(resumeToken ? {resumeAfter: resumeToken} : hello.operationTime ? {startAtOperationTime: hello.operationTime} : {}), maxAwaitTimeMS: 1000,
      });
      stream = current;
      const failed = (error?: {code?: number}) => {
        if (stopped || stream !== current) return;
        resumeToken = current.resumeToken ?? resumeToken;
        // Invalid/history-lost tokens cannot resume; polling bridges the gap before a fresh stream.
        if (error && [260, 280, 286].includes(error.code ?? 0)) resumeToken = undefined;
        stream = undefined; void current.close().catch(() => undefined); recover();
      };
      current.on('change', change => {
        if (stream !== current || stopped) return;
        resumeToken = change._id; failures = 0;
        if (change.operationType === 'insert') deliver(change.fullDocument);
        else if (change.operationType === 'invalidate') failed({code: 280});
      });
      current.on('error', failed);
      current.on('close', () => failed());
    } catch {recover();}
  }
  return {
    subscribe(scope: string, callback: Listener) {
      const group = listeners.get(scope) ?? new Set<Listener>();
      group.add(callback); listeners.set(scope, group);
      return () => {group.delete(callback); if (!group.size) listeners.delete(scope);};
    },
    async publish(scope: string, event: string) {
      notify(scope, event);
      if (stopped) return;
      const _id = new mongo.ObjectId();
      seen.set(String(_id), Date.now());
      prune();
      await collection().insertOne({_id, scope, event, createdAt: new Date()});
    },
    async start() {
      if (!stopped) return;
      stopped = false; since = Date.now(); failures = 0; resumeToken = undefined;
      connecting = watch(); await connecting;
    },
    async stop() {
      stopped = true; clearTimeout(timer); clearTimeout(recovery); recovery = undefined;
      await connecting; await stream?.close(); stream = undefined; await pending; polling = false;
      listeners.clear(); seen.clear();
    },
  };
}

export const realtimeBus = createRealtimeBus(mongoose.connection);
