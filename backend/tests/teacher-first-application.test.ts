import {afterAll, expect, it} from 'vitest';
import mongoose from 'mongoose';
import {Request} from 'express';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {User} from '../src/models/User.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {applyForTeacher} from '../src/services/teacher-application.service';
import {ensureTeacherApplicationIndexes} from '../src/services/teacher-indexes.service';

afterAll(disconnectDatabase);
it('provisions only teacher storage before the first transactional application with automatic DDL disabled', async () => {
  mongoose.set('autoCreate', false);
  mongoose.set('autoIndex', false);
  for (const model of Object.values(mongoose.models)) {
    model.schema.set('autoCreate', false);
    model.schema.set('autoIndex', false);
  }
  await connectDatabase();
  expect(mongoose.connection.name).toMatch(/^signvoice_test_app_/);
  await mongoose.connection.dropDatabase();
  expect(await mongoose.connection.db!.listCollections().toArray()).toEqual([]);
  await ensureTeacherApplicationIndexes({provision: true});
  await ensureTeacherApplicationIndexes({provision: true});
  expect((await mongoose.connection.db!.listCollections().toArray()).map(row => row.name)).toEqual(['teacher_applications']);
  const indexes = await TeacherApplication.collection.indexes();
  expect(indexes.find(index => index.name === 'userId_1')?.unique).toBe(true);
  // Existing account/audit storage belongs to the base application, not teacher startup.
  await User.createCollection();
  await AuditLog.createCollection();
  const actor = await User.create({displayName: 'Nguyễn An', email: 'teacher@example.test', passwordHash: 'fixture-hash', isGuest: false});
  const req = {user: {id: actor._id, role: 'USER'}, body: {displayName: 'Nguyễn An', organisation: 'Trường Hoa Mai', role: 'TEACHER', isDeaf: false, message: 'Dạy cùng SignVoice'}, get: () => undefined} as unknown as Request;
  const row = await applyForTeacher(req);
  expect(row.status).toBe('PENDING');
  expect(await TeacherApplication.countDocuments()).toBe(1);
  expect(await AuditLog.countDocuments({action: 'TEACHER_APPLY', resourceId: row.id})).toBe(1);
  await expect(TeacherApplication.collection.insertOne({...await TeacherApplication.findById(row.id).lean(), _id: new mongoose.Types.ObjectId()} as never)).rejects.toMatchObject({code: 11000});
});
