#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import {lstat, mkdir, open, readdir} from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db, Document, Filter} from 'mongodb';
import {validateProdMediaEnvironment} from './check-prod-dictionary-media';

type ResetOptions = {apply?: boolean; backupDir?: string; includeRewards?: boolean};
type ResetArguments = ResetOptions & {apply: boolean; dryRun?: boolean; envFile?: string;
  target?: string; confirm?: string; userId?: string; email?: string};
const learningCollections = ['learning_enrollments', 'learning_word_progress', 'learning_events',
  'learning_review_quizzes', 'sentence_progress', 'sentence_exercises', 'learning_practice_sessions', 'scoringreports'];
const identityValid = (userId: string, email: string) => /^[a-f0-9]{24}$/i.test(userId) &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function parseResetArguments(args: string[]) {
  const options: ResetArguments = {apply: false};
  const names = {'--target': 'target', '--env-file': 'envFile', '--confirm': 'confirm',
    '--backup-dir': 'backupDir', '--user-id': 'userId', '--email': 'email'} as const;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply' && !options.apply) options.apply = true;
    else if (args[i] === '--dry-run' && !options.dryRun) options.dryRun = true;
    else if (args[i] === '--include-rewards' && !options.includeRewards) options.includeRewards = true;
    else {
      const key = Object.hasOwn(names, args[i]) ? names[args[i] as keyof typeof names] : undefined;
      const value = args[++i];
      if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid reset arguments.');
      options[key] = value;
    }
  }
  const target = options.target ?? 'production';
  const database = target === 'test' ? 'signvoice_test' : 'signvoice';
  if (!['production', 'test'].includes(target) || !identityValid(options.userId ?? '', options.email ?? '') ||
      options.apply && options.dryRun || options.confirm !== undefined && options.confirm !== database ||
      options.apply && (options.confirm !== database || !options.backupDir)) {
    throw new Error('Reset requires --user-id and --email; writes require --apply --confirm <database> --backup-dir <empty directory>.');
  }
  return {...options, target, database, userId: options.userId!, email: options.email!};
}

/** Offline allowlist, like the owner-run index/import scripts; never resolve DNS here. */
export function validateResetEnvironment(source: NodeJS.ProcessEnv, args: string[]) {
  const options = parseResetArguments(args);
  if (options.target === 'production') validateProdMediaEnvironment(source);
  else {
    try {
      const uri = source.MONGODB_URI!, url = new URL(uri);
      const allowed = new Set(['retrywrites', 'w', 'appname', 'authsource', 'maxpoolsize', 'readpreference',
        'wtimeoutms', 'serverselectiontimeoutms']);
      const seen = new Set<string>();
      for (const [key, value] of url.searchParams) {
        const name = key.toLowerCase();
        if (!allowed.has(name) || seen.has(name) || name === 'authsource' && value !== 'admin') throw new Error();
        seen.add(name);
      }
      const target = new mongoose.mongo.MongoClient(uri).options;
      const host = target.srvHost?.toLowerCase();
      if (url.protocol !== 'mongodb+srv:' || !source.TEST_ATLAS_CLUSTER_HOST ||
          target.srvHost !== source.TEST_ATLAS_CLUSTER_HOST || !target.srvHost.endsWith('.mongodb.net') ||
          host === 'cluster0.mkxvifd.mongodb.net' || host === source.PROD_ATLAS_CLUSTER_HOST?.toLowerCase() ||
          target.dbName !== 'signvoice_test' || url.pathname !== '/signvoice_test' || target.tls !== true ||
          target.proxyHost || url.hash || source.SIGNVOICE_LOCAL_ATLAS ||
          source.DEPLOY_TARGET && source.DEPLOY_TARGET !== 'render-test') throw new Error();
    } catch {throw new Error('Test reset target refused; verify approved host, database and options.');}
  }
  return options;
}

async function writeBackup(directory: string, backup: Document) {
  try {
    await mkdir(directory, {recursive: true, mode: 0o700});
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink() || (await readdir(directory)).length) throw new Error();
    const file = await open(path.join(directory, 'backup.json'), 'wx', 0o600);
    try {
      // Canonical Extended JSON preserves ObjectIds, dates and other BSON values for rollback.
      await file.writeFile(mongoose.mongo.BSON.EJSON.stringify(backup, {relaxed: false}));
      await file.sync();
    } finally {await file.close();}
  } catch {throw new Error('Backup refused or failed; use an empty writable directory. No reset writes started.');}
}

