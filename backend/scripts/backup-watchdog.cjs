const fs = require('node:fs');
const path = require('node:path');
const HOUR = 3600000;
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const timestamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) ? Date.parse(value) : NaN;

function evaluate(snapshot, {now, watchId}) {
  const current = timestamp(now);
  const unknown = {status: 'unknown', reason: 'invalid_observation'};
  if (!Number.isFinite(current) || !snapshot || snapshot.version !== 1 || snapshot.watchId !== watchId ||
    !identifier(watchId)) return unknown;
  const observed = timestamp(snapshot.observedAt);
  const since = timestamp(snapshot.monitorSince);
  if (!Number.isFinite(observed) || !Number.isFinite(since) || since > observed || observed > current ||
    current - observed > HOUR) return unknown;
  if (snapshot.sourceStatus !== 'ok') return {status: 'unknown', reason: 'source_unavailable'};
  if (!Array.isArray(snapshot.jobs) || snapshot.jobs.length > 100) return unknown;
  const ids = new Set();
  for (const job of snapshot.jobs) {
    if (!job || !identifier(job.id) || ids.has(job.id) ||
      !['success', 'failed', 'canceled', 'running', 'pending'].includes(job.status)) return unknown;
    ids.add(job.id);
    if (['running', 'pending'].includes(job.status)) continue;
    const finished = timestamp(job.finishedAt);
    if (!Number.isFinite(finished) || finished > observed) return unknown;
    if (job.status === 'success' && (!job.artifact || typeof job.artifact.available !== 'boolean' ||
      !Number.isSafeInteger(job.artifact.bytes) || job.artifact.bytes < 0 ||
      (job.artifact.expiresAt !== null && !Number.isFinite(timestamp(job.artifact.expiresAt))))) return unknown;
  }
  const completed = snapshot.jobs.filter(job => !['running', 'pending'].includes(job.status))
    .sort((a, b) => timestamp(b.finishedAt) - timestamp(a.finishedAt));
  const latest = completed[0];
  if (latest && latest.status !== 'success') return {status: 'failed', reason: 'job_failed'};
  if (latest && (!latest.artifact.available || latest.artifact.bytes === 0 ||
    (latest.artifact.expiresAt !== null && timestamp(latest.artifact.expiresAt) <= current))) {
    return {status: 'failed', reason: 'artifact_missing'};
  }
  if (!latest) return current - since > 26 * HOUR ? {status: 'stale', reason: 'no_run'} :
    {status: 'unknown', reason: 'awaiting_first_backup'};
  return current - timestamp(latest.finishedAt) > 26 * HOUR ? {status: 'stale', reason: 'backup_overdue'} :
    {status: 'ok', reason: 'fresh_artifact'};
}

function readJson(file) {
  if (fs.statSync(file).size > 1024 * 1024) throw new Error('oversized file');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main(args) {
  let lock;
  try {
    if (args.length !== 2 && args.length !== 4) throw new Error('arguments');
    if (args[0] !== '--config' || (args.length === 4 && args[2] !== '--now')) throw new Error('arguments');
    const configPath = path.resolve(args[1]);
    const config = readJson(configPath);
    if (!identifier(config.watchId)) throw new Error('configuration');
    const files = ['statusFile', 'stateFile', 'sinkFile'].map(key => {
      if (typeof config[key] !== 'string' || !config[key]) throw new Error('configuration');
      return path.resolve(path.dirname(configPath), config[key]);
    });
    if (new Set([configPath, ...files].map(file => file.toLowerCase())).size !== 4) throw new Error('paths must differ');
    const [statusFile, stateFile, sinkFile] = files;
    const now = args[3] || new Date().toISOString();
    if (!Number.isFinite(timestamp(now))) throw new Error('time');
    // Exclusive local lock: scheduler must not run overlapping instances against this state.
    const lockPath = `${stateFile}.lock`;
    const fd = fs.openSync(lockPath, 'wx', 0o600);
    lock = {path: lockPath, fd};
    let result;
    try { result = evaluate(readJson(statusFile), {now, watchId: config.watchId}); }
    catch { result = {status: 'unknown', reason: 'observation_unreadable'}; }
    let previous;
    try {
      previous = readJson(stateFile);
      if (previous.version !== 1 || previous.watchId !== config.watchId ||
        !['ok', 'stale', 'failed', 'unknown'].includes(previous.status)) throw new Error('state');
    } catch (error) {
      if (error.code !== 'ENOENT') result = {status: 'unknown', reason: 'state_unreadable'};
      previous = null;
    }
    const event = {version: 1, watchId: config.watchId, checkedAt: now, ...result};
    if (previous?.status !== result.status && (previous || result.status !== 'ok')) {
      fs.appendFileSync(sinkFile, `${JSON.stringify(event)}\n`, {mode: 0o600});
    }
    // A failed sink write never advances the dedupe state. A crash can repeat an alert.
    const temporary = `${stateFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(event), {mode: 0o600});
    fs.renameSync(temporary, stateFile);
    process.stdout.write(`${JSON.stringify(event)}\n`);
    return result.status === 'ok' ? 0 : result.status === 'unknown' ? 2 : 1;
  } catch {
    process.stdout.write(`${JSON.stringify({status: 'unknown', reason: 'watchdog_io_or_config_error'})}\n`);
    return 2;
  } finally {
    if (lock) { fs.closeSync(lock.fd); fs.unlinkSync(lock.path); }
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = {evaluate};
