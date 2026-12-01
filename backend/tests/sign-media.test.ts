import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { createSignMediaRouter } from '../src/routes/sign-media.routes';
import { DictionaryEntry } from '../src/models/DictionaryEntry.model';
import { SentenceUnit } from '../src/models/SentenceUnit.model';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'signvoice-media-test-'));
  vi.spyOn(SentenceUnit, 'findOne').mockReturnValue(query(null) as never);
});
afterEach(() => { vi.restoreAllMocks(); rmSync(folder, { recursive: true, force: true }); });
const file = `${'a'.repeat(64)}.mp4`;
const query = (value: unknown) => ({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(value) });
describe('published reference media', () => {
  it('bounds sentence cache freshness to five minutes and preserves conditional and range responses', async () => {
    writeFileSync(path.join(folder, file), '0123456789');
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query(null) as never);
    vi.mocked(SentenceUnit.findOne).mockReturnValue(query({_id: 'published', videoUrl: `/sign-media/${file}`}) as never);
    const app = express().use('/sign-media', createSignMediaRouter(folder));
    const response = await request(app).get(`/sign-media/${file}`).expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=300, must-revalidate');
    expect(response.headers.etag).toBeTruthy();
    expect(response.headers['last-modified']).toBeTruthy();
    await request(app).get(`/sign-media/${file}`).set('Range', 'bytes=2-5').expect(206)
      .expect('Cache-Control', 'public, max-age=300, must-revalidate');
    await request(app).get(`/sign-media/${file}`).set('If-None-Match', response.headers.etag).expect(304)
      .expect('Cache-Control', 'public, max-age=300, must-revalidate');
    await request(app).get(`/sign-media/${file}`).set('If-Modified-Since', response.headers['last-modified']).expect(304)
      .expect('Cache-Control', 'public, max-age=300, must-revalidate');
    vi.mocked(SentenceUnit.findOne).mockReturnValue(query(null) as never);
    await request(app).get(`/sign-media/${file}`).set('If-None-Match', response.headers.etag).expect(404);
    await request(app).get(`/sign-media/${file}`).set('Range', 'bytes=2-5').expect(404);
  });
  it('uses exact indexed URL checks after resolving an older origin and still blocks withdrawn media', async () => {
    writeFileSync(path.join(folder, file), '0123456789');
    const url = `https://old-tunnel.example/sign-media/${file}`;
    const spy = vi.spyOn(DictionaryEntry, 'findOne')
      .mockReturnValueOnce(query(null) as never)
      .mockReturnValueOnce(query({_id: 'published', videoUrl: url}) as never)
      .mockReturnValueOnce(query({_id: 'published', videoUrl: url}) as never)
      .mockReturnValue(query(null) as never);
    const app = express().use(createSignMediaRouter(folder));
    await request(app).get(`/${file}`).expect(200);
    await request(app).get(`/${file}`).set('Range', 'bytes=0-3').expect(206);
    expect(JSON.stringify(spy.mock.calls[2][0])).toContain(url);
    expect(JSON.stringify(spy.mock.calls[2][0])).not.toContain('$regex');
    await request(app).get(`/${file}`).expect(404);
  });
  it('streams byte ranges required for mobile seeking', async () => {
    writeFileSync(path.join(folder, file), Buffer.from('0123456789'));
    const spy = vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ _id: 'published' }) as never);
    const app = express().use('/sign-media', createSignMediaRouter(folder));
    const response = await request(app).get(`/sign-media/${file}`).set('Range', 'bytes=2-5');
    expect(response.status).toBe(206);
    expect(response.headers['cache-control']).toBe('public, max-age=86400, immutable, must-revalidate');
    expect(response.headers['content-range']).toBe('bytes 2-5/10');
    expect(response.headers['content-type']).toContain('video/mp4');
    expect(Buffer.from(response.body).toString()).toBe('2345');
    expect(spy.mock.calls[0][0]).toMatchObject({ status: 'PUBLISHED' });
  });
  it('does not expose files without a published dictionary reference', async () => {
    writeFileSync(path.join(folder, file), 'private');
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query(null) as never);
    const response = await request(express().use(createSignMediaRouter(folder))).get(`/${file}`);
    expect(response.status).toBe(404);
  });
  it('rejects arbitrary paths before database lookup', async () => {
    const spy = vi.spyOn(DictionaryEntry, 'findOne');
    const app = express().use(createSignMediaRouter(folder));
    expect((await request(app).get('/review.html')).status).toBe(404);
    expect((await request(app).get('/secret.json')).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });
  it('returns 404 for missing referenced assets', async () => {
    vi.spyOn(DictionaryEntry, 'findOne').mockReturnValue(query({ _id: 'missing-file' }) as never);
    const response = await request(express().use(createSignMediaRouter(folder))).get(`/${file}`);
    expect(response.status).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
