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

let app: Awaited<ReturnType<typeof createApp>>;
let admin: string, reader: string, writer: string, user: string, actor: string;
let category: string, ai: string, draft: string;
const queue = '/api/v1/admin/dictionary/content-review';
const content = (id = ai) => `/api/v1/admin/dictionary/${id}/content`;
const auth = (token = admin) => ({ Authorization: `Bearer ${token}` });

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
    const response = await request(app).patch(content(draft)).set(auth(writer)).send({markReviewed: true}).expect(200);
    expect(response.body.data).toMatchObject({definition: before!.definition, status: 'DRAFT', contentSource: 'HUMAN', contentReview: {needsReview: false}});
  });
  it('rolls back the content edit if its audit write fails', async () => {
    const before = await DictionaryEntry.findById(ai);
    const audit = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable') as never);
    try {
      await request(app).patch(content()).set(auth()).send({definition: 'Must not persist.'}).expect(500);
    } finally { audit.mockRestore(); }
    expect((await DictionaryEntry.findById(ai))!.definition).toBe(before!.definition);
  });
});
