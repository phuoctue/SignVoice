import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import {randomBytes} from 'node:crypto';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {User} from '../src/models/User.model';
import {legacyGuestResponse} from './guest-fixture';
import {presentationQuestion, type QuestionSession} from '../src/services/presentation-question.service';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {createPresentation, updatePresentation} from '../src/services/presentation-live.service';
import {Types} from 'mongoose';

let row: QuestionSession, ids: string[];
let owner: Types.ObjectId, collectionId: string;
beforeAll(async () => {
  await connectDatabase();
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false}});
  owner = new Types.ObjectId(actor.user.id);
  await TeacherApplication.create({userId: owner, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const category = await Category.create({name: 'Quiz', slug: 'quiz'});
  const entries = await DictionaryEntry.create(Array.from({length: 200}, (_, i) => ({word: `Word ${String(i).padStart(3, '0')}`, definition: 'Private definition',
    categoryId: category._id, status: 'PUBLISHED', createdBy: actor.user.id, notes: 'namwu/ViSignLanguage', videoUrl: `/sign-media/${'f'.repeat(64)}.mp4`})));
  ids = entries.map(entry => String(entry._id));
  const code = 'a'.repeat(32);
  collectionId = String((await SignCollection.create({name: 'Quiz', userId: actor.user.id, shareToken: code, entryIds: ids}))._id);
  row = {id: 'b'.repeat(32), code, secret: randomBytes(32).toString('hex'), position: 123, hidden: true};
});
afterAll(disconnectDatabase);

it('sends four opaque choices with no correct mapping, original IDs, position or video filename before reveal', async () => {
  const question = await presentationQuestion(row);
  expect(question?.answers).toHaveLength(4);
  expect(new Set(question!.answers.map(answer => answer.word)).size).toBe(4);
  expect(question).not.toHaveProperty('correct'); expect(question).not.toHaveProperty('word');
  expect(question).not.toHaveProperty('position');
  const payload = JSON.stringify(question);
  for (const id of ids) expect(payload).not.toContain(id);
  expect(payload).not.toContain('f'.repeat(64)); expect(payload).not.toContain('Private definition');
  const revealed = await presentationQuestion({...row, hidden: false});
  expect(revealed?.id).toBe(question!.id); expect(revealed?.answers).toEqual(question!.answers);
  expect(revealed?.word).toBe('Word 122');
  expect(revealed?.answers.find(answer => answer.id === revealed.correct)?.word).toBe(revealed?.word);
  expect((await presentationQuestion({...row, secret: randomBytes(32).toString('hex')}))?.id).not.toBe(question!.id);
  expect(question).not.toHaveProperty('video');
});

it('uses one bounded entry query for each device even with a 200-word collection', async () => {
  const find = vi.spyOn(DictionaryEntry, 'find');
  try {
    const questions = await Promise.all(Array.from({length: 4}, () => presentationQuestion(row)));
    expect(find).toHaveBeenCalledTimes(4);
    expect(questions.every(question => question?.answers.length === 4)).toBe(true);
    expect(questions).toEqual(Array(4).fill(questions[0]));
  } finally {find.mockRestore();}
});

it('withholds every video until teacher reveal, including uncaptioned clips matchable to the public catalogue', async () => {
  for (const notes of ['QIPEDC', 'unverified source', 'namwu/ViSignLanguage']) {
    await DictionaryEntry.updateMany({_id: {$in: ids}}, {$set: {notes}});
    const hidden = await presentationQuestion(row);
    expect(hidden?.video).toBeUndefined(); expect(hidden?.teacherScreen).toBe(true);
    const revealed = await presentationQuestion({...row, hidden: false});
    expect(revealed?.video).toBe(`/sign-media/${'f'.repeat(64)}.mp4`);
  }
});

it('exposes no position, video or answer through session responses and enforces teacher-only reveal and end', async () => {
  const session = await createPresentation(owner, collectionId, {position: 123, hidden: true, quiz: true});
  expect(session).not.toHaveProperty('position'); expect(session).not.toHaveProperty('secret');
  expect(session.question).not.toHaveProperty('correct');
  expect(session.question).not.toHaveProperty('video');
  await expect(updatePresentation(new Types.ObjectId(), session.id, {position: 123, hidden: false})).rejects.toMatchObject({statusCode: 404});
  const revealed = await updatePresentation(owner, session.id, {position: 123, hidden: false});
  expect(revealed?.question?.correct).toBeDefined();
  expect(revealed?.question?.video).toBe(`/sign-media/${'f'.repeat(64)}.mp4`);
  await updatePresentation(owner, session.id);
  await expect(updatePresentation(owner, session.id, {position: 123, hidden: false})).rejects.toMatchObject({statusCode: 404});
});
