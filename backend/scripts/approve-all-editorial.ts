#!/usr/bin/env tsx
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';
import type {AnyBulkWriteOperation, ClientSession, Db, Document} from 'mongodb';
import {editorialMetadata, LegacyEditorialEntry} from '../src/services/editorial-metadata';
import {parseEditorialBackfillArguments, validateEditorialBackfillEnvironment} from './backfill-editorial-metadata';

function parseBulkApprovalArguments(args: string[]) {
  const remaining: string[] = [];
  let reviewerId: string | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--reviewer-id') {remaining.push(args[i]); continue;}
    if (reviewerId !== undefined || !/^[a-f\d]{24}$/i.test(args[i + 1] ?? '')) throw new Error('Invalid reviewer ID.');
    reviewerId = args[++i];
  }
  if (!reviewerId) throw new Error('Required --reviewer-id <24hex>.');
  return {...parseEditorialBackfillArguments(remaining), reviewerId, remaining};
}

export function validateBulkApprovalEnvironment(source: NodeJS.ProcessEnv, args: string[]) {
  const options = parseBulkApprovalArguments(args);
  validateEditorialBackfillEnvironment(source, options.remaining);
  return options;
}

type Entry = Document & LegacyEditorialEntry;
type Report = {scanned: number; eligible: number; modified: number; archived: number; alreadyApproved: number;
  skippedReportIds: string[]; byStatus: Record<string, number>; byReviewStatus: Record<string, number>; bySource: Record<string, number>};

