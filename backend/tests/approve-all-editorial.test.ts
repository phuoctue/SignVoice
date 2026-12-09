import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import mongoose, {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {approveAllEditorial, validateBulkApprovalEnvironment} from '../scripts/approve-all-editorial';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);
const reviewerId = new Types.ObjectId();
const db = () => mongoose.connection.db!;
const entries = () => db().collection('dictionary_entries');
beforeEach(async () => {
  await Promise.all(['dictionary_entries', 'contentreports', 'users', 'audit_logs'].map(name => db().collection(name).deleteMany({})));
  await db().collection('users').insertOne({_id: reviewerId, role: 'ADMIN', status: 'ACTIVE'});
});

describe('owner bulk editorial approval', () => {
  it('dry-run reports status/source counts and writes neither entries nor audit', async () => {
    await entries().insertMany([{status: 'PUBLISHED', tags: ['vsl400'], contentSource: 'AI_DRAFT'}, {status: 'ARCHIVED'}]);
    const before = await entries().find().toArray();
    expect(await approveAllEditorial(db(), reviewerId.toHexString())).toMatchObject({
      scanned: 2, eligible: 1, modified: 0, byStatus: {PUBLISHED: 1, ARCHIVED: 1}, bySource: {VSL400: 1, UNKNOWN: 1},
      byReviewStatus: {UNREVIEWED: 2},
    });
    expect(await entries().find().toArray()).toEqual(before);
    expect(await db().collection('audit_logs').countDocuments()).toBe(0);
  });

  it('approves batches, preserves content and rights decisions, then changes zero on rerun', async () => {
    const createdAt = new Date('2025-01-02T03:04:05Z');
    await entries().insertMany(Array.from({length: 53}, (_, index) => ({
      status: index % 2 ? 'DRAFT' : 'PUBLISHED', word: `word-${index}`, definition: 'Unchanged definition',
      contentSource: 'AI_DRAFT', contentReview: {needsReview: true}, tags: ['vsl400'], createdAt,
      ...(index === 1 ? {mediaRights: {state: 'RESTRICTED', evidenceRef: 'restricted evidence'},
        editorialReview: {status: 'CHANGES_REQUESTED', version: 7}} : {}),
      ...(index === 2 ? {mediaRights: {state: 'CLEARED', evidenceRef: 'clear evidence'},
        provenance: {originalSource: 'HUMAN', sourceRef: 'keep source'}} : {}),
    })));
    const before = await entries().find().toArray();
    expect(await approveAllEditorial(db(), reviewerId.toHexString(), true)).toMatchObject({eligible: 53, modified: 53});
    const after = await entries().find().toArray();
    for (const [index, entry] of after.entries()) {
      expect(entry).toMatchObject({...before[index], editorialReview: {status: 'APPROVED', version: index === 1 ? 8 : 1,
        reviewerId, reviewedAt: expect.any(Date), checklist: {meaning: true, example: true, videoMatch: true, rights: true},
        note: 'Duyệt hàng loạt theo quyết định chủ dự án 2026-12-09'}});
    }
    expect(after[0]).toMatchObject({provenance: {originalSource: 'VSL400', importedAt: createdAt},
      mediaRights: {state: 'OWNER_APPROVED', evidenceRef: 'owner-decision-2026-12-09'}});
    expect(after[1].mediaRights).toEqual({state: 'RESTRICTED', evidenceRef: 'restricted evidence'});
    expect(after[2].mediaRights).toEqual({state: 'CLEARED', evidenceRef: 'clear evidence'});
    expect(after[2].provenance).toEqual({originalSource: 'HUMAN', sourceRef: 'keep source'});
    expect(await approveAllEditorial(db(), reviewerId.toHexString(), true)).toMatchObject({eligible: 0, modified: 0});
    expect(await entries().find().toArray()).toEqual(after);
    const audits = await db().collection('audit_logs').find().toArray();
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({action: 'ENTRY_UPDATE', userId: reviewerId, actorRole: 'ADMIN', success: true,
      details: {operation: 'APPROVE_ALL_EDITORIAL', modified: 53}});
    expect(audits[1].details.modified).toBe(0);
  });

  it('leaves archived, approved, and open/in-review reported entries byte-for-byte unchanged', async () => {
    const ids = Array.from({length: 6}, () => new Types.ObjectId());
    await entries().insertMany(ids.map((_id, index) => ({_id, status: index === 0 ? 'ARCHIVED' : 'PUBLISHED',
      ...(index === 1 ? {editorialReview: {status: 'APPROVED', version: 9}} : {})})));
    await db().collection('contentreports').insertMany([
      {entryId: ids[2], status: 'OPEN', active: true}, {entryId: ids[3], status: 'IN_REVIEW', active: true},
      {entryId: ids[4], status: 'RESOLVED', active: false}, {entryId: ids[5], status: 'REJECTED', active: false},
    ]);
    const before = await entries().find().toArray();
    const report = await approveAllEditorial(db(), reviewerId.toHexString(), true);
    expect(report).toMatchObject({modified: 2, archived: 1, alreadyApproved: 1});
    expect(report.skippedReportIds.sort()).toEqual([ids[2], ids[3]].map(id => id.toHexString()).sort());
    expect((await entries().find().toArray()).slice(0, 4)).toEqual(before.slice(0, 4));
  });

  it.each([{role: 'USER', status: 'ACTIVE'}, {role: 'STAFF', status: 'ACTIVE'},
    {role: 'ADMIN', status: 'SUSPENDED'}, {role: 'ADMIN', status: 'DELETED'}])('refuses reviewer %j before writes', async user => {
    await db().collection('users').updateOne({_id: reviewerId}, {$set: user});
    await entries().insertOne({status: 'PUBLISHED'});
    await expect(approveAllEditorial(db(), reviewerId.toHexString(), true)).rejects.toThrow(/ACTIVE ADMIN/);
    expect((await entries().findOne())?.editorialReview).toBeUndefined();
    expect(await db().collection('audit_logs').countDocuments()).toBe(0);
  });

  it('requires a valid existing reviewer even for dry-run', async () => {
    for (const id of ['bad', new Types.ObjectId().toHexString()]) {
      await expect(approveAllEditorial(db(), id)).rejects.toThrow(/reviewer|ACTIVE ADMIN/);
    }
  });

  it('rolls back earlier batches when a later legacy version is invalid', async () => {
    await entries().insertMany(Array.from({length: 51}, (_, index) => ({status: 'PUBLISHED',
      ...(index === 50 ? {editorialReview: {status: 'UNREVIEWED', version: Number.MAX_SAFE_INTEGER}} : {}),
    })));
    const before = await entries().find().toArray();
    await expect(approveAllEditorial(db(), reviewerId.toHexString(), true)).rejects.toThrow(/version/);
    expect(await entries().find().toArray()).toEqual(before);
    expect(await db().collection('audit_logs').countDocuments()).toBe(0);
  });

  it('rolls back approvals if the summary audit cannot be written', async () => {
    await entries().insertOne({status: 'PUBLISHED'});
    await db().command({collMod: 'audit_logs', validator: {action: 'DISALLOW_ALL_AUDITS'}});
    try {
      await expect(approveAllEditorial(db(), reviewerId.toHexString(), true)).rejects.toThrow();
      expect((await entries().findOne())?.editorialReview).toBeUndefined();
      expect(await db().collection('audit_logs').countDocuments()).toBe(0);
    } finally {await db().command({collMod: 'audit_logs', validator: {}});}
  });

  it('pins targets and confirmations offline and rejects malformed arguments', () => {
    const prod = {MONGODB_URI: 'mongodb+srv://fixture:fixture@cluster0.mkxvifd.mongodb.net/signvoice'};
    const test = {MONGODB_URI: 'mongodb+srv://fixture:fixture@test-fixture.mongodb.net/signvoice_test', TEST_ATLAS_CLUSTER_HOST: 'test-fixture.mongodb.net'};
    const args = ['--target', 'production', '--reviewer-id', reviewerId.toHexString()];
    expect(validateBulkApprovalEnvironment(prod, args).apply).toBe(false);
    expect(validateBulkApprovalEnvironment(test, ['--target', 'test', '--reviewer-id', reviewerId.toHexString(),
      '--apply', '--confirm', 'signvoice_test']).apply).toBe(true);
    for (const extra of [['--apply'], ['--apply', '--confirm', 'signvoice_test'], ['--apply', '--dry-run', '--confirm', 'signvoice'],
      ['--reviewer-id', reviewerId.toHexString()], ['--unknown'], ['--confirm', 'signvoice', '--confirm', 'signvoice']]) {
      expect(() => validateBulkApprovalEnvironment(prod, [...args, ...extra])).toThrow();
    }
    expect(() => validateBulkApprovalEnvironment(prod, ['--target', 'production'])).toThrow();
    expect(() => validateBulkApprovalEnvironment(prod, ['--target', 'production', '--reviewer-id', 'bad'])).toThrow();
    for (const MONGODB_URI of ['mongodb://127.0.0.1/signvoice', prod.MONGODB_URI + '?tls=false',
      prod.MONGODB_URI.replace('/signvoice', '/signvoice_test'), prod.MONGODB_URI.replace('cluster0.mkxvifd', 'other')]) {
      expect(() => validateBulkApprovalEnvironment({MONGODB_URI}, args)).toThrow();
    }
    expect(() => validateBulkApprovalEnvironment(prod, ['--target', 'test', '--reviewer-id', reviewerId.toHexString()])).toThrow();
    expect(() => validateBulkApprovalEnvironment({...test, TEST_ATLAS_CLUSTER_HOST: 'other.mongodb.net'},
      ['--target', 'test', '--reviewer-id', reviewerId.toHexString()])).toThrow();
  });
});
