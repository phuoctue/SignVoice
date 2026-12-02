import { Application } from 'express';
import path from 'node:path';

export const publicLearningSessionTag = '<script src="/public-assets/learning-session.js" defer></script>';

export function servePublicLearningSession(app: Application): void {
  app.get('/public-assets/learning-session.js', (_req, res) => {
    res.set('Cache-Control', 'no-store').sendFile(path.resolve(__dirname, '../public/learning-session.js'));
  });
}
