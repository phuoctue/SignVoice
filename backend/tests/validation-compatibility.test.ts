import {expect, it} from 'vitest';
import express from 'express';
import request from 'supertest';
import {z} from 'zod';
import {validate} from '../src/common/middlewares/validate.middleware';
import {errorHandler} from '../src/common/middlewares/errorHandler';
import {loginSchema, registerSchema, guestGrantSchema} from '../src/validation/auth.validation';
import {conversationBody, conversationPatch, offsetQuery} from '../src/validation/user-data.validation';
import {adminLearningTopicListSchema, adminLearningTopicPatchSchema} from '../src/validation/admin-learning.validation';
import {adminContentReviewListSchema} from '../src/validation/admin.validation';

function app(schema: Parameters<typeof validate>[0]) {
  const server = express();
  server.use(express.json());
  server.post('/', validate(schema), (req, res) => res.json(req.body));
  server.use(errorHandler);
  return server;
}

it('keeps validation status, code, field paths and required-field messages', async () => {
  const response = await request(app(loginSchema)).post('/').send({}).timeout(3000);
  expect(response.status).toBe(400);
  expect(response.body).toEqual({success: false, error: {
    code: 'VALIDATION_ERROR', message: 'email: Required, password: Required',
  }});
});

it('keeps schema-specific messages and reports every invalid field', async () => {
  const response = await request(app(registerSchema)).post('/').send({email: 'bad', password: 'weak', displayName: 'x'}).timeout(3000);
  expect(response.status).toBe(400);
  expect(response.body.error).toEqual({code: 'VALIDATION_ERROR', message:
    'email: Invalid email format, password: Password must be at least 8 characters, password: Password must contain at least one number, displayName: Display name must be at least 2 characters'});
});

it('keeps default type, length, enum, format and strict-key messages', async () => {
  const schema = z.object({body: z.object({name: z.string().min(2), count: z.number().int(),
    mode: z.enum(['A', 'B']), token: z.string().uuid()}).strict()});
  const response = await request(app(schema)).post('/').send({name: '', count: '1', mode: 'C', token: 'bad', extra: true}).timeout(3000);
  expect(response.status).toBe(400);
  expect(response.body.error.message).toBe("name: String must contain at least 2 character(s), count: Expected number, received string, mode: Invalid enum value. Expected 'A' | 'B', received 'C', token: Invalid uuid, : Unrecognized key(s) in object: 'extra'");
});

it('preserves transforms and numeric defaults before handlers consume pagination', () => {
  expect(offsetQuery.parse({})).toEqual({limit: 20, skip: 0});
  expect(offsetQuery.parse({limit: '5', skip: '2'})).toEqual({limit: 5, skip: 2});
  expect(adminContentReviewListSchema.parse({query: {}})).toEqual({query: {page: 1, limit: 20, sort: 'priority'}});
  expect(loginSchema.parse({body: {email: '  USER@example.test ', password: 'secret'}}).body.email).toBe('user@example.test');
});

it('keeps omitted PATCH fields absent instead of resetting stored conversation values', () => {
  expect(conversationPatch.parse({content: 'updated'})).toEqual({content: 'updated'});
  expect(conversationPatch.parse({favorite: true})).toEqual({favorite: true});
  expect(conversationPatch.safeParse({}).success).toBe(false);
  expect(conversationBody.parse({content: 'new'})).toEqual({content: 'new', direction: 'TEXT', favorite: false});
});

it('keeps localized admin errors', async () => {
  const invalidPage = await request(app(adminLearningTopicListSchema)).post('/?page=bad').send({}).timeout(3000);
  expect(invalidPage.status).toBe(400);
  expect(invalidPage.body.error.message).toBe('page: Trang phải là số.');
  const invalidPatch = await request(app(adminLearningTopicPatchSchema)).post('/').send({unexpected: true}).timeout(3000);
  expect(invalidPatch.status).toBe(400);
  expect(invalidPatch.body.error.message).toContain('Chỉ được sửa title, description, status, order.');
});

it('accepts offset instants and rejects invalid grant timestamps', () => {
  const body = {requestKey: 'request_key_123456', expectedLastGrantAt: '2026-12-09T10:00:00+07:00'};
  expect(guestGrantSchema.parse({body}).body).toEqual(body);
  expect(guestGrantSchema.safeParse({body: {...body, expectedLastGrantAt: 'not-a-date'}}).success).toBe(false);
});
