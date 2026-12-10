#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {Db} from 'mongodb';
import {z} from 'zod';
import {meaningEnInput, MEANING_STATUSES} from '../src/services/dictionary-meaning';
import {parseEditorialBackfillArguments, validateEditorialBackfillEnvironment} from './backfill-editorial-metadata';

export function parseMeaningImportArguments(args: string[]) {
  const remaining: string[] = [];
  const extra: {input?: string; status?: string} = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i] === '--input' ? 'input' : args[i] === '--status' ? 'status' : undefined;
    if (!key) {remaining.push(args[i]); continue;}
    const value = args[++i];
    if (extra[key] !== undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid import arguments.');
    extra[key] = value;
  }
  const options = parseEditorialBackfillArguments(remaining);
  if (!extra.input || !options.envFile || extra.status !== undefined && !MEANING_STATUSES.includes(extra.status as 'DRAFT' | 'APPROVED')) {
    throw new Error('Required --input and --env-file; --status must be DRAFT or APPROVED.');
  }
  return {...options, input: extra.input, status: (extra.status ?? 'DRAFT') as 'DRAFT' | 'APPROVED', remaining};
}

export function validateMeaningImportEnvironment(source: NodeJS.ProcessEnv, args: string[]) {
  const options = parseMeaningImportArguments(args);
  validateEditorialBackfillEnvironment(source, options.remaining);
  return options;
}

const rowsSchema = z.array(z.object({
  word: z.string().trim().min(1).max(200), category: z.string().trim().min(1).max(200).optional(),
  entryId: z.string().regex(/^[a-f\d]{24}$/i).optional(), meaningEn: meaningEnInput.shape.text,
  notes: z.string().max(2000).optional(),
}).strict()).max(100000);
const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');

/** Owner maintenance only. Native reads/writes avoid hooks, DDL and application startup. */
export async function importMeaningEn(db: Db, input: unknown, options: {apply?: boolean; status?: 'DRAFT' | 'APPROVED'} = {}) {
  const rows = rowsSchema.parse(input);
  const status = z.enum(MEANING_STATUSES).parse(options.status ?? 'DRAFT');
  const collection = db.collection('dictionary_entries');
  const [entries, categories] = await Promise.all([
    collection.find({}, {projection: {_id: 1, word: 1, categoryId: 1, meaningEn: 1, updatedAt: 1, editorialReview: 1}}).toArray(),
    db.collection('categories').find({}, {projection: {_id: 1, name: 1, slug: 1}}).toArray(),
  ]);
  const byId = new Map(entries.map(entry => [String(entry._id), entry]));
  const byWord = new Map<string, typeof entries>();
  for (const entry of entries) {
    if (typeof entry.word !== 'string') continue;
    const key = normalize(entry.word);
    byWord.set(key, [...(byWord.get(key) ?? []), entry]);
  }
  const matches = rows.map(row => {
    if (row.entryId) return [byId.get(row.entryId.toLowerCase())].filter((value): value is typeof entries[number] => !!value);
    const candidates = byWord.get(normalize(row.word)) ?? [];
    if (!row.category) return candidates;
    const key = normalize(row.category);
    const ids = new Set(categories.filter(cat => [String(cat._id), cat.name, cat.slug].some(value => typeof value === 'string' && normalize(value) === key)).map(cat => String(cat._id)));
    return candidates.filter(entry => ids.has(String(entry.categoryId)));
  });
  const targetCounts = new Map<string, number>();
  for (const match of matches) if (match.length === 1) {
    const id = String(match[0]._id);
    targetCounts.set(id, (targetCounts.get(id) ?? 0) + 1);
  }
  const report = {matched: 0, unmatched: 0, ambiguous: 0, skippedExistingEditor: 0, modified: 0, conflicts: 0};
  for (let i = 0; i < rows.length; i++) {
    const match = matches[i];
    if (!match.length) {report.unmatched++; continue;}
    if (match.length !== 1 || targetCounts.get(String(match[0]._id)) !== 1) {report.ambiguous++; continue;}
    const entry = match[0];
    report.matched++;
    if (entry.meaningEn?.source === 'EDITOR') {report.skippedExistingEditor++; continue;}
    if (!options.apply) continue;
    const updatedAt = new Date();
    const version = entry.editorialReview?.version;
    if (entry.editorialReview && (!Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER)) {
      throw new Error('Invalid editorial version.');
    }
    // Compare the snapshot as well as the EDITOR guard so a concurrent human edit always wins.
    const result = await collection.updateOne({_id: entry._id, meaningEn: entry.meaningEn ?? {$exists: false},
      'meaningEn.source': {$ne: 'EDITOR'}, updatedAt: entry.updatedAt ?? {$exists: false},
      editorialReview: entry.editorialReview ?? {$exists: false}}, {$set: {
      meaningEn: {text: rows[i].meaningEn, source: 'AI_DRAFT', status, updatedAt}, updatedAt,
      ...(entry.editorialReview ? {editorialReview: {...entry.editorialReview, version: version + 1}} : {}),
    }});
    report.modified += result.modifiedCount;
    if (!result.matchedCount) report.conflicts++;
  }
  return report;
}

export async function runMeaningImport(source: NodeJS.ProcessEnv, args: string[], log = console.log) {
  const options = validateMeaningImportEnvironment(source, args);
  // Validate the entire input before connecting or writing anything.
  const rows = rowsSchema.parse(JSON.parse(readFileSync(path.resolve(options.input), 'utf8')));
  const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000,
    readPreference: 'primary', writeConcern: {w: 'majority'}});
  try {
    await client.connect();
    const report = await importMeaningEn(client.db(options.database), rows, options);
    log(`English meaning import ${options.target}: ${options.apply ? 'apply' : 'dry-run'}; matched=${report.matched}; unmatched=${report.unmatched}; ambiguous=${report.ambiguous}; skipped-existing-editor=${report.skippedExistingEditor}; modified=${report.modified}; conflicts=${report.conflicts}.`);
    return report.conflicts || report.unmatched || report.ambiguous ? 1 : 0;
  } finally {await client.close();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), options = parseMeaningImportArguments(args);
    const source = parse(readFileSync(path.resolve(options.envFile!)));
    process.exitCode = await runMeaningImport(source, args);
  }).catch(() => {
    console.error('English meaning import refused or failed; verify input, target, env file and confirmation. Connection details hidden.');
    process.exitCode = 1;
  });
}
