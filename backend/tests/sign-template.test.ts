import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import express from 'express';
import request from 'supertest';
import { createSignMediaRouter } from '../src/routes/sign-media.routes';
import { DictionaryEntry } from '../src/models/DictionaryEntry.model';
import { publicDictionaryEntry } from '../src/services/dictionary.service';
import { withAvailableMedia, topicWords } from '../src/services/learning.service';
import { Category } from '../src/models/Category.model';
import { TopicEnrollment } from '../src/models/Learning.model';
import { Types } from 'mongoose';
import { cameraPolicy } from '../src/services/camera-practice.service';

const id = 'a'.repeat(64);
const url = `/sign-media/${id}.mp4`;
const query = (value: unknown) => ({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(value) });
let folder: string;
function fixture(status = 'READY', extra = {}) {
  const bytes = JSON.stringify({ version: 1, mediaId: id, features: { data: 'fixture' } });
  writeFileSync(path.join(folder, `${id}.json`), bytes);
  writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ version: 1, media: {
    [id]: { status, processed: true, templateFile: `${id}.json`,
      templateSha256: createHash('sha256').update(bytes).digest('hex'), ...extra },
  } }));
  return bytes;
}
const app = () => express().use('/sign-media', createSignMediaRouter(folder));
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'signvoice-template-'));
  vi.stubEnv('CAMERA_TEMPLATE_DIR', folder);
  vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'READY');
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); rmSync(folder, { recursive: true, force: true }); });

