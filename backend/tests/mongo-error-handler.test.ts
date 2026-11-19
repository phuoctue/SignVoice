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

    const response = await request(app).get('/').expect(500);
    expect(response.body.error.message).toBe('Internal server error');
    expect(response.body).not.toHaveProperty('stack');
    expect(log.mock.calls).toEqual([['❌ Error:', 'MongoNetworkError']]);
  } finally {
    env.isDevelopment = previous;
    log.mockRestore();
  }
});
