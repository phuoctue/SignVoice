// Owner-run adapters; never imported by the application or backup CI job.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {evaluate} = require('./backup-watchdog.cjs');
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const utc = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
const positiveId = value => /^(?:[1-9]\d*)$/.test(String(value)) && Number.isSafeInteger(Number(value));
const statuses = ['ok', 'failed', 'stale', 'unknown'];

function endpoint(value) {
  const url = new URL(value);
  if (url.username || url.password || url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('url');
  return url;
}
function integer(value, fallback, max) {
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error('limit');
  return n;
}
function configure(input, env = {}, baseDir = process.cwd()) {
  const config = {...input};
  for (const [key, variable] of Object.entries({gitlabUrl: 'GITLAB_URL', projectId: 'PROJECT_ID', ref: 'REF',
    jobName: 'JOB_NAME', watchId: 'WATCH_ID', monitorSince: 'MONITOR_SINCE', statusFile: 'STATUS_FILE',
    stateFile: 'STATE_FILE', sinkFile: 'SINK_FILE', timeoutMs: 'TIMEOUT_MS'})) {
    if (env[`BACKUP_WATCHDOG_${variable}`] !== undefined) config[key] = env[`BACKUP_WATCHDOG_${variable}`];
  }
  if (!identifier(config.watchId) || !utc(config.monitorSince) || !positiveId(config.projectId) ||
    !['ref', 'jobName'].every(key => typeof config[key] === 'string' && config[key].length > 0 && config[key].length <= 200)) throw new Error('config');
  const url = endpoint(config.gitlabUrl);
  if (url.search || url.pathname !== '/') throw new Error('gitlab origin');
  config.gitlabUrl = url.origin;
  config.timeoutMs = integer(config.timeoutMs, 15000, 120000);
  config.collectionTimeoutMs = integer(config.collectionTimeoutMs, 60000, 300000);
  config.maxPages = integer(config.maxPages, 20, 100);
  config.retryDelayMs = integer(config.retryDelayMs, 1000, 5000);
  config.maxArtifactBytes = integer(config.maxArtifactBytes, 1024 * 1024 * 1024, 10 * 1024 * 1024 * 1024);
  config.artifactOrigins = (config.artifactOrigins || []).map(value => endpoint(value).origin);
  for (const key of ['statusFile', 'stateFile', 'sinkFile']) {
    if (typeof config[key] !== 'string' || !config[key]) throw new Error('path');
    config[key] = path.resolve(baseDir, config[key]);
  }
  if (new Set([config.statusFile, config.stateFile, config.sinkFile, `${config.stateFile}.lock`].map(file => file.toLowerCase())).size !== 4) throw new Error('paths');
  return config;
}
function readJson(file) {
  if (fs.statSync(file).size > 1024 * 1024) throw new Error('size');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function atomic(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(value), {mode: 0o600, flag: 'wx'});
    fs.renameSync(temporary, file);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}
async function boundedBody(response, limit, countOnly = false) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error('size');
    if (!countOnly) chunks.push(chunk);
  }
  return countOnly ? bytes : Buffer.concat(chunks).toString('utf8');
}
async function request(url, config, token, consume) {
  const response = await fetch(url, {headers: token ? {'PRIVATE-TOKEN': token} : {},
    redirect: 'manual', signal: AbortSignal.any([AbortSignal.timeout(config.timeoutMs), config.collectionSignal])});
  try { return await consume(response); }
  finally { if (response.body && !response.bodyUsed) await response.body.cancel(); }
}
async function pages(route, config, token) {
  const rows = [];
  for (let page = 1; page <= config.maxPages; page++) {
    const url = new URL(`${config.gitlabUrl}/api/v4/projects/${config.projectId}/${route}`);
    url.searchParams.set('page', page);
    url.searchParams.set('per_page', '100');
    const next = await request(url, config, token, async response => {
      if (!response.ok) throw new Error([401, 403].includes(response.status) ? 'auth' : 'source');
      const data = JSON.parse(await boundedBody(response, 1024 * 1024));
      if (!Array.isArray(data) || data.length > 100) throw new Error('shape');
      rows.push(...data);
      const header = response.headers.get('x-next-page');
      if (header === '') return false;
      if (header === null) return data.length === 100;
      if (header !== String(page + 1)) throw new Error('pagination');
      return true;
    });
    if (!next) return rows;
  }
  throw new Error('incomplete');
}
async function artifactAvailable(job, config, token, now) {
  if (job.artifacts_file == null || Object.keys(job.artifacts_file).length === 0) return {available: false, bytes: 0, expiresAt: null};
  if (!Number.isSafeInteger(job.artifacts_file.size) || job.artifacts_file.size < 0 ||
    !(job.artifacts_expire_at === null || utc(job.artifacts_expire_at))) throw new Error('artifact metadata');
  const artifact = {available: false, bytes: job.artifacts_file.size, expiresAt: job.artifacts_expire_at};
  if (!artifact.bytes || (artifact.expiresAt && Date.parse(artifact.expiresAt) <= Date.parse(now))) return artifact;
  let url = new URL(`${config.gitlabUrl}/api/v4/projects/${config.projectId}/jobs/${job.id}/artifacts`);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const result = await request(url, config, url.origin === config.gitlabUrl ? token : null, async response => {
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = endpoint(new URL(response.headers.get('location'), url).href);
        if (![config.gitlabUrl, ...config.artifactOrigins].includes(location.origin)) throw new Error('redirect');
        return location;
      }
      if ([404, 410].includes(response.status)) return false;
      if (!response.ok || response.status !== 200) throw new Error([401, 403].includes(response.status) ? 'auth' : 'artifact');
      const size = await boundedBody(response, config.maxArtifactBytes, true);
      if (size !== artifact.bytes) throw new Error('artifact size');
      return true;
    });
    if (typeof result === 'boolean') return {...artifact, available: result};
    url = result;
  }
  throw new Error('redirects');
}
async function collect(input, token, now = new Date().toISOString()) {
  const config = configure(input);
  config.collectionSignal = AbortSignal.timeout(config.collectionTimeoutMs);
  const snapshot = {version: 1, watchId: config.watchId, observedAt: now, monitorSince: config.monitorSince, sourceStatus: 'error', jobs: []};
  try {
    if (typeof token !== 'string' || !token || !utc(now)) throw new Error('token/time');
    const pipelines = await pages(`pipelines?ref=${encodeURIComponent(config.ref)}&order_by=id&sort=desc`, config, token);
    const seenPipelines = new Set();
    const seenJobs = new Set();
    let latest;
    for (const pipeline of pipelines) {
      if (!positiveId(pipeline.id) || typeof pipeline.ref !== 'string' || seenPipelines.has(pipeline.id)) throw new Error('pipeline');
      seenPipelines.add(pipeline.id);
      if (pipeline.ref !== config.ref) continue;
      const jobs = await pages(`pipelines/${pipeline.id}/jobs?include_retried=false`, config, token);
      for (const job of jobs) {
        if (!job || typeof job.name !== 'string' || typeof job.ref !== 'string') throw new Error('job');
        if (job.name !== config.jobName || job.ref !== config.ref) continue;
        if (!positiveId(job.id) || seenJobs.has(job.id) || !['success', 'failed', 'canceled', 'running', 'pending', 'created', 'waiting_for_resource', 'preparing', 'scheduled', 'manual', 'skipped'].includes(job.status)) throw new Error('job');
        seenJobs.add(job.id);
        if (['manual', 'skipped'].includes(job.status)) continue;
        const status = ['created', 'waiting_for_resource', 'preparing', 'scheduled'].includes(job.status) ? 'pending' : job.status;
        const normalized = {id: String(job.id), status};
        if (!['running', 'pending'].includes(status)) {
          if (!utc(job.finished_at) || Date.parse(job.finished_at) > Date.parse(now)) throw new Error('finished');
          if (!latest || Date.parse(job.finished_at) > Date.parse(latest.finished_at) ||
            (Date.parse(job.finished_at) === Date.parse(latest.finished_at) && Number(job.id) > Number(latest.id))) latest = job;
        } else snapshot.jobs.push(normalized);
        if (snapshot.jobs.length > 99) throw new Error('jobs limit');
      }
    }
    if (latest) {
      const normalized = {id: String(latest.id), status: latest.status, finishedAt: latest.finished_at};
      if (latest.status === 'success') normalized.artifact = await artifactAvailable(latest, config, token, now);
      snapshot.jobs.push(normalized);
    }
    snapshot.sourceStatus = 'ok';
    if (evaluate(snapshot, {now, watchId: config.watchId}).reason === 'invalid_observation') throw new Error('snapshot');
  } catch (error) {
    snapshot.sourceStatus = error.message === 'auth' ? 'auth_error' : 'error';
    snapshot.jobs = [];
  }
  return snapshot;
}
async function deliver(event, config, env) {
  const webhook = env.BACKUP_WATCHDOG_WEBHOOK_URL;
  if (!webhook) {
    fs.appendFileSync(config.sinkFile, `${JSON.stringify(event)}\n`, {mode: 0o600});
    return;
  }
  const url = endpoint(webhook);
  for (let attempt = 0; attempt < 3; attempt++) {
    let retry = true;
    let wait = config.retryDelayMs;
    try {
      const response = await fetch(url, {method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(config.timeoutMs),
        headers: {'Content-Type': 'application/json', 'Idempotency-Key': event.eventId}, body: JSON.stringify(event)});
      await response.body?.cancel();
      if (response.ok) return;
      retry = response.status === 429 || response.status >= 500;
      const after = response.headers.get('retry-after');
      if (after) {
        const milliseconds = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
        if (Number.isFinite(milliseconds)) wait = Math.max(0, Math.min(milliseconds, 5000));
      }
    } catch { /* Transport failure is retryable; never log provider errors or URLs. */ }
    if (!retry || attempt === 2) throw new Error('delivery');
    await delay(wait);
  }
}
function validEvent(event, watchId) {
  return event && event.version === 1 && event.watchId === watchId && statuses.includes(event.status) &&
    utc(event.checkedAt) && typeof event.reason === 'string' && /^[a-z_]{1,60}$/.test(event.reason) &&
    typeof event.eventId === 'string' && /^[0-9a-f-]{36}$/.test(event.eventId) &&
    Object.keys(event).every(key => ['version', 'watchId', 'status', 'checkedAt', 'reason', 'eventId'].includes(key));
}
async function run(input, env = process.env, {now = new Date().toISOString(), dryRun = false} = {}) {
  let lock;
  try {
    const config = configure(input, env);
    if (!utc(now)) throw new Error('time');
    if (env.BACKUP_WATCHDOG_WEBHOOK_URL) endpoint(env.BACKUP_WATCHDOG_WEBHOOK_URL);
    if (dryRun) return {exitCode: 0, event: {status: 'unknown', reason: 'dry_run_no_collection_or_delivery'}};
    lock = {file: `${config.stateFile}.lock`, fd: fs.openSync(`${config.stateFile}.lock`, 'wx', 0o600)};
    const snapshot = await collect(config, env.BACKUP_WATCHDOG_GITLAB_TOKEN, now);
    atomic(config.statusFile, snapshot);
    let result = evaluate(snapshot, {now, watchId: config.watchId});
    let state = {version: 1, watchId: config.watchId};
    try {
      state = readJson(config.stateFile);
      if (state.version !== 1 || state.watchId !== config.watchId || (state.status !== undefined && !statuses.includes(state.status)) ||
        (state.pending && !validEvent(state.pending, config.watchId))) throw new Error('state');
    } catch (error) {
      if (error.code !== 'ENOENT') result = {status: 'unknown', reason: 'state_unreadable'};
      state = {version: 1, watchId: config.watchId};
    }
    // Persist before sending, so retries after process restarts keep the same idempotency key.
    if (state.pending) {
      await deliver(state.pending, config, env);
      state = {version: 1, watchId: config.watchId, status: state.pending.status};
      atomic(config.stateFile, state);
    }
    const event = {version: 1, watchId: config.watchId, checkedAt: now, ...result};
    if (state.status !== result.status && (state.status || result.status !== 'ok')) {
      state = {...state, pending: {...event, eventId: randomUUID()}};
      atomic(config.stateFile, state);
      await deliver(state.pending, config, env);
    }
    atomic(config.stateFile, {version: 1, watchId: config.watchId, status: result.status});
    return {exitCode: result.status === 'ok' ? 0 : result.status === 'unknown' ? 2 : 1, event};
  } catch {
    return {exitCode: 2, event: {status: 'unknown', reason: 'adapter_io_config_or_delivery_error'}};
  } finally {
    if (lock) { fs.closeSync(lock.fd); fs.unlinkSync(lock.file); }
  }
}
async function main(args) {
  try {
    let input = {};
    let baseDir = process.cwd();
    let dryRun = false;
    if (args[0] === '--config' && args[1]) {
      const configFile = path.resolve(args[1]);
      baseDir = path.dirname(configFile);
      input = readJson(configFile);
      args = args.slice(2);
      const resolved = configure(input, process.env, baseDir);
      const files = [resolved.statusFile, resolved.stateFile, resolved.sinkFile, `${resolved.stateFile}.lock`];
      if (files.some(file => file.toLowerCase() === configFile.toLowerCase())) throw new Error('config collision');
    }
    if (args.length) {
      if (args.length !== 1 || args[0] !== '--dry-run') throw new Error('arguments');
      dryRun = true;
    }
    const result = await run(configure(input, process.env, baseDir), process.env, {dryRun});
    process.stdout.write(`${JSON.stringify(result.event)}\n`);
    return result.exitCode;
  } catch {
    process.stdout.write(`${JSON.stringify({status: 'unknown', reason: 'adapter_io_or_config_error'})}\n`);
    return 2;
  }
}
if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; });
module.exports = {collect, run};
