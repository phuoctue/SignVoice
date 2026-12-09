import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { errorHandler } from '../src/common/middlewares/errorHandler';
import { env } from '../src/config/env';

it.each([false, true])('keeps Mongo connection details out of HTTP errors and logs (development=%s)', async isDevelopment => {
  const previous = env.isDevelopment;
  env.isDevelopment = isDevelopment;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const app = express();
    const details = 'mongodb+srv://example-user:example-pass@cluster.example.test';
    app.get('/', (_req, _res, next) => next(new mongoose.mongo.MongoNetworkError(details)));
    app.use(errorHandler);

    const response = await request(app).get('/').expect(503);
    expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.body.error.message).not.toContain(details);
    expect(response.body).not.toHaveProperty('stack');
    expect(log.mock.calls).toEqual([['❌ Error:', 'MongoNetworkError']]);
  } finally {
    env.isDevelopment = previous;
    log.mockRestore();
  }
});

it.each([50, 91, 112, 11600, 11602, 189, 262, 10107, 13435, 13436])('returns JSON 503 for retryable Mongo code %s', async code => {
  const app = express();
  app.get('/', (_req, _res, next) => next(new mongoose.mongo.MongoServerError({code, message: 'private database details'})));
  app.use(errorHandler);
  const response = await request(app).get('/').expect(503);
  expect(response.body).toMatchObject({success: false, error: {code: 'DATABASE_UNAVAILABLE'}});
  expect(JSON.stringify(response.body)).not.toContain('private database details');
  expect(response.headers['retry-after']).toBe('1');
});

it.each([
  new mongoose.mongo.MongoOperationTimeoutError('private deadline'),
  new mongoose.mongo.MongoNetworkTimeoutError('private socket'),
  new mongoose.mongo.MongoServerSelectionError('private topology', {} as never),
])('returns 503 for driver deadline/availability errors (%#)', async error => {
  const app = express();
  app.get('/', (_req, _res, next) => next(error));
  app.use(errorHandler);
  const response = await request(app).get('/').expect(503);
  expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
  expect(JSON.stringify(response.body)).not.toContain('private');
});

it.each([undefined, {}])('returns conflict when duplicate keyPattern is absent or empty (%#)', async keyPattern => {
  const app = express();
  app.get('/', (_req, _res, next) => next(new mongoose.mongo.MongoServerError({code: 11000, keyPattern, message: 'private duplicate value'})));
  app.use(errorHandler);
  const response = await request(app).get('/').expect(409);
  expect(response.body).toMatchObject({success: false, error: {code: 'CONFLICT', message: 'Resource already exists'}});
  expect(JSON.stringify(response.body)).not.toContain('private');
});

it('keeps permanent Mongo failures as sanitized 500 errors', async () => {
  const app = express();
  app.get('/', (_req, _res, next) => next(new mongoose.mongo.MongoServerError({code: 18, message: 'private authentication failure'})));
  app.use(errorHandler);
  const response = await request(app).get('/').expect(500);
  expect(response.body.error).toMatchObject({code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error'});
});

it('recognizes retryable transaction labels without treating every Mongo error as retryable', async () => {
  const error = new mongoose.mongo.MongoServerError({code: 999, message: 'private transaction'});
  error.addErrorLabel('TransientTransactionError');
  const app = express();
  app.get('/', (_req, _res, next) => next(error));
  app.use(errorHandler);
  expect((await request(app).get('/').expect(503)).body.error.code).toBe('DATABASE_UNAVAILABLE');
});
