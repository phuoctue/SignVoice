import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { DictionaryEntry } from '../src/models/DictionaryEntry.model';
import { Category } from '../src/models/Category.model';
import { User } from '../src/models/User.model';
import { Role } from '../src/models/Role.model';
import { AuditLog } from '../src/models/AuditLog.model';
import { publicDictionaryEntry } from '../src/services/dictionary.service';
import { ContentReport } from '../src/models/ContentReport.model';
import { LearningEvent } from '../src/models/LearningEvent.model';

let app: Awaited<ReturnType<typeof createApp>>;
let admin: string, reader: string, writer: string, user: string, actor: string;
let category: string, ai: string, draft: string;
const queue = '/api/v1/admin/dictionary/content-review';
const content = (id = ai) => `/api/v1/admin/dictionary/${id}/content`;
const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });
const checklist = {meaning: true, example: true, videoMatch: true, rights: true};

beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
  for (const name of ['admin', 'reader', 'writer', 'user']) {
    const email = `review-${name}@example.test`, password = 'ReviewFixture123!';
    const registered = await request(app).post('/api/v1/auth/register').send({email, password, displayName: `Review ${name}`}).expect(201);
    const id = registered.body.data.user.id;
    if (name === 'admin') {
      actor = id;
      await User.findByIdAndUpdate(id, {role: 'ADMIN'});
    } else if (name !== 'user') {
      const role = await Role.create({name, key: `REVIEW_${name.toUpperCase()}`,
        permissions: ['admin:access', `dictionary:${name === 'reader' ? 'read' : 'write'}`]});
      await User.findByIdAndUpdate(id, {role: 'ADMIN', customRoleId: role._id});
    }
    const token = (await request(app).post('/api/v1/auth/login').send({email, password}).expect(200)).body.data.tokens.accessToken;
    if (name === 'admin') admin = token;
    if (name === 'reader') reader = token;
    if (name === 'writer') writer = token;
    if (name === 'user') user = token;
  }
  category = String((await Category.create({name: 'Review category', slug: 'review-category'}))._id);
  const base = {definition: 'A valid definition.', videoUrl: 'https://example.test/sign.mp4', categoryId: category, createdBy: actor, status: 'PUBLISHED'};
  ai = String((await DictionaryEntry.create({...base, word: 'Review [AI]', contentSource: 'AI_DRAFT', contentReview: {needsReview: true}}))._id);
  draft = String((await DictionaryEntry.create({...base, word: 'Review draft', status: 'DRAFT', contentSource: 'AI_DRAFT', contentReview: {needsReview: false}}))._id);
  await DictionaryEntry.create([{...base, word: 'Review human', contentSource: 'HUMAN', contentReview: {needsReview: false}}, {...base, word: 'Review legacy'}]);
});
afterAll(disconnectDatabase);

