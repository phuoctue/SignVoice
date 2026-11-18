import {mongo} from 'mongoose';
import {parseArgs} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
import {CleanupControl, validCleanupControl} from '../src/models/GuestCleanupControl.model';
import {operatorDatabase, readOperatorUri, serverTime} from './guest-cleanup-operator';

type ControlAudit = {expectedVersion: number; reason: string; operator: string};

function validControlAudit(input: ControlAudit) {
  return Number.isSafeInteger(input.expectedVersion) && input.expectedVersion >= 0 &&
    input.expectedVersion < Number.MAX_SAFE_INTEGER && typeof input.reason === 'string' && !!input.reason.trim() &&
    // eslint-disable-next-line no-control-regex -- Operator audit reasons must reject ASCII control characters.
    input.reason.length <= 200 && !/[\x00-\x1f]/.test(input.reason) && typeof input.operator === 'string' && /^[a-z0-9_-]{1,64}$/i.test(input.operator);
}

export async function changeCleanupControl(db: mongo.Db, input: ControlAudit & {paused: boolean}) {
  if (typeof input.paused !== 'boolean' || !validControlAudit(input)) throw new Error('Explicit CAS, reason and operator alias required');
  const collection = db.collection<CleanupControl>('guest_cleanup_control');
  const previous = await collection.findOne({_id: 'guest-cleanup'});
  const changedAt = await serverTime(db);
  const fields = {paused: input.paused, reason: input.reason.trim(), changedAt, changedBy: input.operator, version: input.expectedVersion + 1};
  if (!previous && input.expectedVersion === 0) {
    await collection.insertOne({_id: 'guest-cleanup', ...fields}, {writeConcern: {w: 'majority', j: true}});
  } else {
    if (!validCleanupControl(previous)) throw new Error('Malformed control requires separate operator investigation');
    const result = await collection.updateOne({_id: 'guest-cleanup', version: input.expectedVersion}, {$set: fields}, {writeConcern: {w: 'majority', j: true}});
    if (!result.matchedCount) throw new Error('Control version changed; re-read and confirm');
  }
  return fields;
}

export async function clearStaleCleanupLease(db: mongo.Db, input: ControlAudit & {holder: string}) {
  if (!validControlAudit(input) || typeof input.holder !== 'string' || !input.holder.trim()) {
    throw new Error('Explicit CAS, holder, reason and operator alias required');
  }
  const changedAt = await serverTime(db);
  const cutoff = new Date(+changedAt - 5 * 60 * 1000);
  const fields = {version: input.expectedVersion + 1, changedAt, changedBy: input.operator, reason: input.reason.trim()};
  const result = await db.collection<CleanupControl>('guest_cleanup_control').updateOne({_id: 'guest-cleanup', $expr: {$and: [
    {$eq: ['$paused', true]},
    {$eq: ['$version', input.expectedVersion]},
    {$eq: ['$lease.holder', {$literal: input.holder}]},
    {$eq: [{$type: '$lease.expiresAt'}, 'date']},
    {$lt: ['$lease.expiresAt', cutoff]},
  ]}}, {$unset: {lease: ''}, $set: fields}, {collation: {locale: 'simple'}, writeConcern: {w: 'majority', j: true}});
  if (!result.matchedCount) throw new Error('Stale cleanup lease did not match paused control');
  return {paused: true, ...fields};
}

export async function waitForCleanupDrain(db: mongo.Db, version: number, options = {maxWaitMs: 35000}) {
  const started = performance.now();
  for (;;) {
    const row = await db.collection<CleanupControl>('guest_cleanup_control').findOne({_id: 'guest-cleanup'});
    if (!validCleanupControl(row) || !row.paused || row.version !== version) throw new Error('Freeze state changed; drain not certified');
    // Expiry fences future writes, but cannot prove a stalled filesystem call has drained.
    if (!row.lease) return;
    if (performance.now() - started >= options.maxWaitMs) throw new Error('Cleanup has not drained');
    await delay(100);
  }
}
if (require.main === module) {
  (async () => {
    const {values, positionals} = parseArgs({allowPositionals: true, options: {
      'expected-version': {type: 'string'}, reason: {type: 'string'}, operator: {type: 'string'}, 'wait-drain': {type: 'boolean'},
      holder: {type: 'string'},
    }});
    const [action] = positionals;
    if (positionals.length !== 1 || !['pause', 'resume', 'clear-stale-lease'].includes(action) || !/^\d+$/.test(values['expected-version'] ?? '') ||
        values['wait-drain'] && action !== 'pause' || (action === 'clear-stale-lease' ? !values.holder?.trim() : values.holder !== undefined)) throw new Error();
    const input = {expectedVersion: Number(values['expected-version']), reason: values.reason ?? '', operator: values.operator ?? ''};
    const {client, db} = await operatorDatabase(await readOperatorUri());
    try {
      if (action === 'clear-stale-lease') {
        console.log(JSON.stringify(await clearStaleCleanupLease(db, {...input, holder: values.holder ?? ''})));
        return;
      }
      const result = await changeCleanupControl(db, {...input, paused: action === 'pause'});
      if (values['wait-drain']) await waitForCleanupDrain(db, result.version);
      console.log(JSON.stringify({...result, drained: values['wait-drain'] === true}));
    } finally {await client.close();}
  })().catch(() => {console.error('Cleanup control refused or drain not certified; inspect control and lease before retrying.'); process.exitCode = 1;});
}
