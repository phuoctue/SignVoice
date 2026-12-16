import {beforeAll, beforeEach, afterAll, afterEach, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {Classroom, ClassMembership, Assignment, AssignmentProgress} from '../src/models/Class.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {UserNotification, NotificationDevice, NotificationDismissal} from '../src/models/Notification.model';
import {deliverNotificationBatch} from '../src/services/notification.service';
import {UserSettings} from '../src/models/UserSettings.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {classConsentVersion} from '../src/services/class-policy';
import {authClock} from '../src/services/auth-clock';
import {advanceAssignmentTiming, newAssignmentTiming} from '../src/services/assignment-context.service';
import {answerPracticeSession, completePracticeSession, startPracticeSession, getPracticeSession} from '../src/services/practice-session.service';
import {ensureClassroomIndexes} from '../src/services/class-indexes.service';
import {topicWords} from '../src/services/learning.service';
import {readStudyCursor, updateStudyCursor} from '../src/services/learning-cursor.service';
import {cameraPolicy, recordCameraAttempt, assertCameraProgress} from '../src/services/camera-practice.service';
import * as templates from '../src/services/sign-template.service';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress, SentenceExercise} from '../src/models/SentenceProgress.model';
import {userTransaction, clearOwnedData} from '../src/services/user-data.service';
import {startSentenceExercise, answerSentence, sentenceTopics} from '../src/services/sentence-learning.service';
import {sweepClassrooms, detachClassroomAccount} from '../src/services/class-lifecycle.service';
import {csvCell} from '../src/services/assignment.service';
import {startReviewQuiz, checkReviewRecall} from '../src/services/review-quiz.service';

type Actor = {id: Types.ObjectId; token: string};
let app: Awaited<ReturnType<typeof createApp>>, teacher: Actor, other: Actor, student: Actor, old: Actor, peer: Actor;
let classId: Types.ObjectId, foreign: Types.ObjectId, topic: Types.ObjectId, words: Types.ObjectId[];
let now: Date;
const headers = (actor: Actor) => ({Authorization: `Bearer ${actor.token}`});
const base = () => `/api/v1/classes/${classId}/assignments`;
const body = () => ({kind: 'TOPIC', source: {topicId: String(topic), offset: 20, limit: 5}, title: 'Gia đình', dueAt: new Date(+now + 3600000).toISOString()});
const create = async () => (await request(app).post(base()).set(headers(teacher)).send(body()).expect(201)).body.data.assignment.id as string;
const board = async (aid: string) => (await request(app).get(`${base()}/${aid}/progress`).set(headers(teacher)).expect(200)).body.data;

it('PATCH keeps current camera policy and never grants OFF provenance to camera-required mastery', async () => {
  vi.stubEnv('CAMERA_GATE_ENABLED', 'true');
  const template = vi.spyOn(templates, 'signTemplateForVideo').mockReturnValue({status: 'READY', url: '/tpl.json', version: '1', hash: 'fixture'});
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), requirements: {cameraRequired: true}}).expect(201)).body.data.assignment.id;
  const patch = (entryId: Types.ObjectId) => request(app).patch(`/api/v1/learning/words/${entryId}/progress`).set(headers(student)).send({stage: 'REMEMBERED', assignmentId: aid});
  await patch(words[20]).expect(409);
  expect(await WordProgress.exists({userId: student.id, entryId: words[20]})).toBeNull();
  await WordProgress.create({userId: student.id, topicId: topic, entryId: words[20], camera: {passedAt: now}});
  await patch(words[20]).expect(200);
  template.mockReturnValue(null);
  await patch(words[21]).expect(200);
  for (const entryId of words.slice(20, 22)) {
    expect((await WordProgress.findOne({userId: student.id, entryId}))!.assignmentMasteryWithoutCameraAt).toBeUndefined();
    expect(await LearningEvent.exists({userId: student.id, entryId, kind: 'SELF_RATED', cameraRequirement: 'REQUIRED'})).toBeTruthy();
  }
  template.mockReturnValue({status: 'READY', url: '/tpl.json', version: '1', hash: 'fixture'});
  await request(app).post(`/api/v1/me/assignments/${aid}/camera-not-applicable`).set(headers(student)).send({reason: 'NO_CAMERA'}).expect(200);
  await patch(words[22]).expect(200);
  expect((await WordProgress.findOne({userId: student.id, entryId: words[22]}))!.assignmentMasteryWithoutCameraAt).toBeTruthy();
  expect(await LearningEvent.exists({userId: student.id, entryId: words[22], cameraRequirement: 'NOT_APPLICABLE'})).toBeTruthy();
});

it('reconciles OFF to ON practice sessions through GET and start, preserving answers, then applies A7 and A4 OFF', async () => {
  vi.spyOn(templates, 'signTemplateForVideo').mockReturnValue({status: 'READY', url: '/tpl.json', version: '1', hash: 'fixture'});
  const aid = await create();
  const started = await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
  const id = new Types.ObjectId(started.sessionId);
  const stored = (await PracticeSession.findById(id))!;
  expect(started.cameraRequired).toBe(false);
  for (const q of stored.questions) await answerPracticeSession(student.id, id,
    {questionId: q.questionId, optionId: q.options.find(o => o.entryId.equals(q.targetEntryId))!.optionId, attempt: 1});
  await request(app).patch(`${base()}/${aid}`).set(headers(teacher)).send({requirements: {cameraRequired: true}}).expect(200);
  const resumed = await getPracticeSession(student.id, id);
  expect(resumed.cameraRequired).toBe(true);
  expect(resumed.questions.filter(q => q.direction === 'CAMERA')).toHaveLength(5);
  expect((await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid})).sessionId).toBe(started.sessionId);
  expect((await PracticeSession.findById(id))!.questions.filter(q => q.direction !== 'CAMERA').every(q => q.attempts[0].correct)).toBe(true);
  await expect(completePracticeSession(student.id, id)).rejects.toMatchObject({code: 'PRACTICE_INCOMPLETE'});
  await request(app).post(`/api/v1/me/assignments/${aid}/camera-not-applicable`).set(headers(student)).send({reason: 'NO_CAMERA'}).expect(200);
  expect((await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid})).cameraRequired).toBe(false);
  await completePracticeSession(student.id, id);
  const peerSession = await startPracticeSession(peer.id, topic, {page: 1, assignmentId: aid});
  expect(peerSession.cameraRequired).toBe(true);
  await request(app).patch(`${base()}/${aid}`).set(headers(teacher)).send({requirements: {cameraRequired: false}}).expect(200);
  expect((await startPracticeSession(peer.id, topic, {page: 1, assignmentId: aid})).cameraRequired).toBe(false);
});

it('shares the A7 hourly quota across canonical and class aliases, keeps first reason and rejects outsiders', async () => {
  const data = (await legacyGuestResponse()).body.data, actor = {id: new Types.ObjectId(data.user.id), token: data.tokens.accessToken};
  await User.updateOne({_id: actor.id}, {$set: {isGuest: false}});
  await ClassMembership.create({classId, userId: actor.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Quota', consentVersion: classConsentVersion, consentAt: now, eligibilityConfirmedAt: now});
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), requirements: {cameraRequired: true}}).expect(201)).body.data.assignment.id;
  const canonical = `/api/v1/me/assignments/${aid}/camera-not-applicable`, alias = `${base()}/${aid}/camera-not-applicable`;
  await request(app).post(canonical).set(headers(other)).send({reason: 'NO_CAMERA'}).expect(404);
  await request(app).post(canonical).set(headers(old)).send({reason: 'NO_CAMERA'}).expect(404);
  await request(app).post(canonical).set(headers(actor)).send({reason: 'ACCESSIBILITY'}).expect(200);
  vi.useFakeTimers({toFake: ['Date'], now: Date.now()});
  try {
    for (let i = 1; i < 20; i++) {
      if (i === 10) vi.setSystemTime(Date.now() + 61000);
      await request(app).post(i % 2 ? alias : canonical).set(headers(actor)).send({reason: 'NO_CAMERA'}).expect(200);
    }
    await request(app).post(canonical).set(headers(actor)).send({reason: 'NO_CAMERA'}).expect(429);
    expect((await AssignmentProgress.findOne({assignmentId: aid, userId: actor.id}))!.cameraNotApplicableReason).toBe('ACCESSIBILITY');
    expect(await WordProgress.countDocuments({userId: actor.id})).toBe(0);
    expect(await LearningEvent.countDocuments({userId: actor.id})).toBe(0);
  } finally {vi.useRealTimers();}
});