/** Native collections avoid application startup, hooks and index DDL. Apply is atomic with its summary. */
export async function approveAllEditorial(db: Db, reviewerId: string, apply = false): Promise<Report> {
  if (!/^[a-f\d]{24}$/i.test(reviewerId)) throw new Error('Invalid reviewer ID.');
  const actor = new mongoose.mongo.ObjectId(reviewerId);
  const run = async (session?: ClientSession): Promise<Report> => {
    const reviewer = await db.collection('users').findOne({_id: actor, role: 'ADMIN', status: 'ACTIVE'}, {session, projection: {_id: 1}});
    if (!reviewer) throw new Error('Reviewer must be an existing ACTIVE ADMIN in the target database.');
    const report: Report = {scanned: 0, eligible: 0, modified: 0, archived: 0, alreadyApproved: 0,
      skippedReportIds: [], byStatus: {}, byReviewStatus: {}, bySource: {}};
    const collection = db.collection<Entry>('dictionary_entries');
    // One snapshot fixes the run's existing-entry set; new reports require a quiescent owner maintenance window.
    const cursor = collection.find({}, {session, batchSize: 50, maxTimeMS: 30000,
      projection: {_id: 1, status: 1, tags: 1, notes: 1, contentSource: 1, createdAt: 1,
        provenance: 1, editorialReview: 1, mediaRights: 1}});
    const reviewedAt = new Date();
    const processBatch = async (batch: Entry[]) => {
      const activeReports = await db.collection('contentreports').distinct('entryId', {
        entryId: {$in: batch.map(entry => entry._id)}, active: true, status: {$in: ['OPEN', 'IN_REVIEW']},
      }, {session, maxTimeMS: 5000});
      const reported = new Set(activeReports.map(id => String(id)));
      const writes: AnyBulkWriteOperation<Entry>[] = [];
      for (const entry of batch) {
        const metadata = editorialMetadata(entry);
        report.scanned++;
        const status = typeof entry.status === 'string' ? entry.status : 'UNKNOWN';
        report.byStatus[status] = (report.byStatus[status] ?? 0) + 1;
        const reviewStatus = metadata.editorialReview.status;
        report.byReviewStatus[reviewStatus] = (report.byReviewStatus[reviewStatus] ?? 0) + 1;
        const source = metadata.provenance.originalSource;
        report.bySource[source] = (report.bySource[source] ?? 0) + 1;
        if (status === 'ARCHIVED') {report.archived++; continue;}
        if (!['PUBLISHED', 'DRAFT'].includes(status)) continue;
        if (reported.has(String(entry._id))) {report.skippedReportIds.push(String(entry._id)); continue;}
        if (entry.editorialReview?.status === 'APPROVED') {report.alreadyApproved++; continue;}
        report.eligible++;
        if (!apply) continue;
        const version = metadata.editorialReview.version;
        if (!Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER) {
          throw new Error('Invalid editorial version; inspect legacy metadata before retrying.');
        }
        const updates: Document = {
          editorialReview: {status: 'APPROVED', version: version + 1, reviewerId: actor, reviewedAt,
            checklist: {meaning: true, example: true, videoMatch: true, rights: true},
            note: 'Duyệt hàng loạt theo quyết định chủ dự án 2026-12-09'},
        };
        if (entry.provenance == null) updates.provenance = metadata.provenance;
        if (metadata.mediaRights.state === 'UNKNOWN') {
          updates.mediaRights = {...metadata.mediaRights, state: 'OWNER_APPROVED', evidenceRef: 'owner-decision-2026-12-09'};
        } else if (entry.mediaRights == null) updates.mediaRights = metadata.mediaRights;
        writes.push({updateOne: {filter: {_id: entry._id}, update: {$set: updates}}});
      }
      if (writes.length) {
        const result = await collection.bulkWrite(writes, {session, ordered: true});
        if (result.modifiedCount !== writes.length) throw new Error('Bulk approval conflict; no changes committed.');
        report.modified += result.modifiedCount;
      }
    };
    try {
      let batch: Entry[] = [];
      for await (const entry of cursor) {
        batch.push(entry);
        if (batch.length === 50) {await processBatch(batch); batch = [];}
      }
      if (batch.length) await processBatch(batch);
    } finally {await cursor.close();}
    if (apply) await db.collection('audit_logs').insertOne({
      userId: actor, actorRole: 'ADMIN', action: 'ENTRY_UPDATE', severity: 'INFO', resourceType: 'DictionaryEntry',
      details: {operation: 'APPROVE_ALL_EDITORIAL', decision: 'owner-decision-2026-12-09', ...report},
      success: true, timestamp: reviewedAt, createdAt: reviewedAt,
    }, {session});
    return report;
  };
  if (!apply) return run();
  const session = db.client.startSession();
  try {
    return await session.withTransaction(() => run(session), {
      readConcern: {level: 'snapshot'}, writeConcern: {w: 'majority'}, readPreference: 'primary',
    });
  } finally {await session.endSession();}
}

export async function runBulkApproval(source: NodeJS.ProcessEnv, args: string[], log = console.log) {
  const options = validateBulkApprovalEnvironment(source, args);
  const client = new mongoose.mongo.MongoClient(source.MONGODB_URI!, {serverSelectionTimeoutMS: 15000,
    readPreference: 'primary', writeConcern: {w: 'majority'}});
  try {
    await client.connect();
    const report = await approveAllEditorial(client.db(options.database), options.reviewerId, options.apply);
    log(`Editorial bulk approval ${options.target}: ${options.apply ? 'apply' : 'dry-run'}; ${JSON.stringify(report)}`);
    return 0;
  } finally {await client.close();}
}

if (require.main === module) {
  Promise.resolve().then(async () => {
    const args = process.argv.slice(2), options = parseBulkApprovalArguments(args);
    const file = options.envFile ? path.resolve(options.envFile) : path.resolve(__dirname,
      options.target === 'test' ? '../.env.test.local' : '../.env.production.local');
    let source: NodeJS.ProcessEnv;
    try {source = parse(readFileSync(file));} catch {throw new Error('Unable to read env file.');}
    process.exitCode = await runBulkApproval(source, args);
  }).catch(() => {
    console.error('Editorial bulk approval refused or failed; verify target, env file, ACTIVE ADMIN reviewer and confirmation. Connection details hidden.');
    process.exitCode = 1;
  });
}