describe('dictionary content review', () => {
  it('filters English drafts independently of Vietnamese review and fences cursors when English filters change', async () => {
    const base = {definition: 'Vietnamese definition.', videoUrl: 'https://example.test/sign.mp4', categoryId: category,
      createdBy: actor, status: 'PUBLISHED', editorialReview: {status: 'APPROVED', version: 0, checklist}};
    const entries = await DictionaryEntry.create([
      {...base, word: 'EN filter AI', meaningEn: {text: 'Hello', status: 'DRAFT', source: 'AI_DRAFT', updatedAt: new Date()}},
      {...base, word: 'EN filter editor', meaningEn: {text: 'Greeting', status: 'DRAFT', source: 'EDITOR', updatedAt: new Date()}},
      {...base, word: 'EN filter approved', meaningEn: {text: 'Welcome', status: 'APPROVED', source: 'AI_DRAFT', updatedAt: new Date()}},
      {...base, word: 'EN filter absent'},
    ]);
    try {
      const read = (query: Record<string, string | number>) => request(app).get(queue).set(auth()).query({search: 'EN filter', ...query});
      const page = (await read({meaningEnStatus: 'DRAFT', pageSize: 1}).expect(200)).body.data;
      expect(page.pagination.total).toBe(2);
      expect(page.items[0].meaningEn.status).toBe('DRAFT');
      expect(page.nextCursor).toBeTruthy();
      await read({meaningEnStatus: 'APPROVED', pageSize: 1, cursor: page.nextCursor}).expect(400);
      await read({meaningEnStatus: 'DRAFT', meaningEnSource: 'AI_DRAFT', pageSize: 1, cursor: page.nextCursor}).expect(400);
      const aiPage = (await read({meaningEnStatus: 'DRAFT', meaningEnSource: 'AI_DRAFT'}).expect(200)).body.data;
      expect(aiPage.items.map((row: {_id: string}) => row._id)).toEqual([String(entries[0]._id)]);
      expect(aiPage.pagination.total).toBe(1);
      await read({meaningEnStatus: 'AI_DRAFT'}).expect(400);
      await read({meaningEnSource: 'HUMAN'}).expect(400);
      await request(app).patch(content(String(entries[0]._id))).set(auth()).send({expectedVersion: 0,
        meaningEn: {text: 'A polite greeting', source: 'EDITOR', status: 'APPROVED'}}).expect(200);
      expect((await read({meaningEnStatus: 'DRAFT', meaningEnSource: 'AI_DRAFT'}).expect(200)).body.data.items).toEqual([]);
      expect((await DictionaryEntry.findById(entries[0]._id))?.editorialReview?.status).toBe('APPROVED');
    } finally {
      await DictionaryEntry.deleteMany({_id: {$in: entries.map(row => row._id)}});
    }
  });
  it('edits English meaning independently, exposes it and rejects unsafe or spoofed metadata', async () => {
    const entry = await DictionaryEntry.create({word: 'Nghĩa tiếng Anh', definition: 'Nghĩa tiếng Việt.',
      videoUrl: 'https://example.test/sign.mp4', categoryId: category, createdBy: actor, status: 'PUBLISHED',
      contentSource: 'AI_DRAFT', contentReview: {needsReview: true},
      editorialReview: {status: 'APPROVED', version: 4, checklist},
      mediaRights: {state: 'OWNER_APPROVED', evidenceRef: 'Owner fixture'}});
    const id = String(entry._id);
    const meaningEn = {text: '  A greeting  ', source: 'EDITOR', status: 'APPROVED'};
    const response = await request(app).patch(content(id)).set(auth()).send({expectedVersion: 4, meaningEn}).expect(200);
    expect(response.body.data).toMatchObject({meaningEn: {text: 'A greeting', source: 'EDITOR', status: 'APPROVED',
      updatedBy: actor, updatedAt: expect.any(String)}, editorialReview: {status: 'APPROVED', version: 5},
      contentSource: 'AI_DRAFT', contentReview: {needsReview: true}});
    for (const suffix of ['', '/popular', `/${id}`]) {
      const result = (await request(app).get(`/api/v1/dictionary${suffix}`).query({limit: 50}).expect(200)).body.data;
      const row = Array.isArray(result) ? result.find(row => row._id === id) : result;
      expect(row.meaningEn).toMatchObject({text: 'A greeting', source: 'EDITOR', status: 'APPROVED'});
      expect(row.meaningEn).not.toHaveProperty('updatedBy');
    }
    await request(app).patch(content(id)).set(auth()).send({expectedVersion: 4, meaningEn}).expect(409);
    for (const invalid of [{...meaningEn, text: ''}, {...meaningEn, text: 'x'.repeat(301)},
      {...meaningEn, text: '<b>Greeting</b>'}, {...meaningEn, text: 'hello\u0000world'},
      {...meaningEn, source: 'HUMAN'}, {...meaningEn, status: 'PUBLISHED'}, {...meaningEn, updatedBy: actor}]) {
      await request(app).patch(content(id)).set(auth()).send({meaningEn: invalid}).expect(400);
      await request(app).patch(`/api/v1/admin/dictionary/${id}`).set(auth()).send({meaningEn: invalid}).expect(400);
    }
    await request(app).patch(`/api/v1/admin/dictionary/${id}`).set(auth()).send({meaningEn: {...meaningEn, text: 'Hello'}}).expect(200);
    expect((await DictionaryEntry.findById(id))?.editorialReview?.status).toBe('APPROVED');
    expect((await request(app).get(queue).set(auth()).query({search: 'Nghĩa tiếng Anh'}).expect(200)).body.data.items[0].meaningEn.text).toBe('Hello');
    await DictionaryEntry.findByIdAndDelete(id);
  });
  it('keeps legacy metadata optional, validates enums and indexes the queue', async () => {
    const entry = new DictionaryEntry();
    expect(entry.contentSource).toBeNull();
    expect(entry.contentReview).toBeUndefined();
    entry.set('contentSource', 'UNKNOWN');
    expect(entry.validateSync()?.errors.contentSource).toBeDefined();
    expect(DictionaryEntry.schema.indexes().some(([keys]) => keys.contentSource === 1 && keys['contentReview.needsReview'] === 1)).toBe(true);
  });
  it('exposes only contentSource through the public DTO and public routes', async () => {
    const entry = await DictionaryEntry.findById(ai);
    expect(publicDictionaryEntry(entry!).contentSource).toBe('AI_DRAFT');
    for (const suffix of ['', '/popular', `/${ai}`]) {
      const response = await request(app).get(`/api/v1/dictionary${suffix}`).expect(200);
      const item = suffix === `/${ai}` ? response.body.data : response.body.data.find((row: {_id: string}) => row._id === ai);
      expect(item.contentSource).toBe('AI_DRAFT');
      expect(item).not.toHaveProperty('contentReview');
      expect(item).not.toHaveProperty('reviewedBy');
    }
  });
  it('enforces authentication, management and granular permissions', async () => {
    await request(app).get(queue).expect(401);
    await request(app).get(queue).set(auth(user)).expect(403);
    await request(app).get(queue).set(auth(writer)).expect(403);
    await request(app).patch(content()).expect(401);
    await request(app).patch(content()).set(auth(user)).send({markReviewed: true}).expect(403);
    await request(app).patch(content()).set(auth(reader)).send({markReviewed: true}).expect(403);
    // Preserve the existing published-content guard.
    await request(app).patch(content()).set(auth(writer)).send({markReviewed: true}).expect(403);
  });
  it('filters, paginates and counts groups across all matching rows', async () => {
    const response = await request(app).get(queue).set(auth(reader)).query({category, limit: 1, page: 2}).expect(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.pagination).toEqual({page: 2, limit: 1, total: 4, pages: 4});
    expect(response.body.data.counts).toEqual({byContentSource: {AI_DRAFT: 2, HUMAN: 1, UNKNOWN: 1}, byNeedsReview: {true: 1, false: 3}});
    const filtered = await request(app).get(queue).set(auth()).query({category, needsReview: 'false', contentSource: 'AI_DRAFT'}).expect(200);
    expect(filtered.body.data.items.map((row: {_id: string}) => row._id)).toEqual([draft]);
    const literal = await request(app).get(queue).set(auth()).query({category, search: '[AI]'}).expect(200);
    expect(literal.body.data.pagination.total).toBe(1);
    const legacy = await request(app).get(queue).set(auth()).query({category, contentSource: 'UNKNOWN'}).expect(200);
    expect(legacy.body.data.pagination.total).toBe(1);
  });
  it('rejects malformed query values, arrays and injection shapes', async () => {
    for (const query of ['needsReview=0', 'needsReview=false&needsReview=true', 'contentSource=OTHER', 'category=bad', 'page=0', 'limit=101', 'page[]=1', 'limit[]=1', 'search[$ne]=x']) {
      await request(app).get(`${queue}?${query}`).set(auth()).expect(400);
    }
  });
  it('rejects empty/no-op/unknown bodies, unsafe text and overlong values', async () => {
    for (const body of [{}, {markReviewed: false}, {contentSource: 'HUMAN'}, {contentReview: {needsReview: false}}, {markReviewed: 'true'},
      {definition: ' '}, {definition: 'x'.repeat(301)}, {usageExample: 'x'.repeat(201)},
      {definition: '<script>alert(1)</script>'}, {usageExample: '&lt;img src=x&gt;'},
      {definition: 'Visit https://example.com'}, {usageExample: 'javascript:alert(1)'}, {definition: 'Read example.com'}, {definition: 'hello\u0000world'}]) {
      await request(app).patch(content()).set(auth()).send(body).expect(400);
    }
    await request(app).patch(content('bad')).set(auth()).send({markReviewed: true}).expect(400);
    await request(app).patch(content(String(new Types.ObjectId()))).set(auth()).send({markReviewed: true}).expect(404);
  });
  it('trims text, marks HUMAN, records reviewer/audit and preserves publication', async () => {
    const response = await request(app).patch(content()).set(auth()).send({definition: '  Edited definition.  ', usageExample: ' Example. ', markReviewed: false}).expect(200);
    expect(response.body.data).toMatchObject({definition: 'Edited definition.', usageExample: 'Example.', status: 'PUBLISHED', contentSource: 'HUMAN',
      lastModifiedBy: actor, contentReview: {needsReview: false, reviewedBy: actor, reviewedAt: expect.any(String)}});
    const log = await AuditLog.findOne({resourceId: ai, action: 'ENTRY_UPDATE'});
    expect(String(log?.userId)).toBe(actor);
    expect(log?.details).toMatchObject({contentReview: true, fields: ['definition', 'usageExample']});
    const publicItem = (await request(app).get(`/api/v1/dictionary/${ai}`).expect(200)).body.data;
    expect(publicItem.contentSource).toBe('HUMAN');
    expect(publicItem).not.toHaveProperty('contentReview');
  });
  it('marks reviewed without text edits and permits writers on drafts', async () => {
    const before = await DictionaryEntry.findById(draft);
    const response = await request(app).patch(content(draft)).set(auth(writer)).send({markReviewed: true, checklist,
      mediaRights: {state: 'OWNER_APPROVED', evidenceRef: 'Owner decision review fixture'}}).expect(200);
    expect(response.body.data).toMatchObject({definition: before!.definition, status: 'DRAFT', contentSource: 'HUMAN', contentReview: {needsReview: false}});
  });
  it('rolls back the content edit if its audit write fails', async () => {
    const before = await DictionaryEntry.findById(ai);
    const audit = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable') as never);
    try {
      await request(app).patch(content()).set(auth()).send({definition: 'Must not persist.'}).expect(500);
    } finally { audit.mockRestore(); }
    const after = await DictionaryEntry.findById(ai);
    expect(after!.definition).toBe(before!.definition);
    expect(after!.editorialReview).toEqual(before!.editorialReview);
    expect(after!.provenance).toEqual(before!.provenance);
  });
  it('derives legacy provenance without writes and sorts reported, hard, unreviewed, unknown source', async () => {
    const base = {definition: 'Queue fixture meaning.', videoUrl: 'https://example.test/sign.mp4', categoryId: category, createdBy: actor};
    const rows = await DictionaryEntry.create([
      {...base, word: 'Priority report', tags: ['vsl400'], contentSource: 'AI_DRAFT'},
      {...base, word: 'Priority hard', tags: ['viesign-10k']},
      {...base, word: 'Priority unreviewed', contentSource: 'HUMAN'},
      {...base, word: 'Priority unknown', editorialReview: {status: 'CHANGES_REQUESTED', version: 2}},
    ]);
    await ContentReport.create({entryId: rows[0]._id, reporterId: actor, reason: 'INCORRECT_VIDEO'});
    await LearningEvent.create({entryId: rows[1]._id, userId: actor, topicId: category, topicName: 'Review', kind: 'PRACTICE', score: 0});
    const first = await request(app).get(queue).set(auth()).query({search: 'Priority', pageSize: 2}).expect(200);
    expect(first.body.data.items.map((row: {word: string}) => row.word)).toEqual(['Priority report', 'Priority hard']);
    expect(first.body.data.items[0]).toMatchObject({provenance: {originalSource: 'VSL400'}, editorialReview: {status: 'UNREVIEWED', version: 0},
      mediaRights: {state: 'UNKNOWN', evidenceRef: 'docs/licenses/VSL400.md'}, priorityReason: 'REPORTED'});
    expect((await DictionaryEntry.collection.findOne({_id: rows[0]._id}))?.provenance).toBeUndefined();
    const second = await request(app).get(queue).set(auth()).query({search: 'Priority', pageSize: 2, cursor: first.body.data.nextCursor}).expect(200);
    expect(second.body.data.items.map((row: {word: string}) => row.word)).toEqual(['Priority unreviewed', 'Priority unknown']);
    expect(second.body.data.nextCursor).toBeNull();
    const filtered = await request(app).get(queue).set(auth()).query({search: 'Priority', reviewStatus: 'UNREVIEWED', rights: 'UNKNOWN', source: 'VSL400'}).expect(200);
    expect(filtered.body.data.items.map((row: {word: string}) => row.word)).toEqual(['Priority report']);
    for (const query of [{pageSize: 51}, {limit: 51}, {cursor: 'bad'}, {rights: 'ALLOWED'}, {reviewStatus: 'DONE'},
      {search: 'different', cursor: first.body.data.nextCursor}]) await request(app).get(queue).set(auth()).query(query).expect(400);
  });
  it('approves with evidence and checklist, preserves original source and rejects stale reviewer writes', async () => {
    const entry = await DictionaryEntry.create({word: 'Versioned review', definition: 'Original meaning.', videoUrl: 'https://example.test/sign.mp4',
      categoryId: category, createdBy: actor, tags: ['vsl400'], contentSource: 'AI_DRAFT'});
    const id = String(entry._id);
    await request(app).patch(content(id)).set(auth()).send({expectedVersion: 0, status: 'APPROVED', checklist}).expect(422);
    const response = await request(app).patch(content(id)).set(auth()).send({expectedVersion: 0, status: 'APPROVED', checklist,
      mediaRights: {state: 'OWNER_APPROVED', evidenceRef: 'Owner waiver fixture'}, note: 'Checked by reviewer'}).expect(200);
    expect(response.body.data).toMatchObject({provenance: {originalSource: 'VSL400'}, editorialReview: {status: 'APPROVED', version: 1,
      reviewerId: actor, reviewedAt: expect.any(String), checklist, note: 'Checked by reviewer'}});
    await request(app).patch(content(id)).set(auth()).send({expectedVersion: 0, note: 'Stale second reviewer'}).expect(409);
    await request(app).patch(content(id)).set(auth()).send({expectedVersion: 1, definition: 'Edited after approval.'}).expect(200);
    const saved = await DictionaryEntry.findById(id);
    expect(saved?.toObject()).toMatchObject({provenance: {originalSource: 'VSL400'}, editorialReview: {status: 'UNREVIEWED', version: 2}});
    const logs = await AuditLog.find({resourceId: id}).sort({timestamp: 1});
    expect(logs).toHaveLength(2);
    expect(logs[1].details).toMatchObject({reviewInvalidated: true, reason: 'CONTENT_CHANGED'});
    await request(app).patch(content(id)).set(auth()).send({reviewerId: actor, expectedVersion: 2, note: 'spoof'}).expect(400);
  });
  it('allows only one concurrent versioned writer and flags compatibility writes', async () => {
    const entry = await DictionaryEntry.create({word: 'Concurrent review', definition: 'Concurrent meaning.', videoUrl: 'https://example.test/sign.mp4', categoryId: category, createdBy: actor});
    const results = await Promise.all(['First review', 'Second review'].map((note, index) => request(app).patch(content(String(entry._id)))
      .set(auth(index ? writer : admin)).send({expectedVersion: 0, note})));
    expect(results.map(row => row.status).sort()).toEqual([200, 409]);
    await request(app).patch(content(String(entry._id))).set(auth()).send({note: 'Old client write'}).expect(200);
    expect((await AuditLog.findOne({resourceId: entry._id, 'details.unversionedWrite': true}))?.details).toMatchObject({unversionedWrite: true});
  });
  it('invalidates approval on existing admin and staff media/text edit paths without erasing provenance', async () => {
    for (const prefix of ['/api/v1/admin/dictionary', '/api/v1/staff/content', '/api/v1/dictionary']) {
      const entry = await DictionaryEntry.create({word: 'Existing write path', definition: 'Before media edit.', videoUrl: 'https://example.test/old.mp4',
        categoryId: category, createdBy: actor, contentSource: 'AI_DRAFT', tags: ['dictnew'], editorialReview: {status: 'APPROVED', version: 3, checklist},
        provenance: {originalSource: 'VSL400', sourceRef: 'Preserved origin'}, mediaRights: {state: 'CLEARED', evidenceRef: 'License fixture'}});
      await request(app).patch(`${prefix}/${entry._id}`).set(auth()).send({videoUrl: 'https://example.test/changed.mp4'}).expect(200);
      const result = await DictionaryEntry.findById(entry._id);
      expect(result?.toObject()).toMatchObject({provenance: {originalSource: 'VSL400', sourceRef: 'Preserved origin'},
        editorialReview: {status: 'UNREVIEWED', version: 4, checklist: {meaning: false, example: false, videoMatch: false, rights: false}}});
      expect((await AuditLog.findOne({resourceId: entry._id}))?.details).toMatchObject({reviewInvalidated: true, reason: 'CONTENT_CHANGED'});
    }
  });
  it('rejects incomplete approval and handles updatedAt cursor ties without duplicate rows', async () => {
    const entry = await DictionaryEntry.create({word: 'Approval safeguards', definition: 'Approval fixture meaning.', videoUrl: 'https://example.test/sign.mp4',
      categoryId: category, createdBy: actor, referenceMissing: true});
    const mediaRights = {state: 'CLEARED', evidenceRef: 'License fixture'};
    await request(app).patch(content(String(entry._id))).set(auth()).send({expectedVersion: 0, status: 'APPROVED', checklist, mediaRights}).expect(422);
    await DictionaryEntry.updateOne({_id: entry._id}, {$set: {referenceMissing: false}});
    for (const body of [{status: 'APPROVED', checklist: {...checklist, videoMatch: false}, mediaRights},
      {markReviewed: true}, {markReviewed: true, status: 'CHANGES_REQUESTED', checklist, mediaRights},
      {status: 'APPROVED', checklist, mediaRights: {state: 'RESTRICTED', evidenceRef: 'License fixture'}}]) {
      await request(app).patch(content(String(entry._id))).set(auth()).send({...body, expectedVersion: 0}).expect(422);
    }
    const tied = await DictionaryEntry.create([1, 2, 3].map(index => ({word: `Tied queue ${index}`, definition: 'Tie cursor meaning.',
      videoUrl: 'https://example.test/sign.mp4', categoryId: category, createdBy: actor})));
    await DictionaryEntry.collection.updateMany({_id: {$in: tied.map(row => row._id)}}, {$set: {updatedAt: new Date('2026-01-01T00:00:00Z')}});
    let cursor: string | undefined;
    const seen: string[] = [];
    do {
      const response = await request(app).get(queue).set(auth()).query({search: 'Tied queue', pageSize: 1, sort: 'updatedAt', ...(cursor ? {cursor} : {})}).expect(200);
      seen.push(response.body.data.items[0]._id);
      cursor = response.body.data.nextCursor;
    } while (cursor);
    expect(seen).toEqual(tied.map(row => String(row._id)));
  });
});
