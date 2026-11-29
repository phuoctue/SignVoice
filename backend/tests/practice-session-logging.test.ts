import express from 'express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { requestLogger } from '../src/common/middlewares/requestLogger';

it('redacts submitted practice-session answers even with debug logging enabled', async () => {
  const previous = env.LOG_LEVEL;
  env.LOG_LEVEL = 'debug';
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const app = express();
    app.use(express.json(), requestLogger);
    app.post('/api/v1/learning/practice-sessions/:id/answers', (_req, res) => res.json({ success: true }));
    await request(app).post('/api/v1/learning/practice-sessions/fixture/answers')
      .send({ questionId: 'private-question', optionId: 'private-answer', attempt: 1 }).expect(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-answer');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-question');
    expect(JSON.stringify(log.mock.calls)).toContain('Private content redacted');
  } finally { env.LOG_LEVEL = previous; log.mockRestore(); }
});
