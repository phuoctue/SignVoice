import {performance} from 'node:perf_hooks';
import {afterAll, beforeAll, expect, it} from 'vitest';
import {Types} from 'mongoose';
import type {Request} from 'express';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Assignment, Classroom, ClassMembership} from '../src/models/Class.model';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {classConsentVersion} from '../src/services/class-policy';
import {assignmentBoard} from '../src/services/assignment.service';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);

it('serves 60 students x 200 words with 12k progress and 12k failures within five seconds per board', async () => {
  const owner = new Types.ObjectId(), users = Array.from({length: 60}, () => new Types.ObjectId());
  const topic = new Types.ObjectId(), classId = new Types.ObjectId(), aid = new Types.ObjectId();
  const words = Array.from({length: 200}, () => new Types.ObjectId()), now = new Date();
  await User.collection.insertMany([owner, ...users].map((_id, i) => ({_id, email: `perf-${i}@example.test`, status: 'ACTIVE', isGuest: false})));
  await TeacherApplication.create({userId: owner, displayName: 'Perf owner', organisation: 'Fixture', role: 'TEACHER', status: 'APPROVED'});
  await Classroom.create({_id: classId, ownerUserId: owner, name: 'Perf fixture', consentVersion: classConsentVersion});
  await ClassMembership.insertMany([{classId, userId: owner, role: 'TEACHER', state: 'ACTIVE'},
    ...users.map((userId, i) => ({classId, userId, role: 'STUDENT', state: 'ACTIVE', classAlias: `Student ${i}`,
      consentVersion: classConsentVersion, consentAt: now, eligibilityConfirmedAt: now}))]);
  await Category.create({_id: topic, name: 'Perf fixture', slug: `perf-${topic}`, status: 'ACTIVE'});
  await DictionaryEntry.collection.insertMany(words.map((_id, i) => ({_id, word: `Word ${String(i).padStart(3, '0')}`, definition: 'Fixture',
    categoryId: topic, createdBy: owner, status: 'PUBLISHED'})));
  await Assignment.create({_id: aid, classId, createdBy: owner, title: 'Perf fixture', kind: 'TOPIC', source: {topicId: topic},
    items: words.map(refId => ({kind: 'WORD', refId})), openAt: new Date(+now - 1000), dueAt: new Date(+now + 3600000)});
  await WordProgress.collection.insertMany(users.flatMap(userId => words.map(entryId => ({userId, topicId: topic, entryId, stage: 'REVIEW'}))));
  await LearningEvent.collection.insertMany(users.flatMap(userId => words.map(entryId => ({userId, topicId: topic, entryId,
    kind: 'PRACTICE', stage: 'REVIEW', score: 0, createdAt: now}))));
  const req = {params: {id: String(classId), aid: String(aid)}, query: {}, user: {id: owner}} as unknown as Request;
  const samples: number[] = [];
  for (let i = 0; i < 10; i++) {
    const start = performance.now(), board = await assignmentBoard(req), elapsed = performance.now() - start;
    samples.push(elapsed);
    expect(board.students).toHaveLength(60); expect(board.total).toBe(200);
    expect(board.summary.inProgress).toBe(60);
    expect(board.hardWords.visible).toBe(true); expect(board.hardWords.items).toHaveLength(10);
    expect(elapsed).toBeLessThan(5000);
  }
  const ordered = [...samples].sort((a, b) => a - b);
  console.info(`ASSIGNMENT_BOARD_PERF calls=10 p50_ms=${((ordered[4] + ordered[5]) / 2).toFixed(1)} p95_ms=${ordered[9].toFixed(1)} samples_ms=${samples.map(value => value.toFixed(1)).join(',')}`);
}, 120000);
