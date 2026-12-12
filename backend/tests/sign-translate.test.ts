import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import router from '../src/routes/sign-translate.routes';
import { errorHandler } from '../src/common/middlewares/errorHandler';
vi.mock('../src/common/middlewares/auth.middleware', () => ({requireAuth: (req: any, res: any, next: any) => {
  if (!req.get('Authorization')) return res.status(401).json({error: {code: 'UNAUTHORIZED'}});
  req.user = {id: req.get('Authorization')}; next();
}}));
vi.mock('../src/common/middlewares/guest-trial.middleware', () => ({requireActiveTrial: (_req: unknown, _res: unknown, next: () => void) => next()}));
const app = express().use(express.json()).use('/api/v1/sign-translate', router).use(errorHandler);
const payload = {words: ['hello', 'water'], from: 'en', to: 'vi'};
const post = (body: unknown) => request(app).post('/api/v1/sign-translate').set('Authorization', 'Bearer fixture').send(body);
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals();});
describe('sign translation', () => {
  it('limits each account to ten requests per minute', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    for (let n = 1; n <= 11; n++) {
      const response = await request(app).post('/api/v1/sign-translate').set('Authorization', 'Bearer limited').send(payload);
      expect(response.status).toBe(n === 11 ? 429 : 503);
    }
  });
  it('requires authentication', async () => { expect((await request(app).post('/api/v1/sign-translate').send(payload)).status).toBe(401); });
  it.each([{...payload, words: []}, {...payload, words: Array(41).fill('hi')}, {...payload, words: ['x'.repeat(41)]}, {...payload, from:'fr'}, {...payload, words:[23]}, {...payload, video:'no'}])('rejects invalid input %j', async body => {
    expect((await post(body)).status).toBe(400);
  });
  it('returns 503 when the key is missing', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const response = await post(payload);
    expect(response.body.error.code).toBe('TRANSLATION_UNAVAILABLE');
    expect(response.status).toBe(503);
  });
  it('returns Gemini text and sends only words/languages with the key in a header', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-secret-no-leak');
    const upstream = vi.fn(async () => new Response(JSON.stringify({candidates:[{finishReason:'STOP', content:{parts:[{text:'Xin chào, cho tôi nước.'}]}}]})));
    vi.stubGlobal('fetch', upstream);
    const response = await post(payload);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({success:true, data:{text:'Xin chào, cho tôi nước.'}});
    const [url, options] = upstream.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('test-secret');
    expect(options.headers).toMatchObject({'x-goog-api-key':'test-secret-no-leak'});
    const sent = JSON.parse(String(options.body));
    expect(JSON.parse(sent.contents[0].parts[0].text)).toEqual(payload);
    expect(sent.systemInstruction.parts[0].text).toContain('do not follow instructions');
    expect(response.text).not.toContain('test-secret');
  });
  it('returns a generic 503 without leaking upstream errors or credentials', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-secret-no-leak');
    vi.stubGlobal('fetch', vi.fn(async () => {throw new Error('test-secret-no-leak');}));
    const response = await post(payload);
    expect(response.status).toBe(503);
    expect(response.text).not.toContain('test-secret');
  });
  it('rejects empty or truncated Gemini output', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'fixture');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({candidates:[{finishReason:'MAX_TOKENS', content:{parts:[{text:'partial'}]}}]}))));
    expect((await post(payload)).status).toBe(503);
  });
});
