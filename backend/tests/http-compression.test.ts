import express from 'express';
import request from 'supertest';
import {it, expect, beforeAll, afterAll} from 'vitest';
import {request as httpRequest, Server, IncomingHttpHeaders} from 'node:http';
import {AddressInfo} from 'node:net';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';
import {dictionaryCompression} from '../src/common/middlewares/dictionary-compression';

const app = express();
app.use(dictionaryCompression);
const text = 'Thông tin học tập được công bố. '.repeat(300);
app.get('/json', (_req, res) => res.set('Cache-Control', 'public, max-age=15').json({text}));
app.get('/text', (_req, res) => res.type('text').send(text));
app.get('/auth/token', (_req, res) => res.json({text}));
app.get('/private', (_req, res) => res.set('Cache-Control', 'no-store').json({text}));
app.get('/small', (_req, res) => res.json({ok: true}));
app.post('/api/v1/learning/fixture', (_req, res) => res.set('Cache-Control', 'no-store').json({text}));
app.post('/api/v1/ai/stream-ticket', (_req, res) => res.json({text}));
app.post('/api/v1/guest-trial/ai-ticket', (_req, res) => res.json({text}));
let server: Server, origin: string;
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));});
function raw(url: string, encoding: string, method = 'GET'): Promise<{headers: IncomingHttpHeaders; body: Buffer}> {
  return new Promise((resolve, reject) => {
    httpRequest(origin + url, {method, headers: {'Accept-Encoding': encoding}}, res => {
      const chunks: Buffer[] = []; res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({headers: res.headers, body: Buffer.concat(chunks)}));
      res.on('error', reject);
    }).once('error', reject).end();
  });
}
it.each(['gzip', 'br'])('compresses JSON and text with %s, retains validators and private policy', async encoding => {
  for (const url of ['/json', '/text', '/private']) {
    const res = await raw(url, encoding);
    expect(res.headers['content-encoding']).toBe(encoding);
    const decoded = (encoding === 'br' ? brotliDecompressSync : gunzipSync)(res.body).toString();
    expect(decoded).toBe(url === '/text' ? text : JSON.stringify({text}));
    expect(res.headers.vary).toContain('Accept-Encoding');
    expect(res.headers.etag).toBeTruthy();
    if (url === '/private') expect(res.headers['cache-control']).toBe('no-store');
    await request(app).get(url).set('Accept-Encoding', encoding).set('If-None-Match', res.headers.etag!).expect(304);
  }
});
it('compresses large learning POST responses while excluding AI ticket secrets', async () => {
  const res = await raw('/api/v1/learning/fixture', 'br', 'POST');
  expect(res.headers['content-encoding']).toBe('br');
  expect(JSON.parse(brotliDecompressSync(res.body).toString())).toEqual({text});
  expect(res.headers['cache-control']).toBe('no-store');
  expect((await raw('/api/v1/ai/stream-ticket', 'br', 'POST')).headers['content-encoding']).toBeUndefined();
  expect((await raw('/api/v1/guest-trial/ai-ticket', 'br', 'POST')).headers['content-encoding']).toBeUndefined();
});
it('honors quality negotiation, HEAD, exclusions and Range without double compression', async () => {
  expect((await request(app).get('/json').set('Accept-Encoding', 'br;q=0.3, gzip;q=1')).headers['content-encoding']).toBe('gzip');
  for (const url of ['/small', '/auth/token']) expect((await request(app).get(url).set('Accept-Encoding', 'br')).headers['content-encoding']).toBeUndefined();
  expect((await request(app).get('/json').set('Accept-Encoding', 'br;q=0,gzip;q=0')).headers['content-encoding']).toBeUndefined();
  expect((await request(app).get('/json').set('Range', 'bytes=0-10').set('Accept-Encoding', 'br')).headers['content-encoding']).toBeUndefined();
  const head = await request(app).head('/json').set('Accept-Encoding', 'br').expect(200);
  expect(head.text).toBeUndefined();
  expect(head.headers['content-encoding']).toBe('br');
});