it.each([1, 2, 3])('completes a %i-unit sentence snapshot with outside distractors and read-only assignment GETs', async count => {
  const units = await SentenceUnit.insertMany(Array.from({length: 4}, (_, i) => ({topicId: topic, order: i, title: `Câu ${i}`, vietnameseMeaning: `Nghĩa ${i}`,
    constituentEntryIds: words.slice(0, 2), videoUrl: `https://example.test/sentence${i}.mp4`, type: 'SENTENCE', status: 'PUBLISHED', contentVersion: 1, reviewStatus: 'OWNER_APPROVED', license: 'OWNER_RECORDED'})));
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), dueAt: new Date(Date.now() + 86400000).toISOString(), kind: 'SENTENCES', source: {topicId: String(topic), unitIds: units.slice(0, count).map(u => String(u._id))}}).expect(201)).body.data.assignment.id;
  for (let i = 0; i < 2; i++) {
    const list = (await request(app).get(`/api/v1/learning/topics/${topic}/sentences?assignmentId=${aid}`).set(headers(student)).expect(200)).body.data;
    expect(list.units).toHaveLength(count);
    expect(list.units.every((u: any) => !u.locked && u.availableExerciseTypes.includes('WATCH_AND_PICK_MEANING'))).toBe(true);
    expect(await SentenceProgress.countDocuments({userId: student.id})).toBe(0);
    expect((await board(aid)).students.every((r: any) => r.status === 'NOT_STARTED' && r.startedAt === null)).toBe(true);
  }
  const selected = await sentenceTopics(student.id, topic, new Set([String(units[0]._id)]), {assignmentId: aid});
  expect(selected.units.map(u => ({id: u.id, locked: u.locked}))).toEqual([{id: String(units[0]._id), locked: false}]);
  expect(await SentenceProgress.countDocuments({userId: student.id})).toBe(0);
  await WordProgress.insertMany(words.slice(0, 2).map(entryId => ({userId: peer.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  await request(app).get(`/api/v1/learning/topics/${topic}/sentences`).set(headers(peer)).expect(200);
  expect((await board(aid)).students.every((r: any) => r.status === 'NOT_STARTED')).toBe(true);
  const personal = await startSentenceExercise(peer.id, units[0]._id, 'WATCH_AND_PICK_MEANING');
  await answerSentence(peer.id, units[0]._id, {exerciseId: personal.exerciseId, choiceId: personal.options.find(o => o.text !== units[0].vietnameseMeaning)!.id});
  expect((await board(aid)).students.some((r: any) => r.status === 'IN_PROGRESS')).toBe(true);
  for (const unit of units.slice(0, count)) {
    const exercise = await startSentenceExercise(student.id, unit._id, 'WATCH_AND_PICK_MEANING', 'LEARN', aid);
    expect(exercise.options).toHaveLength(4);
    await answerSentence(student.id, unit._id, {exerciseId: exercise.exerciseId, choiceId: exercise.options.find(o => o.text === unit.vietnameseMeaning)!.id});
  }
  expect((await board(aid)).students.find((r: any) => r.done === count)).toMatchObject({status: 'DONE', total: count});
  expect(await SentenceProgress.countDocuments({userId: student.id})).toBe(count);
});

it('skips invisible sentence content at creation and marks unavailable snapshots when constituents or visibility change', async () => {
  const units = await SentenceUnit.insertMany(Array.from({length: 4}, (_, i) => ({topicId: topic, order: i, title: `Câu ${i}`, vietnameseMeaning: `Nghĩa ${i}`,
    constituentEntryIds: [words[i]], videoUrl: `https://example.test/sentence${i}.mp4`, type: 'SENTENCE', status: 'PUBLISHED', contentVersion: 1, reviewStatus: 'OWNER_APPROVED', license: 'OWNER_RECORDED'})));
  await SentenceUnit.updateOne({_id: units[2]._id}, {$set: {videoUrl: ' '}});
  await DictionaryEntry.updateOne({_id: words[3]}, {$set: {status: 'DRAFT'}});
  try {
    const created = (await request(app).post(base()).set(headers(teacher)).send({...body(), kind: 'SENTENCES', source: {topicId: String(topic), unitIds: units.map(u => String(u._id))}}).expect(201)).body.data;
    expect(created.assignment.itemCount).toBe(2);
    expect(created.skipped).toEqual(units.slice(2).map(u => String(u._id)));
    await SentenceUnit.updateOne({_id: units[0]._id}, {$set: {reviewStatus: 'DRAFT'}});
    await DictionaryEntry.updateOne({_id: words[1]}, {$set: {status: 'DRAFT'}});
    const detail = (await request(app).get(`${base()}/${created.assignment.id}`).set(headers(student)).expect(200)).body.data;
    expect(detail.items.every((i: any) => i.state === 'UNAVAILABLE')).toBe(true);
    expect(detail.my).toMatchObject({total: 0, status: 'DONE'});
    expect((await board(created.assignment.id)).total).toBe(0);
  } finally {await DictionaryEntry.updateMany({_id: {$in: [words[1], words[3]]}}, {$set: {status: 'PUBLISHED'}});}
});

it('persists ASSIGNMENT_DUE dismissal through lazy refresh and sorts CSV like the board', async () => {
  const aid = await create();
  await request(app).get('/api/v1/me/assignments').set(headers(student)).expect(200);
  const notice = (await UserNotification.findOne({userId: student.id, kind: 'ASSIGNMENT_DUE'}))!;
  await request(app).delete(`/api/v1/users/notifications/${notice._id}`).set(headers(student)).expect(200);
  expect(await NotificationDismissal.exists({userId: student.id, key: notice.key})).toBeTruthy();
  await request(app).get('/api/v1/me/assignments').set(headers(student)).expect(200);
  expect(await UserNotification.exists({userId: student.id, kind: 'ASSIGNMENT_DUE'})).toBeNull();
  await ClassMembership.updateOne({classId, userId: student.id}, {$set: {classAlias: 'Z'}});
  await ClassMembership.updateOne({classId, userId: peer.id}, {$set: {classAlias: 'An'}});
  const expected = (await board(aid)).students.map((r: any) => csvCell(r.displayName));
  const csv = await request(app).get(`${base()}/${aid}/export.csv`).set(headers(teacher)).expect(200);
  expect(csv.text.trimEnd().split('\r\n').slice(2).map((line: string) => line.split(',')[0])).toEqual(expected);
});

it('requires a real camera pass in a camera assignment even with the global gate off; A7 is scoped and creates no evidence', async () => {
  vi.stubEnv('CAMERA_GATE_ENABLED', 'false');
  vi.spyOn(templates, 'signTemplateForVideo').mockReturnValue({status: 'READY', url: '/tpl.json', version: '1', hash: 'fixture'});
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), requirements: {cameraRequired: true}}).expect(201)).body.data.assignment.id;
  await WordProgress.create({userId: student.id, topicId: topic, entryId: words[20], stage: 'REMEMBERED', assignmentMasteryWithoutCameraAt: now});
  const guard = () => userTransaction(student.id, session => assertCameraProgress(student.id, topic, words[20], {stage: 'REMEMBERED', assignmentMasteryWithoutCameraAt: now}, {videoUrl: 'fixture'}, session, new Types.ObjectId(aid)));
  await expect(guard()).rejects.toMatchObject({code: 'CAMERA_REQUIRED'});
  expect((await board(aid)).students.find((r: any) => r.memberId)).toBeTruthy();
  expect((await board(aid)).students.every((r: any) => r.done === 0)).toBe(true);
  const before = JSON.stringify(await WordProgress.find({userId: student.id}).lean());
  const path = `${base()}/${aid}/camera-not-applicable`;
  await request(app).post(path).set(headers(other)).send({reason: 'NO_CAMERA'}).expect(404);
  await request(app).post(path).set(headers(student)).send({reason: 'invalid'}).expect(422);
  for (let i = 0; i < 2; i++) await request(app).post(path).set(headers(student)).send({reason: 'ACCESSIBILITY'}).expect(200, {success: true, data: {cameraNotApplicable: true}});
  await expect(guard()).resolves.toBe('NOT_APPLICABLE');
  expect(JSON.stringify(await WordProgress.find({userId: student.id}).lean())).toBe(before);
  expect(await LearningEvent.countDocuments({userId: student.id})).toBe(0);
  expect((await board(aid)).summary.cameraNotApplicable).toBe(1);
  expect(JSON.stringify(await board(aid))).not.toContain('ACCESSIBILITY');
  const otherAid = await create();
  await request(app).post(`${base()}/${otherAid}/camera-not-applicable`).set(headers(student)).send({reason: 'NO_CAMERA'}).expect(409);
  await Assignment.updateOne({_id: otherAid}, {$set: {'requirements.cameraRequired': true}});
  await expect(userTransaction(student.id, session => assertCameraProgress(student.id, topic, words[20], null, {videoUrl: 'fixture'}, session, new Types.ObjectId(otherAid)))).rejects.toMatchObject({code: 'CAMERA_REQUIRED'});
  await expect(userTransaction(student.id, session => assertCameraProgress(student.id, topic, words[20], {camera: {passedAt: now}}, {videoUrl: 'fixture'}, session, new Types.ObjectId(otherAid)))).resolves.toBe('REQUIRED');
  await expect(userTransaction(student.id, session => assertCameraProgress(student.id, topic, words[20], {camera: {bypass: {at: now, reason: 'NO_CAMERA'}}}, {videoUrl: 'fixture'}, session, new Types.ObjectId(otherAid)))).resolves.toBe('REQUIRED');
  await TopicEnrollment.create({userId: peer.id, topicId: topic});
  const failed = await recordCameraAttempt(peer.id, topic, {assignmentId: otherAid, entryId: String(words[20]), attemptId: 'required-camera-fail',
    outcome: 'FAIL', score: 0, quality: 1, reasons: [], templateVersion: '1', scorerVersion: cameraPolicy().scorerVersion, durationMs: 4000});
  expect(failed).toMatchObject({passed: false, unlocked: false});
});

