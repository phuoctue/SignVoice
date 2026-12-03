import {afterAll, beforeAll, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {deleteOwnAccount} from '../src/services/account-deletion.service';
import {guestGrantBody} from './guest-fixture';
let app: Awaited<ReturnType<typeof createApp>>, user: Types.ObjectId, topic: Types.ObjectId, auth: string;
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const response = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  user = new Types.ObjectId(response.body.data.user.id); auth = `Bearer ${response.body.data.tokens.accessToken}`;
  topic = (await Category.create({name: 'V102 thirteen', slug: 'v102-thirteen', status: 'ACTIVE'}))._id;
  await TopicEnrollment.create({userId: user, topicId: topic});
  for (let i = 0; i < 13; i++) {
    const entry = await DictionaryEntry.create({word: `Word ${i}`, definition: 'Fixture', categoryId: topic,
      createdBy: user, status: 'PUBLISHED', videoUrl: `https://example.com/v102-${i}.mp4`});
    await WordProgress.create({userId: user, topicId: topic, entryId: entry._id, stage: 'REVIEW'});
  }
});
afterAll(async () => {
  await deleteOwnAccount(String(user));
  await DictionaryEntry.deleteMany({categoryId: topic}); await Category.deleteOne({_id: topic});
  await disconnectDatabase();
});
it('V102 all thirteen due words reach each topic review format and answers accept thirteen', async () => {
  for (const format of ['VIDEO_CHOICE', 'VIDEO_RECALL', 'CAMERA']) {
    const response = await request(app).post(`/api/v1/learning/topics/${topic}/quiz`).set('Authorization', auth).send({format}).expect(200);
    const quiz = response.body.data;
    expect(quiz.questions).toHaveLength(13);
    expect(new Set(quiz.questions.map((q: {entryId: string}) => q.entryId)).size).toBe(13);
    if (format === 'VIDEO_CHOICE') await request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/answers`)
      .set('Authorization', auth).send({answers: Array(13).fill('')}).expect(200);
    await ReviewQuiz.deleteMany({userId: user});
  }
});