/** Snapshot IDs restrict writes to backed-up documents; each write also requires this exact userId. */
function ownedFilter(userId: mongoose.Types.ObjectId, rows: Document[]): Filter<Document> {
  const filter = {userId, _id: {$in: rows.map(row => row._id)}};
  if (!(filter.userId instanceof mongoose.Types.ObjectId) || rows.some(row =>
    !(row.userId instanceof mongoose.Types.ObjectId) || !row.userId.equals(userId))) {
    throw new Error('Reset ownership filter refused.');
  }
  return filter;
}

export async function resetUserLearning(db: Db, userIdValue: string, email: string, options: ResetOptions = {}, log = console.log) {
  if (!identityValid(userIdValue, email)) throw new Error('Reset identity refused.');
  if (options.apply && !options.backupDir?.trim()) throw new Error('Apply requires --backup-dir.');
  const userId = new mongoose.Types.ObjectId(userIdValue);
  const user = await db.collection('users').findOne({_id: userId}, {projection: {email: 1, isGuest: 1, accountType: 1}});
  if (!user || user.email !== email || user.isGuest === true || user.accountType === 'GUEST') {
    throw new Error('User not found, email mismatch or guest account refused.');
  }
  const deletions = [...learningCollections, ...(options.includeRewards ? ['reward_grants', 'reward_evaluations'] : [])];
  const collections = [...deletions, ...(options.includeRewards ? [] : ['reward_evaluations'])];
  const documents: Record<string, Document[]> = {};
  const report: Record<string, {action: string; matched: number; deleted: number; updated: number}> = {};
  for (const name of collections) {
    if (options.apply) documents[name] = await db.collection(name).find({userId}, {promoteValues: false}).toArray();
    const matched = options.apply ? documents[name].length : await db.collection(name).countDocuments({userId});
    report[name] = {action: deletions.includes(name) ? 'delete' : 'reset-streak', matched, deleted: 0, updated: 0};
    log(`${name}: matched=${matched}; action=${report[name].action}`);
  }
  if (!options.apply) {
    log('Dry-run only; no documents or backup files changed. Apply requires --apply --confirm <database> --backup-dir <empty directory>.');
    return report;
  }
  await writeBackup(path.resolve(options.backupDir!), {format: 'signvoice-learning-reset-v1', database: db.databaseName,
    userId, email, createdAt: new Date(), includeRewards: Boolean(options.includeRewards), collections: documents});
  log('Backup complete: backup.json in --backup-dir.');
  try {
    // Recheck identity after the backup and before any destructive operation.
    const checked = await db.collection('users').findOne({_id: userId, email, isGuest: {$ne: true}, accountType: {$ne: 'GUEST'}});
    if (!checked) throw new Error();
    for (const name of collections) {
      const filter = ownedFilter(userId, documents[name]);
      if (deletions.includes(name)) {
        report[name].deleted = (await db.collection(name).deleteMany(filter)).deletedCount;
      } else if (documents[name].length) {
        report[name].updated = (await db.collection(name).updateMany(filter, {$set: {currentStreak: 0},
          $unset: {carry: '', scanFrom: '', workOffset: '', definitionAfter: ''}})).modifiedCount;
      }
    }
    log('Reset complete.');
  } catch {throw new Error('Reset failed; inspect summary and restore from backup.json before retrying.');}
  finally {
    for (const [name, counts] of Object.entries(report)) {
      log(`${name}: matched=${counts.matched}; deleted=${counts.deleted}; updated=${counts.updated}`);
    }
    log('Rollback: restore documents from backup.json in --backup-dir using BSON Extended JSON; see the owner report.');
  }
  return report;
}

export async function runResetLearning(source: NodeJS.ProcessEnv, args: string[], log = console.log) {
  const options = validateResetEnvironment(source, args);
  const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000,
    readPreference: 'primary', writeConcern: {w: 'majority'}});
  try {
    await client.connect();
    log(`Learning reset: ${options.apply ? 'apply' : 'dry-run'}; database ${options.database}.`);
    return await resetUserLearning(client.db(options.database), options.userId, options.email, options, log);
  } catch {throw new Error('Learning reset refused or failed; connection details hidden.');}
  finally {await client.close();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), options = parseResetArguments(args);
    const file = path.resolve(options.envFile ?? path.join(__dirname,
      options.target === 'test' ? '../.env.test' : '../.env.production.local'));
    await runResetLearning(parse(readFileSync(file)), args);
  }).catch(() => {
    console.error('Learning reset refused or failed; verify env file, target, user/email, confirmation and backup; inspect summary if writes started. Connection details hidden.');
    process.exitCode = 1;
  });
}