it('applies camera PASS and mid-session A7 through practice completion with distinct provenance', async () => {
  vi.stubEnv('CAMERA_GATE_ENABLED', 'false');
  vi.spyOn(templates, 'signTemplateForVideo').mockReturnValue({status: 'READY', url: '/tpl.json', version: '1', hash: 'fixture'});
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), requirements: {cameraRequired: true}}).expect(201)).body.data.assignment.id;
  for (const actor of [student, peer]) {
    const started = await startPracticeSession(actor.id, topic, {page: 1, assignmentId: aid});
    const stored = (await PracticeSession.findById(started.sessionId))!;
    expect(stored.questions.some(q => q.direction === 'CAMERA' && q.required)).toBe(true);
    for (const q of stored.questions.filter(q => q.direction !== 'CAMERA')) await answerPracticeSession(actor.id, stored._id,
      {questionId: q.questionId, optionId: q.options.find(o => o.entryId.equals(q.targetEntryId))!.optionId, attempt: 1});
    if (actor === student) {
      await expect(completePracticeSession(actor.id, stored._id)).rejects.toMatchObject({code: 'PRACTICE_INCOMPLETE'});
      for (const entryId of words.slice(20)) await recordCameraAttempt(actor.id, topic, {assignmentId: aid, entryId: String(entryId), attemptId: `real-pass-${entryId}`,
        outcome: 'PASS', score: 1, quality: 1, reasons: [], templateVersion: '1', scorerVersion: cameraPolicy().scorerVersion, durationMs: 4000});
    } else {
      await request(app).post(`${base()}/${aid}/camera-not-applicable`).set(headers(actor)).send({reason: 'NO_CAMERA'}).expect(200);
      expect((await AssignmentProgress.findOne({assignmentId: aid, userId: actor.id}))!.cameraNotApplicableReason).toBe('NO_CAMERA');
    }
    await completePracticeSession(actor.id, stored._id);
    expect(await WordProgress.countDocuments({userId: actor.id, stage: 'REMEMBERED'})).toBe(5);
    expect(await WordProgress.countDocuments({userId: actor.id, assignmentMasteryWithoutCameraAt: {$exists: true}})).toBe(actor === student ? 0 : 5);
    expect(await LearningEvent.countDocuments({userId: actor.id, kind: 'CAMERA', 'camera.outcome': 'PASS'})).toBe(actor === student ? 5 : 0);
    expect(await LearningEvent.countDocuments({userId: actor.id, kind: 'PRACTICE', cameraRequirement: actor === student ? 'REQUIRED' : 'NOT_APPLICABLE'})).toBe(5);
  }
});

it('batches A2 A6 and P5 progress reads and rejects empty archived student lists', async () => {
  const aid = await create(), {_id, ...source} = (await Assignment.findById(aid))!.toObject();
  expect(_id).toBeTruthy(); await Assignment.insertMany(Array.from({length: 20}, () => source));
  const find = vi.spyOn(WordProgress, 'find');
  const member = (await ClassMembership.findOne({classId, userId: student.id}))!;
  for (const [path, actor] of [[base(), teacher], [`/api/v1/classes/${classId}/members/${member._id}/assignments`, teacher], ['/api/v1/me/assignments', student]] as const) {
    find.mockClear(); await request(app).get(path).set(headers(actor)).expect(200);
    // A6 also performs one separate, guarded lazy-due read.
    expect(find.mock.calls.length).toBeLessThanOrEqual(actor === student ? 2 : 1);
  }
  await Classroom.updateOne({_id: classId}, {$set: {status: 'ARCHIVED'}}); await Assignment.deleteMany({classId});
  await request(app).get(base()).set(headers(student)).expect(404);
});

it('exports a quoted BOM CSV with injection protection, Vietnam times, eligible rows and an audit', async () => {
  const aid = await create();
  await ClassMembership.updateOne({classId, userId: student.id}, {$set: {classAlias: '  =HYPERLINK("x")'}});
  await AssignmentProgress.create({classId, assignmentId: aid, userId: student.id, startedAt: now, activeSeconds: 90, answered: 4, correct: 3});
  const csv = await request(app).get(`${base()}/${aid}/export.csv`).set(headers(teacher)).expect(200).expect('Content-Type', /text\/csv/);
  expect(csv.text.startsWith('\uFEFF"# SignVoice export 2026-12-16"\r\n')).toBe(true);
  expect(csv.text).toContain('"startedAt","completedAt","activeMinutes","accuracy","late"\r\n');
  expect(csv.text).toContain('"\'  =HYPERLINK(""x"")"');
  expect(csv.text).toContain('"2026-12-16T13:00:00+07:00","","1.5","75","false"');
  for (const secret of [String(student.id), String(old.id), 'Bạn 1', 'assignment-']) expect(csv.text).not.toContain(secret);
  expect((await AuditLog.findOne({action: 'CLASS_PROGRESS_EXPORT', 'details.assignmentId': aid}))!.details).toEqual({classId: String(classId), assignmentId: aid, rowCount: 2});
  await request(app).get(`${base()}/${aid}/export.csv`).set(headers(student)).expect(403);
  const outsider = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: outsider.user.id}, {$set: {isGuest: false}});
  await request(app).get(`${base()}/${aid}/export.csv`).set('Authorization', `Bearer ${outsider.tokens.accessToken}`).expect(404);
  expect(await AuditLog.exists({userId: outsider.user.id, action: 'SECURITY_ALERT', 'details.classId': String(classId), 'details.route': '/classes/:id/assignments/:aid/export.csv'})).toBeTruthy();
  await Classroom.updateOne({_id: classId}, {$set: {status: 'ARCHIVED'}});
  await request(app).get(`${base()}/${aid}/export.csv`).set(headers(teacher)).expect(409);
  for (const cell of ['=1', ' +1', '-1', '@x', '\ttext', '\rtext', '\ntext']) expect(csvCell(cell)).toBe(`"'${cell}"`);
});