describe('published sign templates', () => {
  it.each(['FAILED', 'ABSENT'])('keeps %s template null in both DTOs without granting exemption', status => {
    if (status === 'FAILED') fixture('FAILED');
    const entry = { word: 'ordinary', videoUrl: url };
    expect(publicDictionaryEntry({ toJSON: () => entry } as never)).toMatchObject({ signTemplate: null, cameraExempt: false });
    expect(withAvailableMedia(entry)).toMatchObject({ signTemplate: null, cameraExempt: false });
  });
  it.each([
    '3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af',
    'c46991198677936b271892ec07afe2feea6aa47801e45d1a8702c865dbb4a43a',
    'a46e6c6eae5bfac2c06ac2690ccf1f7681face0b34bc989aae9522f9ab358f5d',
    '95eae541905120bdc41c14adb4437ac1895b4d90bf5b5e790564fcc8ba548f24',
    '909291873c54ad87aae2a3e57badc9cbe360da0a66be3c24200b842a46971b7c',
    'f48ebf2290a3c323825aa5090dc037537016848d5c9440001edefc9c11106af3',
  ])('exempts the approved gesture %s only with an exact managed media suffix', mediaId => {
    const videoUrl = `https://old.example/sign-media/${mediaId}.mp4`;
    expect(withAvailableMedia({ videoUrl }).cameraExempt).toBe(true);
    expect(withAvailableMedia({ videoUrl: `${videoUrl}.evil` }).cameraExempt).toBe(false);
  });
  it('uses the explicit media key across origins rather than the word or null template', () => {
    const entry = { word: 'bất động', videoUrl: 'https://old.example/sign-media/3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af.mp4' };
    expect(withAvailableMedia(entry)).toMatchObject({ signTemplate: null, cameraExempt: true });
    expect(publicDictionaryEntry({ toJSON: () => entry } as never)).toMatchObject({ signTemplate: null, cameraExempt: true });
    expect(withAvailableMedia({ ...entry, videoUrl: url })).toHaveProperty('cameraExempt', false);
  });

  it('serves JSON with versioned ETag, caching, conditional requests and an old-origin video reference', async () => {
    fixture();
    const spy = vi.spyOn(DictionaryEntry, 'findOne').mockReturnValueOnce(query(null) as never)
      .mockReturnValue(query({videoUrl: `https://old.example${url}`}) as never);
    const response = await request(app()).get(`/sign-media/tpl/${id}.json`).expect(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['cache-control']).toContain('max-age=86400');
    expect(response.headers.etag).toContain('1-');
    expect(response.body.mediaId).toBe(id);
    expect(spy.mock.calls[1][0]).toMatchObject({ status: 'PUBLISHED', videoUrl: expect.any(RegExp) });
    const suffix = (spy.mock.calls[1][0] as { videoUrl: RegExp }).videoUrl;
    expect(suffix.test(`https://old.example${url}`)).toBe(true);
    expect(suffix.test(`${url}.evil`)).toBe(false);
    await request(app()).get(`/sign-media/tpl/${id}.json`).set('If-None-Match', response.headers.etag).expect(304);
    spy.mockReturnValue(query(null) as never);
    await request(app()).get(`/sign-media/tpl/${id}.json`).set('If-None-Match', response.headers.etag).expect(404);
  });
  it('rejects unpublished or unknown videos even when the file exists', async () => {
    fixture();
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query(null) as never);
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
    await request(app()).get(`/sign-media/tpl/${'b'.repeat(64)}.json`).expect(404);
  });
  it('rejects traversal, manifest and raw files before querying publication', async () => {
    fixture();
    const spy = vi.spyOn(DictionaryEntry, 'findOne');
    for (const file of ['manifest.json', '..%2fmanifest.json', `${id}.npz`, `${id}.json.gz`, `${id.toUpperCase()}.json`]) {
      await request(app()).get(`/sign-media/tpl/${file}`).expect(404);
    }
    expect(spy).not.toHaveBeenCalled();
  });
  it.each(['FAILED', 'NEEDS_REVIEW'])('rejects %s by default', async status => {
    fixture(status);
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ videoUrl: url }) as never);
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
  });
  it('permits pilot review templates but rejects pending, failed and absent artifacts', async () => {
    vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'READY,NEEDS_REVIEW,FAILED');
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ videoUrl: url }) as never);
    fixture('NEEDS_REVIEW');
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(200);
    fixture('NEEDS_REVIEW', { processed: false });
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
    fixture('FAILED');
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
    fixture(); rmSync(path.join(folder, `${id}.json`));
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
  });
  it('fails closed for malformed manifest, mismatched hash and unsafe templateFile', async () => {
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ videoUrl: url }) as never);
    fixture('READY', { templateFile: '../secret.json' });
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
    fixture(); writeFileSync(path.join(folder, `${id}.json`), '{}');
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
    writeFileSync(path.join(folder, 'manifest.json'), '{');
    await request(app()).get(`/sign-media/tpl/${id}.json`).expect(404);
  });
  it('negotiates an existing gzip artifact and uses distinct representation ETags', async () => {
    const bytes = fixture(); writeFileSync(path.join(folder, `${id}.json.gz`), gzipSync(bytes));
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ videoUrl: url }) as never);
    const compressed = await request(app()).get(`/sign-media/tpl/${id}.json`).set('Accept-Encoding', 'gzip').expect(200);
    const plain = await request(app()).get(`/sign-media/tpl/${id}.json`).set('Accept-Encoding', 'identity').expect(200);
    expect(compressed.headers['content-encoding']).toBe('gzip');
    expect(compressed.headers.vary).toContain('Accept-Encoding');
    expect(compressed.body).toEqual(plain.body);
    expect(compressed.headers.etag).not.toBe(plain.headers.etag);
    expect(plain.headers['content-encoding']).toBeUndefined();
  });
  it('serves Brotli templates with a distinct validator and keeps publication checks live', async () => {
    fixture();
    const published = vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({videoUrl: url}) as never);
    const compressed = await request(app()).get(`/sign-media/tpl/${id}.json`).set('Accept-Encoding', 'br')
      .buffer(true).parse((res, done) => {
        const chunks: Buffer[] = []; res.on('data', chunk => chunks.push(Buffer.from(chunk)));
        res.on('end', () => done(null, Buffer.concat(chunks))); res.on('error', done);
      }).expect(200);
    const plain = await request(app()).get(`/sign-media/tpl/${id}.json`).set('Accept-Encoding', 'identity').expect(200);
    expect(compressed.headers['content-encoding']).toBe('br');
    const {brotliDecompressSync} = await import('node:zlib');
    expect(JSON.parse(brotliDecompressSync(compressed.body).toString())).toEqual(plain.body);
    expect(compressed.headers.etag).not.toBe(plain.headers.etag);
    expect(compressed.headers['cache-control']).toContain('must-revalidate');
    published.mockReturnValue(query(null) as never);
    await request(app()).get(`/sign-media/tpl/${id}.json`).set('Accept-Encoding', 'br').set('If-None-Match', compressed.headers.etag).expect(404);
  });
  it('resolves old template origins once and then uses indexed URLs while checking publication live', async () => {
    fixture();
    const old = `https://old-origin.example/sign-media/${id}.mp4`;
    const published = vi.spyOn(DictionaryEntry, 'findOne').mockReturnValueOnce(query(null) as never)
      .mockReturnValueOnce(query({videoUrl: old}) as never).mockReturnValue(query({videoUrl: old}) as never);
    const server = app();
    await request(server).get(`/sign-media/tpl/${id}.json`).expect(200);
    await request(server).get(`/sign-media/tpl/${id}.json`).expect(200);
    expect(published.mock.calls[2][0]).toMatchObject({status: 'PUBLISHED', videoUrl: {$in: expect.arrayContaining([old])}});
    published.mockReturnValue(query(null) as never);
    await request(server).get(`/sign-media/tpl/${id}.json`).expect(404);
  });
  it('adds template DTOs to dictionary and learning words, null when unavailable', () => {
    const bytes = fixture();
    const expected = { status: 'READY', url: `/sign-media/tpl/${id}.json`, version: '1', hash:createHash('sha256').update(bytes).digest('hex') };
    expect(publicDictionaryEntry({ toJSON: () => ({ videoUrl: url }) } as never)).toHaveProperty('signTemplate', expected);
    expect(withAvailableMedia({ videoUrl: url })).toHaveProperty('signTemplate', expected);
    fixture('NEEDS_REVIEW');
    expect(withAvailableMedia({ videoUrl: url })).toHaveProperty('signTemplate', null);
    expect(withAvailableMedia({ videoUrl: 'https://example.com/unrelated.mp4' })).toHaveProperty('signTemplate', null);
  });
  it('includes the DTO in topicWords without altering camera status or unlocks', async () => {
    fixture();
    const entryId = new Types.ObjectId();
    vi.spyOn(Category, 'findOne').mockReturnValue(query({ name: 'fixture' }) as never);
    vi.spyOn(TopicEnrollment, 'findOne').mockReturnValue(query(null) as never);
    vi.spyOn(TopicEnrollment, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(DictionaryEntry, 'aggregate').mockResolvedValue([{ summary: [], count: [{ total: 1 }],
      order: [{ _id: entryId, stage: 'LEARNING', cameraStatus: 'NONE' }],
      items: [{ _id: entryId, videoUrl: url, cameraStatus: 'NONE' }] }]);
    const result = await topicWords(new Types.ObjectId(), new Types.ObjectId(), 1, undefined, { inlineThumbs: false });
    expect(result.items[0]).toMatchObject({ signTemplate: { status: 'READY', version: '1' }, cameraStatus: 'NONE', unlocked: true });
  });
  it('advertises only supported allowed statuses, with READY as default', () => {
    vi.stubEnv('CAMERA_TEMPLATE_STATUSES', '');
    expect(cameraPolicy()).toHaveProperty('allowedTemplateStatuses', ['READY']);
    vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'READY, NEEDS_REVIEW,FAILED,READY');
    expect(cameraPolicy()).toHaveProperty('allowedTemplateStatuses', ['READY', 'NEEDS_REVIEW']);
    vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'FAILED');
    expect(cameraPolicy()).toHaveProperty('allowedTemplateStatuses', []);
  });
});
