#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db} from 'mongodb';
import {validateProdMediaEnvironment} from './check-prod-dictionary-media';
import {meaningEnInput} from '../src/services/dictionary-meaning';

export function parseExportArguments(args: string[]): {envFile?: string; out: string} {
  const options: {envFile?: string; out?: string} = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i] === '--env-file' ? 'envFile' : args[i] === '--out' ? 'out' : undefined;
    const value = args[i + 1];
    if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) {
      throw new Error('Invalid dictionary export arguments.');
    }
    options[key] = value;
  }
  if (!options.out) throw new Error('Dictionary export requires --out.');
  return {...options, out: options.out};
}

function safeText(value: unknown) {
  return typeof value === 'string'
    ? value.replace(/[a-z][a-z0-9+.-]*:\S*/gi, '[redacted]').replace(/\p{Cc}/gu, ' ').slice(0, 200)
    : '';
}

/** Native cursor only: no application models, hooks, DDL or database mutations. */
export async function exportDictionaryWords(db: Db, out: string) {
  const cursor = db.collection('dictionary_entries').find({}, {
    projection: {_id: 1, word: 1, status: 1, categoryId: 1, meaningEn: 1}, batchSize: 100,
  });
  const rows: Record<string, unknown>[] = [];
  try {
    for await (const entry of cursor) {
      const category = String(entry.categoryId ?? '');
      const entryId = String(entry._id ?? '');
      const meaning = entry.meaningEn && meaningEnInput.safeParse({text: entry.meaningEn.text, source: entry.meaningEn.source, status: entry.meaningEn.status});
      const updatedAt = entry.meaningEn?.updatedAt instanceof Date ? entry.meaningEn.updatedAt.toISOString() : entry.meaningEn?.updatedAt;
      rows.push({...(/^[a-f0-9]{24}$/i.test(entryId) ? {entryId} : {}), word: safeText(entry.word), status: safeText(entry.status),
        categoryId: /^[a-f0-9]{24}$/i.test(category) ? category : '',
        ...(meaning?.success && typeof updatedAt === 'string' && Number.isFinite(Date.parse(updatedAt)) ? {
          meaningEn: {...meaning.data, updatedAt},
        } : {})});
    }
  } finally {await cursor.close();}
  // Never overwrite an existing owner export.
  await writeFile(out, JSON.stringify(rows, null, 2) + '\n', {mode: 0o600, flag: 'wx'});
  return rows.length;
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const options = parseExportArguments(process.argv.slice(2));
    const file = options.envFile === undefined ? path.resolve(__dirname, '../.env.production.local') : path.resolve(options.envFile);
    const source = parse(readFileSync(file));
    // Reuse the exact approved SRV host/TLS/options guard; database is pinned to signvoice.
    validateProdMediaEnvironment(source);
    const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000});
    try {
      await client.connect();
      const count = await exportDictionaryWords(client.db('signvoice'), path.resolve(options.out));
      console.log(`Dictionary words exported read-only: ${count} entries; database signvoice.`);
    } finally {await client.close();}
  }).catch(() => {
    console.error('Dictionary export refused or failed; verify env file, approved target and new --out path. Connection details hidden.');
    process.exitCode = 1;
  });
}
