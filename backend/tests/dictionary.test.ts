import {legacyGuestResponse} from './guest-fixture';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Application } from 'express';
import { Types } from 'mongoose';
import { Category } from '../src/models/Category.model';
import { DictionaryEntry } from '../src/models/DictionaryEntry.model';
import { User } from '../src/models/User.model';
import { Favorite } from '../src/models/Favorite.model';
import { SearchHistory } from '../src/models/SearchHistory.model';

let app: Application;
let entryId: Types.ObjectId;
let publicEntry: Record<string, unknown>;
let publicCategory: {_id: string; name: string; slug: string};
let userId: string;
let userToken: string;
let staffToken: string;
const dictionaryPath = '/api/v1/dictionary';

beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
  async function register(email: string, displayName: string) {
    const response = await request(app).post('/api/v1/auth/register')
      .send({email, displayName, password: 'DictionaryFixture123'}).expect(201);
    return response.body.data;
  }
  const user = await register('reader@example.test', 'Dictionary Reader');
  const staff = await register('author@example.test', 'Dictionary Author');
  await User.findByIdAndUpdate(staff.user.id, {role: 'STAFF'});
  userId = user.user.id;
  userToken = user.tokens.accessToken;
  staffToken = staff.tokens.accessToken;
  const category = await Category.create({name: 'Greetings', slug: 'greetings', icon: 'hello'});
  const fixture = {
    word: 'Xin chào', definition: 'Lời chào khi gặp mặt.',
    categoryId: category._id,
    difficulty: 'BEGINNER', tags: ['greeting'], usageExample: 'Xin chào bạn!',
    videoUrl: 'https://example.test/sign.mp4',
    thumbnailUrl: 'https://example.test/sign.jpg', imageUrls: ['https://example.test/frame.jpg'],
    aliases: ['Chào bạn'], relatedWords: [{entryId: new Types.ObjectId(), relationshipType: 'RELATED'}],
    referenceMissing: false, status: 'PUBLISHED', rejectionReason: 'Internal review reason',
    notes: 'Raise your hand to greet.', createdBy: staff.user.id, lastModifiedBy: user.user.id,
    viewCount: 3, favoriteCount: 2, publishedAt: new Date('2026-01-01'),
  };
  entryId = (await DictionaryEntry.create(fixture))._id;
  publicCategory = {_id: String(category._id), name: category.name, slug: category.slug};
  publicEntry = {
    _id: String(entryId), word: fixture.word, definition: fixture.definition,
    contentSource: null, reviewStatus: null,
    signTemplate: null, cameraExempt: false, captionRegion: 'unknown',
    categoryId: {...publicCategory, icon: category.icon},
    difficulty: fixture.difficulty, tags: fixture.tags, usageExample: fixture.usageExample, notes: fixture.notes,
    videoUrl: fixture.videoUrl, thumbnailUrl: fixture.thumbnailUrl, imageUrls: fixture.imageUrls,
  };
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('Dictionary API', () => {
  it.each(['UNREVIEWED', 'CHANGES_REQUESTED', 'APPROVED'])('discloses %s without editorial identity or notes', async status => {
    await DictionaryEntry.updateOne({_id: entryId}, {$set: {editorialReview: {
      status, version: 2, reviewerId: userId, note: 'private editorial note',
    }}});
    try {
      for (const suffix of ['', '/popular', `/${entryId}`]) {
        const response = await request(app).get(dictionaryPath + suffix).expect(200);
        expect(suffix === `/${entryId}` ? response.body.data : response.body.data[0])
          .toEqual({...publicEntry, reviewStatus: status});
      }
    } finally {
      await DictionaryEntry.updateOne({_id: entryId}, {$unset: {editorialReview: ''}});
    }
  });
  it.each(['', '/popular', '/:id'])('returns only public fields on GET /dictionary%s', async suffix => {
    const response = await request(app).get(dictionaryPath + suffix.replace(':id', String(entryId))).expect(200);
    expect(suffix === '/:id' ? response.body.data : response.body.data[0]).toEqual(publicEntry);
  });

  it('uses the public projection for signed-in readers', async () => {
    const response = await request(app).get(`${dictionaryPath}/${entryId}`)
      .set('Authorization', `Bearer ${userToken}`).expect(200);
    expect(response.body.data).toEqual(publicEntry);
  });

  it('retains the staff shape for authorized list and detail requests', async () => {
    const list = await request(app).get(dictionaryPath)
      .set('Authorization', `Bearer ${staffToken}`).expect(200);
    expect(list.body.data[0]).toMatchObject({
      notes: publicEntry.notes, rejectionReason: 'Internal review reason',
      createdBy: expect.any(String), lastModifiedBy: expect.any(String), __v: 0,
    });
    const detail = await request(app).get(`${dictionaryPath}/${entryId}`)
      .set('Authorization', `Bearer ${staffToken}`).expect(200);
    expect(detail.body.data).toMatchObject({
      notes: publicEntry.notes, rejectionReason: 'Internal review reason',
      createdBy: {_id: list.body.data[0].createdBy, displayName: 'Dictionary Author'},
      lastModifiedBy: list.body.data[0].lastModifiedBy, __v: 0,
    });
    for (const response of [list, detail]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers.vary).toContain('Authorization');
    }
    const moderation = await request(app).get(`/api/v1/staff/content/${entryId}`)
      .set('Authorization', `Bearer ${staffToken}`).expect(200);
    expect(moderation.body.data).toMatchObject({
      notes: publicEntry.notes, rejectionReason: 'Internal review reason',
      createdBy: {_id: list.body.data[0].createdBy, displayName: 'Dictionary Author'},
    });
  });

  it.each(['user', 'guest'])('projects saved dictionary entries for a %s', async account => {
    let owner = userId;
    let token = userToken;
    if (account === 'guest') {
      const guest = await legacyGuestResponse();
      owner = guest.body.data.user.id;
      token = guest.body.data.tokens.accessToken;
    }
    const auth = {Authorization: `Bearer ${token}`};
    const favorite = await Favorite.create({userId: owner, entryId, notes: 'My favorite'});
    const history = await SearchHistory.findOneAndUpdate({userId: owner, entryId},
      {$set: {viewedAt: new Date()}}, {upsert: true, new: true}).orFail();
    const unavailable = await SearchHistory.create({userId: owner, entryId: new Types.ObjectId()});
    const expectedEntry = {...publicEntry, categoryId: publicCategory};

    const [favorites, views] = await Promise.all([
      request(app).get('/api/v1/favorites').set(auth).expect(200),
      request(app).get('/api/v1/history').set(auth).expect(200),
    ]);
    expect(favorites.body.pagination).toEqual({total: 1, limit: 20, skip: 0});
    expect.soft(favorites.body.data).toEqual([{
      _id: favorite.id, id: favorite.id, userId: owner, entryId: String(entryId), entry: expectedEntry,
      notes: favorite.notes, createdAt: favorite.createdAt.toISOString(),
    }]);

    expect(views.body.data).toHaveLength(2);
    expect(views.body.data).toEqual(expect.arrayContaining([
      {
        _id: history.id, userId: owner, entryId: expectedEntry,
        viewedAt: history.viewedAt.toISOString(), createdAt: history.createdAt.toISOString(),
      },
      {
        _id: unavailable.id, userId: owner, entryId: null,
        viewedAt: unavailable.viewedAt.toISOString(), createdAt: unavailable.createdAt.toISOString(),
      },
    ]));
  });

  const forwardingHeaders = ['X-Forwarded-For', 'Forwarded', 'X-Real-IP', 'CF-Connecting-IP', 'True-Client-IP'];
  it.each(['direct prefetch', 'ordinary view', 'non-loopback peer', ...forwardingHeaders])(
    'updates view count only for ordinary traffic (%s)', async mode => {
      const target = mode === 'non-loopback peer' ? (req: Parameters<Application>[0], res: Parameters<Application>[1]) => {
        Object.defineProperty(req.socket, 'remoteAddress', {value: '192.0.2.10'});
        app(req, res);
      } : app;
      const before = (await DictionaryEntry.findById(entryId).orFail()).viewCount;
      const increment = vi.spyOn(DictionaryEntry.prototype, 'incrementViewCount');
      try {
        const get = request(target).get(`${dictionaryPath}/${entryId}`);
        if (mode !== 'ordinary view') get.set('X-SignVoice-Prefetch', '1');
        if (forwardingHeaders.includes(mode)) get.set(mode, '192.0.2.10');
        await get.expect(200);
        const expectedIncrement = mode === 'direct prefetch' ? 0 : 1;
        expect(increment).toHaveBeenCalledTimes(expectedIncrement);
        await increment.mock.results[0]?.value;
        expect((await DictionaryEntry.findById(entryId).orFail()).viewCount).toBe(before + expectedIncrement);
      } finally {
        increment.mockRestore();
      }
    },
  );

  describe('GET /api/v1/dictionary', () => {
    it('should get published dictionary entries', async () => {
      const response = await request(app)
        .get('/api/v1/dictionary')
        .expect(200);
      
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
    
    it('should support pagination', async () => {
      const response = await request(app)
        .get('/api/v1/dictionary?limit=5&skip=0')
        .expect(200);
      
      expect(response.body.success).toBe(true);
      expect(response.body.pagination).toBeDefined();
    });
  });
  
  describe('GET /api/v1/dictionary/popular', () => {
    it('should get popular entries', async () => {
      const response = await request(app)
        .get('/api/v1/dictionary/popular')
        .expect(200);
      
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });
  
  describe('GET /api/v1/categories', () => {
    it('should get active categories', async () => {
      const response = await request(app)
        .get('/api/v1/categories')
        .expect(200);
      
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });
});
