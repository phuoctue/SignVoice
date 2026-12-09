#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db} from 'mongodb';
import {editorialMetadata, LegacyEditorialEntry} from '../src/services/editorial-metadata';
import {validateProdMediaEnvironment} from './check-prod-dictionary-media';

export function parseEditorialBackfillArguments(args: string[]) {
  const options: {target?: string; envFile?: string; confirm?: string; apply: boolean; dryRun?: boolean} = {apply: false};
  const names = {'--target': 'target', '--env-file': 'envFile', '--confirm': 'confirm'} as const;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--apply' && !options.apply) options.apply = true;
    else if (args[i] === '--dry-run' && !options.dryRun) options.dryRun = true;
    else {
      const key = Object.hasOwn(names, args[i]) ? names[args[i] as keyof typeof names] : undefined;
      const value = args[++i];
      if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid backfill arguments.');
      options[key] = value;
    }
  }
  const database = options.target === 'test' ? 'signvoice_test' : 'signvoice';
  if (!['production', 'test'].includes(options.target ?? '') || options.apply && options.dryRun ||
      options.confirm !== undefined && options.confirm !== database || options.apply && options.confirm !== database) {
    throw new Error('Choose --target test|production; writes require --apply --confirm <database>.');
  }
  return {...options, database};
}

/** Validate offline before any DNS, connection, application startup or implicit DDL. */
export function validateEditorialBackfillEnvironment(source: NodeJS.ProcessEnv, args: string[]) {
  const options = parseEditorialBackfillArguments(args);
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
          target.srvHost !== source.TEST_ATLAS_CLUSTER_HOST || !host?.endsWith('.mongodb.net') ||
          host === 'cluster0.mkxvifd.mongodb.net' || host === source.PROD_ATLAS_CLUSTER_HOST?.toLowerCase() ||
          target.dbName !== 'signvoice_test' || url.pathname !== '/signvoice_test' || target.tls !== true ||
          target.proxyHost || url.hash || source.SIGNVOICE_LOCAL_ATLAS ||
          source.DEPLOY_TARGET && source.DEPLOY_TARGET !== 'render-test') throw new Error();
    } catch {throw new Error('Test backfill target refused; verify approved host, database and options.');}
  }
  return options;
}

/** Add missing top-level metadata only; never replace a review, source, or rights decision. */
export async function backfillEditorialMetadata(db: Db, apply = false) {
  const collection = db.collection<LegacyEditorialEntry & {updatedAt?: Date}>('dictionary_entries');
  const report = {matched: 0, modified: 0, conflicts: 0};
  const cursor = collection.find({$or: [{provenance: null}, {editorialReview: null}, {mediaRights: null}]}, {batchSize: 50, maxTimeMS: 5000});
  try {
    for await (const entry of cursor) {
      report.matched++;
      if (!apply) continue;
      const metadata = editorialMetadata(entry);
      const updates: Record<string, unknown> = {};
      const missing: Record<string, null> = {};
      for (const key of ['provenance', 'editorialReview', 'mediaRights'] as const) {
        if (entry[key] == null) {updates[key] = metadata[key]; missing[key] = null;}
      }
      // A concurrent review or content edit wins; rerun safely to fill any remaining holes.
      const result = await collection.updateOne({_id: entry._id, ...missing,
        updatedAt: entry.updatedAt ?? {$exists: false}}, {$set: updates});
      report.modified += result.modifiedCount;
      if (!result.matchedCount) report.conflicts++;
    }
  } finally {await cursor.close();}
  return report;
}

export async function runEditorialBackfill(source: NodeJS.ProcessEnv, args: string[], log = console.log) {
  const options = validateEditorialBackfillEnvironment(source, args);
  const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000,
    readPreference: 'primary', writeConcern: {w: 'majority'}});
  try {
    await client.connect();
    const report = await backfillEditorialMetadata(client.db(options.database), options.apply);
    log(`Editorial backfill ${options.target}: ${options.apply ? 'apply' : 'dry-run'}; matched=${report.matched}; modified=${report.modified}; conflicts=${report.conflicts}.`);
    return report.conflicts ? 1 : 0;
  } finally {await client.close();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), options = parseEditorialBackfillArguments(args);
    const file = options.envFile ? path.resolve(options.envFile) : path.resolve(__dirname,
      options.target === 'test' ? '../.env.test.local' : '../.env.production.local');
    let source: NodeJS.ProcessEnv;
    try {source = parse(readFileSync(file));} catch {throw new Error('Unable to read env file.');}
    process.exitCode = await runEditorialBackfill(source, args);
  }).catch(() => {
    console.error('Editorial backfill refused or failed; verify target, env file and confirmation. Connection details hidden.');
    process.exitCode = 1;
  });
}