it('returns a fixed nudge receipt, never selects a subgroup, deduplicates per Vietnam day and respects settings', async () => {
  const aid = await create(), path = `/api/v1/classes/${classId}/nudge`;
  await UserSettings.updateOne({userId: peer.id}, {$set: {notificationsEnabled: false}}, {upsert: true});
  await UserSettings.updateOne({userId: student.id}, {$set: {language: 'en'}}, {upsert: true});
  await request(app).post(path).set(headers(teacher)).send({assignmentId: aid, memberIds: []}).expect(422);
  const nudge = () => request(app).post(path).set(headers(teacher)).send({assignmentId: aid}).expect(202, {success: true, data: {accepted: true}});
  await Promise.all([nudge(), nudge()]);
  expect(await UserNotification.countDocuments({kind: 'ASSIGNMENT_NUDGE'})).toBe(1);
  expect((await UserNotification.findOne({kind: 'ASSIGNMENT_NUDGE'}))!.title).toBe('Assignment reminder');
  expect(await AssignmentProgress.exists({assignmentId: aid, userId: old.id})).toBeNull();
  await AssignmentProgress.updateOne({assignmentId: aid, userId: student.id}, {$set: {lastNudgeAt: new Date(+now - 86400000)}});
  await nudge();
  expect(await UserNotification.countDocuments({kind: 'ASSIGNMENT_NUDGE'})).toBe(1);
  await WordProgress.insertMany(words.slice(20).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  await nudge();
  for (const audit of await AuditLog.find({action: 'CLASS_NUDGE', resourceId: classId})) expect(audit.details).toEqual({assignmentId: aid});
  await request(app).get('/api/v1/me/assignments').set(headers(student)).expect(200);
  expect(await UserNotification.exists({kind: 'ASSIGNMENT_DUE', userId: student.id})).toBeNull();
  await request(app).get('/api/v1/me/assignments').set(headers(peer)).expect(200);
  expect(await UserNotification.exists({kind: 'ASSIGNMENT_DUE', userId: peer.id})).toBeNull();
});

it('creates lazy due notices once, in-app only, and cancels all unread assignment notice kinds', async () => {
  const aid = await create();
  for (let i = 0; i < 2; i++) await request(app).get('/api/v1/me/assignments').set(headers(student)).expect(200);
  expect(await UserNotification.countDocuments({userId: student.id, kind: 'ASSIGNMENT_DUE'})).toBe(1);
  await request(app).post(`/api/v1/classes/${classId}/nudge`).set(headers(teacher)).send({assignmentId: aid}).expect(202);
  await NotificationDevice.create({userId: student.id, token: `be2-${aid}`, platform: 'android', sessionFamily: 'fixture', deliveredAt: new Date(0), expiresAt: new Date(Date.now() + 86400000)});
  const push = vi.fn(); await deliverNotificationBatch(push);
  expect(push).not.toHaveBeenCalled();
  await request(app).delete(`${base()}/${aid}`).set(headers(teacher)).send({}).expect(200);
  expect(await UserNotification.countDocuments({route: `/assignments/${aid}`, read: false})).toBe(0);
});

it('snapshots sentence versions, confirms unreviewed content and binds learning without the word prerequisite', async () => {
  const units = await SentenceUnit.insertMany(Array.from({length: 4}, (_, i) => ({topicId: topic, order: i, title: `Câu ${i}`, vietnameseMeaning: `Nghĩa ${i}`,
    constituentEntryIds: words.slice(0, 2), videoUrl: `https://example.test/sentence${i}.mp4`, type: 'SENTENCE', status: 'PUBLISHED',
    contentVersion: 1, reviewStatus: 'NEEDS_EXPERT_REVIEW', license: 'OWNER_RECORDED', orderable: true, orderReviewStatus: 'OWNER_APPROVED', allowedOrderings: [words.slice(0, 2).map(String)]})));
  const input = {...body(), kind: 'SENTENCES', source: {topicId: String(topic)}, requirements: {cameraRequired: true}};
  const warning = await request(app).post(base()).set(headers(teacher)).send(input).expect(409);
  expect(warning.body.error.code).toBe('UNREVIEWED_CONTENT_CONFIRM'); expect(warning.body.data.unitIds).toHaveLength(4);
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...input, acknowledgeUnreviewed: true}).expect(201)).body.data.assignment.id;
  const exercise = await startSentenceExercise(student.id, units[0]._id, 'ARRANGE_SIGNS', 'LEARN', aid);
  const answer = {exerciseId: exercise.exerciseId, entryIds: words.slice(0, 2).map(String)};
  expect((await answerSentence(student.id, units[0]._id, answer)).correct).toBe(true);
  expect((await answerSentence(student.id, units[0]._id, answer)).replayed).toBe(true);
  const stats = await AssignmentProgress.findOne({assignmentId: aid, userId: student.id});
  expect(stats).toMatchObject({answered: 1, correct: 1});
  expect((await board(aid)).students.some((r: any) => r.done === 1)).toBe(true);
  await SentenceUnit.updateMany({_id: {$in: units.map(u => u._id)}}, {$inc: {contentVersion: 1}});
  const detail = (await request(app).get(`${base()}/${aid}`).set(headers(student)).expect(200)).body.data;
  expect(detail.my).toMatchObject({done: 0, total: 0, percent: 100, status: 'DONE'});
  expect(detail.items.every((i: any) => i.state === 'UNAVAILABLE' && i.contentVersion === 1)).toBe(true);
  await expect(answerSentence(student.id, units[0]._id, answer)).rejects.toMatchObject({statusCode: 404});
});

it('exports only the caller classroom records through D1 and the full export', async () => {
  const aid = await create();
  await AssignmentProgress.create({assignmentId: aid, classId, userId: student.id, cameraNotApplicable: true, cameraNotApplicableReason: 'NO_CAMERA', startedAt: now});
  const mine = (await request(app).get('/api/v1/me/classes/export').set(headers(student)).expect(200)).body.data;
  expect(mine.assignmentProgress).toHaveLength(1); expect(mine.assignmentsCreated).toEqual([]);
  expect(Object.keys(mine.assignmentProgress[0]).sort()).toEqual(['assignmentId', 'cameraNotApplicable', 'cameraNotApplicableReason', 'lastNudgeAt', 'startedAt', 'completedAt', 'activeSeconds', 'attempts', 'answered', 'correct'].sort());
  expect(JSON.stringify(mine)).not.toContain(String(peer.id));
  const owner = (await request(app).get('/api/v1/users/data/export').set(headers(teacher)).expect(200)).body.data;
  expect(owner.assignmentsCreated).toEqual([{assignmentId: aid, classId: String(classId), title: 'Gia đình', kind: 'TOPIC', dueAt: new Date(+now + 3600000).toISOString(), itemCount: 5}]);
  expect(owner.classesOwned).toHaveLength(1); expect(owner.teacherProfile).toHaveLength(1);
});

it('cleans assignment data on leave, preserves personal learning and camera flags on reset, and purges archived retention atomically', async () => {
  const aid = await create();
  await WordProgress.create({userId: student.id, topicId: topic, entryId: words[20], stage: 'REMEMBERED'});
  await AssignmentProgress.create({assignmentId: aid, classId, userId: student.id, cameraNotApplicable: true});
  const before = JSON.stringify(await WordProgress.find({userId: student.id}).lean());
  await request(app).delete(`/api/v1/classes/${classId}/membership`).set(headers(student)).send({}).expect(200);
  expect(await AssignmentProgress.countDocuments({userId: student.id})).toBe(0);
  expect(await UserNotification.countDocuments({userId: student.id, route: `/assignments/${aid}`})).toBe(0);
  expect(JSON.stringify(await WordProgress.find({userId: student.id}).lean())).toBe(before);
  await AssignmentProgress.create({assignmentId: aid, classId, userId: peer.id, cameraNotApplicable: true});
  await userTransaction(peer.id, session => clearOwnedData(peer.id, session, false));
  expect((await AssignmentProgress.findOne({userId: peer.id}))!.cameraNotApplicable).toBe(true);
  await userTransaction(teacher.id, session => detachClassroomAccount(teacher.id, session, now));
  const archived = (await Classroom.findById(classId))!;
  expect(String(archived.ownerUserId)).toBe('000000000000000000000000'); expect(archived.status).toBe('ARCHIVED');
  expect((await Assignment.findById(aid))!).toMatchObject({status: 'CANCELLED'});
  expect(String((await Assignment.findById(aid))!.createdBy)).toBe('000000000000000000000000');
  await userTransaction(teacher.id, session => detachClassroomAccount(teacher.id, session, new Date(+now + 86400000)));
  expect(+(await Classroom.findById(classId))!.retentionUntil!).toBe(+archived.retentionUntil!);
  await sweepClassrooms(new Date(+now + 91 * 86400000)); await sweepClassrooms(new Date(+now + 91 * 86400000));
  expect(await Assignment.countDocuments({classId})).toBe(0); expect(await AssignmentProgress.countDocuments({classId})).toBe(0);
  expect(await Classroom.exists({_id: classId})).toBeNull(); expect(await Classroom.exists({_id: foreign})).toBeTruthy();
});

