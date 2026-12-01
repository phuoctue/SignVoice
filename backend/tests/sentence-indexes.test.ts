import {it, expect} from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {ensureSentenceIndexes} from '../src/services/sentence-indexes.service';

it('F2 explicitly provisions and verifies all sentence indexes with automatic DDL disabled', async () => {
  const uri = new URL(process.env.MONGODB_URI!);
  expect(uri.hostname).toBe('127.0.0.1'); expect(uri.pathname.startsWith('/signvoice_test_')).toBe(true);
  await mongoose.connect(uri.toString(), {autoCreate: false, autoIndex: false});
  const connection = mongoose.connection;
  try {
    await expect(ensureSentenceIndexes({connection, provision: false})).rejects.toThrow('SENTENCE_INDEXES_NOT_READY');
    await ensureSentenceIndexes({connection, provision: true});
    await ensureSentenceIndexes({connection, provision: true});
    await ensureSentenceIndexes({connection, provision: false});
    const app = await createApp();
    await request(app).get('/health/ready').expect(200);
    const progress = connection.collection('sentence_progress');
    const indexes = await progress.indexes();
    expect(indexes.some(i => i.unique && JSON.stringify(i.key) === JSON.stringify({userId: 1, unitId: 1, contentVersion: 1}))).toBe(true);
    const row = {userId: new mongoose.Types.ObjectId(), unitId: new mongoose.Types.ObjectId(), contentVersion: 1};
    await progress.insertOne(row);
    await expect(progress.insertOne({...row, _id: new mongoose.Types.ObjectId()})).rejects.toMatchObject({code: 11000});
    const exercises = connection.collection('sentence_exercises');
    const ttl = (await exercises.indexes()).find(i => i.expireAfterSeconds === 0 && i.key.purgeAt === 1)!;
    expect(ttl).toBeDefined();
    await exercises.dropIndex(ttl.name!);
    await expect(ensureSentenceIndexes({connection, provision: false})).rejects.toThrow('SENTENCE_INDEXES_NOT_READY');
    await request(app).get('/health/ready').expect(503);
  } finally {await connection.close();}
}, 60000);