beforeAll(async () => {
  process.env.CLASS_JOIN_CODE_PEPPER = 'isolated-assignment-test-pepper-at-least-32';
  await connectDatabase(); app = await createApp();
  await Promise.all([DictionaryEntry.init(), TopicEnrollment.init(), WordProgress.init(), LearningEvent.init(), SentenceUnit.init(), SentenceProgress.init(), SentenceExercise.init()]);
  await ensureClassroomIndexes({provision: true});
  const actors: Actor[] = [];
  for (let i = 0; i < 5; i++) {
    const data = (await legacyGuestResponse()).body.data;
    const id = new Types.ObjectId(data.user.id);
    await User.updateOne({_id: id}, {$set: {isGuest: false, email: `assignment-${i}@example.test`}});
    actors.push({id, token: data.tokens.accessToken});
  }
  [teacher, other, student, old, peer] = actors;
  await TeacherApplication.create([{userId: teacher.id, displayName: 'Cô Mai', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED'},
    {userId: other.id, displayName: 'Cô Lan', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED'}]);
  topic = (await Category.create({name: 'Gia đình', slug: 'homework-family', status: 'ACTIVE'}))._id;
  words = (await DictionaryEntry.insertMany(Array.from({length: 25}, (_, i) => ({word: `Word ${String(i).padStart(2, '0')}`,
    definition: 'Fixture', categoryId: topic, createdBy: teacher.id, status: 'PUBLISHED', videoUrl: `https://example.test/${i}.mp4`})))) .map(row => row._id);
});
beforeEach(async () => {
  now = new Date('2026-12-16T06:00:00Z'); vi.spyOn(authClock, 'now').mockImplementation(() => now);
  // Independent cases must not share the production per-account write quota.
  const data = (await legacyGuestResponse()).body.data;
  teacher = {id: new Types.ObjectId(data.user.id), token: data.tokens.accessToken};
  await User.updateOne({_id: teacher.id}, {$set: {isGuest: false, email: `assignment-owner-${teacher.id}@example.test`}});
  await TeacherApplication.create({userId: teacher.id, displayName: 'Cô Mai', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED'});
  for (const model of [Assignment, AssignmentProgress, Classroom, ClassMembership, PracticeSession, ReviewQuiz, WordProgress, TopicEnrollment, LearningEvent, UserNotification, SignCollection, SentenceUnit, SentenceProgress, SentenceExercise]) await model.deleteMany({});
  await UserSettings.deleteMany({userId: {$in: [student.id, peer.id]}});
  classId = (await Classroom.create({ownerUserId: teacher.id, name: 'Lớp 1', consentVersion: classConsentVersion}))._id;
  foreign = (await Classroom.create({ownerUserId: other.id, name: 'Lớp khác', consentVersion: classConsentVersion}))._id;
  await ClassMembership.insertMany([{classId, userId: teacher.id, role: 'TEACHER', state: 'ACTIVE'}, {classId: foreign, userId: other.id, role: 'TEACHER', state: 'ACTIVE'},
    ...[student, old, peer].map((actor, index) => ({classId, userId: actor.id, role: 'STUDENT', state: 'ACTIVE', classAlias: `Bạn ${index}`,
      consentVersion: actor === old ? '2026-12-11' : classConsentVersion, consentAt: now, eligibilityConfirmedAt: now, joinedAt: now}))]);
});
afterEach(() => {vi.restoreAllMocks(); vi.unstubAllEnvs();});
afterAll(disconnectDatabase);

it('enforces teacher, class and student permissions, strict input and immutable snapshots', async () => {
  await request(app).post(base()).set(headers(other)).send(body()).expect(404);
  await request(app).post(base()).set(headers(student)).send(body()).expect(403);
  await request(app).post(base()).set(headers(teacher)).send({...body(), requirements: {cameraRequired: 'yes'}}).expect(422);
  await request(app).post(base()).set(headers(teacher)).send({...body(), openAt: new Date(+now + 7200000).toISOString()}).expect(422);
  const aid = await create();
  const saved = (await Assignment.findById(aid))!;
  expect(saved.items.map(item => String(item.refId))).toEqual(words.slice(20).map(String));
  await request(app).patch(`${base()}/${aid}`).set(headers(teacher)).send({items: []}).expect(422).expect(res => expect(res.body.error.code).toBe('ASSIGNMENT_ITEMS_IMMUTABLE'));
  await request(app).patch(`${base()}/${aid}`).set(headers(teacher)).send({title: 'Tên mới'}).expect(200);
  await request(app).get(`/api/v1/classes/${foreign}/assignments/${aid}`).set(headers(other)).expect(404);
  await request(app).get(`${base()}/${aid}/progress`).set(headers(student)).expect(403);
  await request(app).get(`${base()}/${aid}`).set(headers(other)).expect(404);
  const learning = `/api/v1/learning/topics/${topic}?assignmentId=${aid}&inlineThumbs=0`;
  const list = (await request(app).get(learning).set(headers(student)).expect(200)).body.data;
  expect(list.items).toHaveLength(5); expect(list.items.every((item: {unlocked: boolean}) => item.unlocked)).toBe(true);
  await request(app).get(learning).set(headers(other)).expect(404);
  await request(app).get(learning).set(headers(old)).expect(404);
  await request(app).patch(`/api/v1/learning/words/${words[0]}/progress`).set(headers(student)).send({stage: 'LEARNING', assignmentId: aid}).expect(404);
  await ClassMembership.updateOne({classId, userId: student.id}, {$set: {state: 'REMOVED'}});
  await request(app).get(learning).set(headers(student)).expect(404);
});

it('only snapshots owned collections and keeps source changes independent', async () => {
  const source = await SignCollection.create({userId: teacher.id, name: 'Bộ của tôi', entryIds: words.slice(0, 5)});
  const input = {...body(), kind: 'COLLECTION', source: {collectionId: String(source._id)}};
  await request(app).post(`/api/v1/classes/${foreign}/assignments`).set(headers(other)).send(input).expect(404);
  const aid = (await request(app).post(base()).set(headers(teacher)).send(input).expect(201)).body.data.assignment.id;
  await SignCollection.updateOne({_id: source._id}, {$set: {entryIds: words.slice(10)}});
  expect((await Assignment.findById(aid))!.items.map(item => String(item.refId))).toEqual(words.slice(0, 5).map(String));
  await request(app).delete(`${base()}/${aid}`).set(headers(teacher)).send({}).expect(200);
  await request(app).get(`${base()}/${aid}`).set(headers(student)).expect(404);
  expect(await UserNotification.exists({key: `ASSIGNMENT_NEW:${aid}`, read: false})).toBeNull();
  expect(await AuditLog.exists({action: 'ASSIGNMENT_CANCEL', 'details.assignmentId': aid})).toBeTruthy();
});

it('uses the eligible set and explicit whitelists for P1 and P5', async () => {
  const aid = await create();
  await WordProgress.create({userId: student.id, topicId: topic, entryId: words[20], stage: 'REMEMBERED'});
  await WordProgress.create({userId: old.id, topicId: topic, entryId: words[21], stage: 'REMEMBERED'});
  const result = await board(aid);
  expect(result.students).toHaveLength(2); expect(result.summary.pendingConsent).toBe(1);
  expect(result.summary).toMatchObject({notStarted: 1, inProgress: 1, done: 0, avgActiveSeconds: 0});
  const whitelist = ['memberId', 'displayName', 'status', 'done', 'total', 'percent', 'signsMemorised', 'startedAt', 'completedAt', 'activeSeconds', 'accuracy', 'late', 'cameraNotApplicable'].sort();
  for (const row of result.students) expect(Object.keys(row).sort()).toEqual(whitelist);
  const member = (await ClassMembership.findOne({classId, userId: student.id}))!;
  const perStudent = (await request(app).get(`/api/v1/classes/${classId}/members/${member._id}/assignments`).set(headers(teacher)).expect(200)).body.data.items[0];
  expect(Object.keys(perStudent).sort()).toEqual(['assignmentId', 'title', 'dueAt', 'status', 'done', 'total', 'percent', 'startedAt', 'completedAt', 'activeSeconds', 'accuracy'].sort());
  expect(perStudent.percent).toBe(20);
  const oldMember = (await ClassMembership.findOne({classId, userId: old.id}))!;
  await request(app).get(`/api/v1/classes/${classId}/members/${oldMember._id}/assignments`).set(headers(teacher)).expect(404);
  await ClassMembership.deleteOne({_id: member._id});
  expect((await board(aid)).students).toHaveLength(1);
});

it('records DONE and DONE_LATE at the first completing write and preserves completion after regression', async () => {
  const aid = await create();
  await Assignment.updateOne({_id: aid}, {$set: {dueAt: new Date(+now + 120000)}});
  await WordProgress.insertMany(words.slice(20, 24).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  const progress = () => request(app).patch(`/api/v1/learning/words/${words[24]}/progress`).set(headers(student));
  await progress().send({stage: 'LEARNING', assignmentId: aid}).expect(200);
  now = new Date(+now + 60000);
  await progress().send({stage: 'REMEMBERED', assignmentId: aid}).expect(200);
  const done = (await board(aid)).students.find((row: {status: string}) => row.status === 'DONE');
  expect(done).toMatchObject({activeSeconds: 60, accuracy: null, late: false, percent: 100, completedAt: now.toISOString()});
  now = new Date(+now + 120000);
  expect((await board(aid)).students.find((row: {memberId: string}) => row.memberId === done.memberId).status).toBe('DONE');
  expect((await board(aid)).students.some((row: {status: string}) => row.status === 'LATE')).toBe(true);
  for (const entryId of words.slice(20)) await request(app).patch(`/api/v1/learning/words/${entryId}/progress`).set(headers(peer)).send({stage: 'REMEMBERED', assignmentId: aid}).expect(200);
  expect((await board(aid)).students.some((row: {status: string}) => row.status === 'DONE_LATE' && row.late)).toBe(true);
  const completeAt = (await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!.completedAt;
  await progress().send({stage: 'REVIEW', assignmentId: aid}).expect(200);
  expect((await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!.completedAt).toEqual(completeAt);
});

it('caps session estimates at 20 minutes and ends on gaps longer than five minutes', () => {
  let timing = newAssignmentTiming(), total = 0;
  for (let i = 0; i < 10; i++) {now = new Date(+now + 180000); const next = advanceAssignmentTiming(timing); total += next.added; timing = next.timing;}
  expect(total).toBe(1200); expect(timing.ended).toBe(true);
  timing = newAssignmentTiming(); now = new Date(+now + 300000);
  const boundary = advanceAssignmentTiming(timing); expect(boundary.added).toBe(300);
  now = new Date(+now + 300001); const idle = advanceAssignmentTiming(boundary.timing);
  expect(idle.added).toBe(0); expect(idle.timing.ended).toBe(true);
});

it('binds server practice answers, isolates accuracy/time and rejects switching or revoked contexts', async () => {
  const aid = await create();
  const result = await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
  const stored = (await PracticeSession.findById(result.sessionId))!;
  expect(stored.assignmentId?.toString()).toBe(aid); expect(result.cameraRequired).toBe(false);
  expect(stored.questions.every(q => words.slice(20).some(id => id.equals(q.targetEntryId)))).toBe(true);
  for (const q of stored.questions) {
    now = new Date(+now + 10000);
    const input = {questionId: q.questionId, optionId: q.options.find(o => o.entryId.equals(q.targetEntryId))!.optionId, attempt: 1, assignmentId: aid};
    await answerPracticeSession(student.id, stored._id, input);
    await answerPracticeSession(student.id, stored._id, input);
  }
  await completePracticeSession(student.id, stored._id, false, aid);
  const stats = (await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!;
  expect(stats.answered).toBe(stored.questions.length); expect(stats.correct).toBe(stored.questions.length); expect(stats.activeSeconds).toBe(stored.questions.length * 10);
  expect(await WordProgress.countDocuments({userId: student.id, assignmentMasteryWithoutCameraAt: {$exists: true}})).toBeGreaterThan(0);
  expect(await LearningEvent.exists({userId: student.id, kind: 'CAMERA'})).toBeNull();
  const another = await create();
  await expect(completePracticeSession(student.id, stored._id, false, another)).rejects.toMatchObject({statusCode: 404});
  await ClassMembership.deleteOne({classId, userId: student.id});
  await expect(completePracticeSession(student.id, stored._id, false, aid)).rejects.toMatchObject({statusCode: 404});
  expect((await AssignmentProgress.findById(stats._id))!.answered).toBe(stats.answered);
});

it('binds video recall and validates every answer/submit against the current membership', async () => {
  const aid = await create();
  const quiz = (await request(app).post(`/api/v1/learning/topics/${topic}/quiz`).set(headers(student)).send({format: 'VIDEO_RECALL', assignmentId: aid}).expect(200)).body.data;
  const stored = (await ReviewQuiz.findById(quiz._id))!;
  expect(String(stored.assignmentId)).toBe(aid); expect(stored.questions).toHaveLength(5);
  for (const q of stored.questions) {
    now = new Date(+now + 10000);
    await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/check`).set(headers(student)).send({entryId: q.entryId, answer: q.word, assignmentId: aid}).expect(200);
  }
  await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set(headers(student)).send({assignmentId: aid}).expect(200);
  const stats = (await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!;
  expect(stats).toMatchObject({answered: 5, correct: 5, activeSeconds: 50});
  await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set(headers(student)).send({assignmentId: aid}).expect(200);
  expect((await AssignmentProgress.findById(stats._id))!.answered).toBe(5);
  await ClassMembership.updateOne({classId, userId: student.id}, {$set: {consentVersion: 'old'}});
  await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set(headers(student)).send({assignmentId: aid}).expect(404);
});

it('limits assignments to 200 items and serializes the final active assignment slot', async () => {
  const more = await DictionaryEntry.insertMany(Array.from({length: 176}, (_, i) => ({word: `Extra ${i}`, definition: 'Fixture', categoryId: topic,
    createdBy: teacher.id, status: 'PUBLISHED', videoUrl: `https://example.test/extra-${i}.mp4`})));
  try {await request(app).post(base()).set(headers(teacher)).send({...body(), source: {topicId: String(topic)}}).expect(422);}
  finally {await DictionaryEntry.deleteMany({_id: {$in: more.map(row => row._id)}});}
  const aid = await create(), source = (await Assignment.findById(aid))!.toObject();
  const {_id, ...fields} = source; expect(_id).toBeTruthy();
  await Assignment.insertMany(Array.from({length: 198}, () => fields));
  const results = await Promise.all([request(app).post(base()).set(headers(teacher)).send(body()), request(app).post(base()).set(headers(teacher)).send(body())]);
  expect(results.map(row => row.status).sort()).toEqual([201, 409]);
  expect(await Assignment.countDocuments({classId, status: 'ACTIVE'})).toBe(200);
});

it('provisions declared indexes and creates only in-app notifications respecting preferences', async () => {
  await ensureClassroomIndexes();
  await UserSettings.updateOne({userId: student.id}, {$set: {notificationsEnabled: false}}, {upsert: true});
  const aid = await create();
  expect(await UserNotification.exists({userId: student.id, key: `ASSIGNMENT_NEW:${aid}`})).toBeNull();
  expect(await UserNotification.exists({userId: peer.id, kind: 'ASSIGNMENT_NEW'})).toBeTruthy();
  expect(await UserNotification.exists({userId: old.id, kind: 'ASSIGNMENT_NEW'})).toBeNull();
  expect((await request(app).get(`/api/v1/classes/${classId}/privacy`).set(headers(student)).expect(200)).body.data).toMatchObject({version: '2026-12-16', shows: expect.arrayContaining(['ASSIGNMENT_ACTIVE_TIME_ESTIMATE', 'ASSIGNMENT_ACCURACY'])});
});

it('keeps pre-existing/self-study mastery separate from context time and hides unavailable items', async () => {
  await WordProgress.insertMany(words.slice(20).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  const aid = await create();
  const result = await board(aid);
  const mine = result.students.find((row: {status: string}) => row.status === 'DONE');
  expect(mine).toMatchObject({activeSeconds: 0, accuracy: null, startedAt: null, completedAt: null});
  expect(await AssignmentProgress.exists({assignmentId: aid, userId: student.id})).toBeNull();
  await DictionaryEntry.updateOne({_id: words[24]}, {$set: {status: 'ARCHIVED'}});
  try {
    const detail = (await request(app).get(`${base()}/${aid}`).set(headers(student)).expect(200)).body.data;
    expect(detail.my).toMatchObject({done: 4, total: 4, percent: 100});
    expect(detail.items.find((item: {refId: string}) => item.refId === String(words[24])).state).toBe('UNAVAILABLE');
  } finally {await DictionaryEntry.updateOne({_id: words[24]}, {$set: {status: 'PUBLISHED'}});}
});

it('only exposes hard words after five eligible students each have enough failures', async () => {
  const users = [student.id, peer.id, ...Array.from({length: 3}, () => new Types.ObjectId())];
  await User.collection.insertMany(users.slice(2).map((_id, index) => ({_id, email: `hard-${index}@example.test`, status: 'ACTIVE', isGuest: false})));
  await ClassMembership.insertMany(users.slice(2).map((userId, index) => ({classId, userId, role: 'STUDENT', state: 'ACTIVE',
    classAlias: `Nhóm ${index}`, consentVersion: classConsentVersion, consentAt: now, eligibilityConfirmedAt: now})));
  const aid = await create();
  await LearningEvent.insertMany(users.flatMap(userId => [1, 2].map(attempt => ({userId, topicId: topic, entryId: words[20],
    kind: 'PRACTICE', word: 'Word 20', topicName: 'Gia đình', score: 0, practiceId: `hard:${userId}:${attempt}`}))));
  expect((await board(aid)).hardWords).toEqual({visible: true, items: [{refId: String(words[20]), title: 'Word 20', kind: 'WORD'}]});
  await ClassMembership.updateOne({classId, userId: users[4]}, {$set: {consentVersion: 'old'}});
  expect((await board(aid)).hardWords).toEqual({visible: false, items: []});
});

it('excludes ASSIGNMENT_NEW from a mixed push batch triggered by another notification', async () => {
  vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', 'fixture-only'); vi.stubEnv('FIREBASE_PROJECT_ID', 'fixture-only');
  await UserSettings.updateOne({userId: student.id}, {$set: {notificationsEnabled: true}}, {upsert: true});
  await request(app).post('/api/v1/users/notification-devices').set(headers(student)).send({token: 'fixture-homework-push-token', platform: 'android'}).expect(200);
  const aid = await create();
  await UserNotification.updateOne({userId: student.id, key: `ASSIGNMENT_NEW:${aid}`}, {$set: {createdAt: new Date(Date.now() + 1)}});
  await UserNotification.create({userId: student.id, key: 'TEST:homework-mixed', kind: 'TEST', title: 'Test', body: 'Test',
    route: '/notifications', createdAt: new Date(Date.now() + 2), expiresAt: new Date(Date.now() + 86400000)});
  const send = vi.fn().mockResolvedValue(undefined);
  await deliverNotificationBatch(send, student.id);
  expect(send).toHaveBeenCalled();
  expect(send.mock.calls.every(call => call[1].kind !== 'ASSIGNMENT_NEW')).toBe(true);
  expect(await UserNotification.exists({userId: student.id, kind: 'ASSIGNMENT_NEW'})).toBeTruthy();
  await NotificationDevice.deleteMany({userId: student.id});
});

it('recreates bound practice and quiz drafts when a snapshotted word becomes unavailable', async () => {
  const aid = await create();
  const practice = await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
  const quiz = (await request(app).post(`/api/v1/learning/topics/${topic}/quiz`).set(headers(student)).send({format: 'VIDEO_RECALL', assignmentId: aid}).expect(200)).body.data;
  await DictionaryEntry.updateOne({_id: words[24]}, {$set: {status: 'ARCHIVED'}});
  try {
    const next = await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
    expect(next.sessionId).not.toBe(practice.sessionId);
    expect((await PracticeSession.findById(next.sessionId))!.questions.every(q => !q.targetEntryId.equals(words[24]))).toBe(true);
    const retry = (await request(app).post(`/api/v1/learning/topics/${topic}/quiz`).set(headers(student)).send({format: 'VIDEO_RECALL', assignmentId: aid}).expect(200)).body.data;
    expect(retry._id).not.toBe(quiz._id); expect(retry.questions).toHaveLength(4);
    expect((await Assignment.findById(aid))!.items).toHaveLength(5);
  } finally {await DictionaryEntry.updateOne({_id: words[24]}, {$set: {status: 'PUBLISHED'}});}
});

it('does not mark already-complete prior study as late when a bound session is opened after the deadline', async () => {
  await WordProgress.insertMany(words.slice(20).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  const aid = await create();
  await Assignment.updateOne({_id: aid}, {$set: {dueAt: new Date(+now - 1000)}});
  const result = await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
  const stored = (await PracticeSession.findById(result.sessionId))!;
  for (const q of stored.questions) await answerPracticeSession(student.id, stored._id, {questionId: q.questionId,
    optionId: q.options.find(o => o.entryId.equals(q.targetEntryId))!.optionId, attempt: 1});
  await completePracticeSession(student.id, stored._id);
  const mine = (await board(aid)).students.find((row: {startedAt: string | null}) => row.startedAt !== null);
  expect(mine).toMatchObject({status: 'DONE', late: false, completedAt: null});
});

it('unlocks later snapshot pages and cursor writes without unlocking personal or unrelated words', async () => {
  const aid = await create();
  await Assignment.updateOne({_id: aid}, {$set: {items: words.map(refId => ({kind: 'WORD', refId}))}});
  await TopicEnrollment.create({userId: student.id, topicId: topic});
  const assigned = await topicWords(student.id, topic, 2, undefined, {assignmentId: aid, inlineThumbs: false});
  expect(assigned.items).toHaveLength(5);
  expect(assigned.items.every(item => item.unlocked)).toBe(true);
  expect((await topicWords(student.id, topic, 2, undefined, {inlineThumbs: false})).items.every(item => !item.unlocked)).toBe(true);
  expect(await updateStudyCursor(student.id, topic, words[24], 0, aid)).toMatchObject({conflict: false, cursor: {entryId: String(words[24])}});
  await expect(updateStudyCursor(student.id, topic, words[23], 1)).rejects.toMatchObject({code: 'CURSOR_ENTRY_LOCKED'});
  const offset = await create();
  await expect(readStudyCursor(student.id, topic, String(words[0]), offset)).rejects.toMatchObject({statusCode: 404});
  await expect(updateStudyCursor(student.id, topic, words[0], 1, offset)).rejects.toMatchObject({statusCode: 404});
  const camera = {attemptId: 'assignment_camera_1', entryId: String(words[24]), score: 0, quality: 0,
    templateVersion: '1', scorerVersion: cameraPolicy().scorerVersion, durationMs: 0, outcome: 'BYPASS', bypassReason: 'NO_CAMERA'};
  await expect(recordCameraAttempt(student.id, topic, camera)).rejects.toMatchObject({code: 'LESSON_PAGE_LOCKED'});
  expect(await recordCameraAttempt(student.id, topic, {...camera, assignmentId: offset})).toMatchObject({bypass: true, unlocked: true});
  await expect(recordCameraAttempt(student.id, topic, {...camera, entryId: String(words[0]), assignmentId: offset})).rejects.toMatchObject({statusCode: 404});
});

it.each([false, true])('preserves practice answers across personal and two assignment contexts (reverse=%s)', async reverse => {
  const a = await create(), b = await create();
  await TopicEnrollment.create({userId: student.id, topicId: topic});
  const contexts = reverse ? [b, a, undefined] : [undefined, a, b];
  const saved: {assignmentId: string | undefined; id: string; questionId: string}[] = [];
  for (const assignmentId of contexts) {
    const draft = await startPracticeSession(student.id, topic, {page: 1, assignmentId});
    const row = (await PracticeSession.findById(draft.sessionId))!, q = row.questions[0];
    await answerPracticeSession(student.id, row._id, {questionId: q.questionId,
      optionId: q.options.find(o => o.entryId.equals(q.targetEntryId))!.optionId, attempt: 1});
    saved.push({assignmentId, id: draft.sessionId, questionId: q.questionId});
  }
  for (const item of saved.reverse()) {
    expect((await startPracticeSession(student.id, topic, {page: 1, assignmentId: item.assignmentId})).sessionId).toBe(item.id);
    const row = (await PracticeSession.findById(item.id))!;
    expect(row.status).toBe('OPEN');
    expect(row.questions.find(q => q.questionId === item.questionId)!.attempts).toHaveLength(1);
  }
  expect(await PracticeSession.countDocuments({userId: student.id, status: 'OPEN'})).toBe(3);
});

it.each([false, true])('preserves recall answers across personal and two assignment contexts (reverse=%s)', async reverse => {
  const a = await create(), b = await create();
  await TopicEnrollment.create({userId: student.id, topicId: topic});
  await WordProgress.insertMany(words.map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REVIEW'})));
  const contexts = reverse ? [b, a, undefined] : [undefined, a, b];
  const saved: {assignmentId: string | undefined; id: string}[] = [];
  for (const assignmentId of contexts) {
    const quiz = await startReviewQuiz(student.id, topic, 'VIDEO_RECALL', assignmentId);
    const row = (await ReviewQuiz.findById(quiz._id))!, q = row.questions[0];
    await checkReviewRecall(student.id, row._id, q.entryId, q.word);
    saved.push({assignmentId, id: quiz._id});
  }
  for (const item of saved.reverse()) {
    expect((await startReviewQuiz(student.id, topic, 'VIDEO_RECALL', item.assignmentId))._id).toBe(item.id);
    const row = (await ReviewQuiz.findById(item.id))!;
    expect(row.status).toBe('DRAFT'); expect(row.recallResponses).toHaveLength(1);
  }
  expect(await ReviewQuiz.countDocuments({userId: student.id, status: 'DRAFT'})).toBe(3);
});

it('does not let cancelled assignment recall block personal camera review', async () => {
  const aid = await create();
  await startReviewQuiz(student.id, topic, 'VIDEO_RECALL', aid);
  await Assignment.updateOne({_id: aid}, {$set: {status: 'CANCELLED'}});
  await WordProgress.insertMany(words.slice(0, 5).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REVIEW'})));
  const personal = await startReviewQuiz(student.id, topic, 'CAMERA');
  expect((await ReviewQuiz.findById(personal._id))!.kind).toBe('CAMERA');
  expect(await ReviewQuiz.countDocuments({userId: student.id, status: 'DRAFT'})).toBe(2);
});

it.each(['old consent', 'no consent', 'no eligibility', 'archived class', 'suspended owner', 'unbound owner'])('collects no completion timestamp with %s', async reason => {
  const actor = reason === 'old consent' ? old : student;
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), source: {topicId: String(topic), offset: 0, limit: 5}}).expect(201)).body.data.assignment.id;
  await TopicEnrollment.create({userId: actor.id, topicId: topic});
  await WordProgress.insertMany(words.slice(0, 4).map(entryId => ({userId: actor.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  if (reason === 'no consent') await ClassMembership.updateOne({classId, userId: actor.id}, {$set: {consentAt: null}});
  if (reason === 'no eligibility') await ClassMembership.updateOne({classId, userId: actor.id}, {$set: {eligibilityConfirmedAt: null}});
  if (reason === 'archived class') await Classroom.updateOne({_id: classId}, {$set: {status: 'ARCHIVED'}});
  if (reason === 'suspended owner') await TeacherApplication.updateOne({userId: teacher.id}, {$set: {classroomAccessSuspended: true}});
  if (reason === 'unbound owner') await ClassMembership.updateOne({classId, userId: teacher.id}, {$set: {state: 'REMOVED'}});
  try {
    await request(app).patch(`/api/v1/learning/words/${words[4]}/progress`).set(headers(actor)).send({stage: 'REMEMBERED'}).expect(200);
    expect(await AssignmentProgress.exists({assignmentId: aid, userId: actor.id})).toBeNull();
  } finally {
    await Classroom.updateOne({_id: classId}, {$set: {status: 'ACTIVE'}});
    await TeacherApplication.updateOne({userId: teacher.id}, {$set: {classroomAccessSuspended: false}});
    await ClassMembership.updateOne({classId, userId: teacher.id}, {$set: {state: 'ACTIVE'}});
    await ClassMembership.updateOne({classId, userId: actor.id}, {$set: {consentVersion: classConsentVersion, consentAt: now, eligibilityConfirmedAt: now}});
  }
  // Re-consent and an idempotent self-study write must not backfill the earlier completion time.
  await request(app).patch(`/api/v1/learning/words/${words[4]}/progress`).set(headers(actor)).send({stage: 'REMEMBERED'}).expect(200);
  const member = (await ClassMembership.findOne({classId, userId: actor.id}))!;
  expect((await board(aid)).students.find((row: {memberId: string}) => row.memberId === String(member._id))).toMatchObject({status: 'DONE', completedAt: null, startedAt: null});
});

it('counts eligible self-study completion without assignment time or accuracy', async () => {
  const aid = (await request(app).post(base()).set(headers(teacher)).send({...body(), source: {topicId: String(topic), offset: 0, limit: 5}}).expect(201)).body.data.assignment.id;
  await TopicEnrollment.create({userId: student.id, topicId: topic});
  await WordProgress.insertMany(words.slice(0, 4).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
  await request(app).patch(`/api/v1/learning/words/${words[4]}/progress`).set(headers(student)).send({stage: 'REMEMBERED'}).expect(200);
  expect((await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!.completedAt).toEqual(now);
  expect((await board(aid)).students.find((row: {status: string}) => row.status === 'DONE')).toMatchObject({activeSeconds: 0, startedAt: null, accuracy: null});
});

it('excludes published words in inactive topics consistently from snapshots, detail, completion and board', async () => {
  const aid = await create();
  const inactive = (await Category.create({name: 'Unavailable', slug: `inactive-${new Types.ObjectId()}`, status: 'ARCHIVED'}))._id;
  await DictionaryEntry.updateOne({_id: words[24]}, {$set: {categoryId: inactive}});
  try {
    const collection = await SignCollection.create({userId: teacher.id, name: 'Mixed availability', entryIds: words.slice(20)});
    const created = (await request(app).post(base()).set(headers(teacher)).send({...body(), kind: 'COLLECTION', source: {collectionId: String(collection._id)}}).expect(201)).body.data;
    expect(created.skipped).toEqual([String(words[24])]); expect(created.assignment.itemCount).toBe(4);
    await request(app).patch(`/api/v1/learning/words/${words[20]}/progress`).set(headers(student)).send({stage: 'REMEMBERED', assignmentId: aid}).expect(200);
    await WordProgress.insertMany(words.slice(21, 23).map(entryId => ({userId: student.id, topicId: topic, entryId, stage: 'REMEMBERED'})));
    await request(app).patch(`/api/v1/learning/words/${words[23]}/progress`).set(headers(student)).send({stage: 'REMEMBERED', assignmentId: aid}).expect(200);
    expect((await AssignmentProgress.findOne({assignmentId: aid, userId: student.id}))!.completedAt).toEqual(now);
    await Category.updateOne({_id: topic}, {$set: {status: 'ARCHIVED'}});
    const detail = (await request(app).get(`${base()}/${aid}`).set(headers(student)).expect(200)).body.data;
    expect(detail.items.every((item: {state: string}) => item.state === 'UNAVAILABLE')).toBe(true);
    expect(detail.my).toMatchObject({done: 0, total: 0});
    expect((await board(aid)).total).toBe(0);
  } finally {
    await Category.updateOne({_id: topic}, {$set: {status: 'ACTIVE'}});
    await DictionaryEntry.updateOne({_id: words[24]}, {$set: {categoryId: topic}});
    await Category.deleteOne({_id: inactive});
  }
});

it('shares the hourly assignment limit across mixed-case class ids and minute boundaries', async () => {
  const data = (await legacyGuestResponse()).body.data, id = new Types.ObjectId(data.user.id);
  await User.updateOne({_id: id}, {$set: {isGuest: false, email: 'rate-owner@example.test'}});
  await TeacherApplication.create({userId: id, displayName: 'Rate owner', organisation: 'Fixture', role: 'TEACHER', status: 'APPROVED'});
  const cid = new Types.ObjectId('abcdefabcdefabcdefabcdef');
  await Classroom.create({_id: cid, ownerUserId: id, name: 'Rate limit', consentVersion: classConsentVersion});
  await ClassMembership.create({classId: cid, userId: id, role: 'TEACHER', state: 'ACTIVE'});
  vi.useFakeTimers({toFake: ['Date'], now: Date.now()});
  try {
    const post = (upper: boolean) => request(app).post(`/api/v1/classes/${upper ? String(cid).toUpperCase() : cid}/assignments`)
      .set(headers({id, token: data.tokens.accessToken})).send({...body(), notifyStudents: false});
    for (let i = 0; i < 20; i++) await post(false).expect(201);
    vi.setSystemTime(Date.now() + 61000);
    for (let i = 0; i < 10; i++) await post(true).expect(201);
    await post(true).expect(429);
    expect(await Assignment.countDocuments({classId: cid})).toBe(30);
  } finally {vi.useRealTimers();}
});

it('rolls legacy draft indexes forward at startup without deleting drafts and fails closed before provisioning', async () => {
  const aid = await create();
  await startPracticeSession(student.id, topic, {page: 1, assignmentId: aid});
  await startReviewQuiz(student.id, topic, 'VIDEO_RECALL', aid);
  const practiceCount = await PracticeSession.countDocuments(), quizCount = await ReviewQuiz.countDocuments();
  // Emulate TEST's old indexes after the new model has been loaded.
  for (const [model, name] of [[PracticeSession, 'open_practice_context_scope'], [ReviewQuiz, 'draft_topic_context_scope']] as const) {
    if ((await model.collection.indexes()).some(index => index.name === name)) await model.collection.dropIndex(name);
  }
  await PracticeSession.collection.createIndex({userId: 1, topicId: 1, page: 1}, {unique: true, partialFilterExpression: {status: 'OPEN'}});
  await ReviewQuiz.collection.createIndex({userId: 1, topicId: 1}, {name: 'draft_topic_scope', unique: true, partialFilterExpression: {status: 'DRAFT', topicId: {$exists: true}}});
  try {
    await expect(ensureClassroomIndexes()).rejects.toMatchObject({code: 'CLASS_INDEXES_NOT_READY'});
    await ensureClassroomIndexes({provision: true});
    await ensureClassroomIndexes({provision: true});
    expect((await PracticeSession.collection.indexes()).some(index => index.name === 'userId_1_topicId_1_page_1')).toBe(false);
    expect((await ReviewQuiz.collection.indexes()).some(index => index.name === 'draft_topic_scope')).toBe(false);
    expect(await PracticeSession.countDocuments()).toBe(practiceCount);
    expect(await ReviewQuiz.countDocuments()).toBe(quizCount);
    const b = await create();
    await startPracticeSession(student.id, topic, {page: 1, assignmentId: b});
    await startReviewQuiz(student.id, topic, 'VIDEO_RECALL', b);
    expect(await PracticeSession.countDocuments({status: 'OPEN'})).toBe(2);
    expect(await ReviewQuiz.countDocuments({status: 'DRAFT'})).toBe(2);
  } finally {
    await ensureClassroomIndexes({provision: true});
  }
});
