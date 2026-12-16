import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CURRENT_CONSENT_VERSION,
  TEACHER_PROGRESS_ROW_KEYS,
  assignmentPracticeHref,
  computeCompletionPercent,
  countDueSoonAssignments,
  decodeAssignmentProgressBoard,
  decodeCreatedAssignment,
  decodeMemberAssignments,
  decodeMyAssignments,
  decodeProgressRow,
  decodeStudentAssignmentDetail,
  decodeTeacherAssignmentList,
  deriveStudentAssignmentStatus,
  filterStudentAssignments,
  filterTeacherAssignments,
  formatAccuracy,
  formatActiveDuration,
  needsConsent20261216,
  sortProgressRows,
} from '../lib/homework.ts';
import { createHomeworkFixtureStore } from '../lib/homework-fixtures.ts';
import viClassroom from '../messages/vi/classroom.ts';
import enClassroom from '../messages/en/classroom.ts';

const classId = 'c'.repeat(24);
const assignmentId = 'a'.repeat(24);
const topicId = '1'.repeat(24);
const collectionId = '2'.repeat(24);
const memberId = 'b'.repeat(24);
const wordId = '3'.repeat(24);

test('deriveStudentAssignmentStatus covers NOT_STARTED, IN_PROGRESS, DONE, LATE, DONE_LATE', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const tomorrow = '2026-12-17T12:00:00Z';
  const yesterday = '2026-12-15T12:00:00Z';

  assert.equal(deriveStudentAssignmentStatus({ done: 0, total: 8, dueAt: tomorrow, now }), 'NOT_STARTED');
  assert.equal(deriveStudentAssignmentStatus({ done: 0, total: 8, hasActivity: true, dueAt: tomorrow, now }), 'IN_PROGRESS');
  assert.equal(deriveStudentAssignmentStatus({ done: 3, total: 8, dueAt: tomorrow, now }), 'IN_PROGRESS');
  assert.equal(deriveStudentAssignmentStatus({ done: 8, total: 8, dueAt: tomorrow, completedAt: '2026-12-16T11:00:00Z', now }), 'DONE');
  assert.equal(deriveStudentAssignmentStatus({ done: 3, total: 8, dueAt: yesterday, now }), 'LATE');
  assert.equal(deriveStudentAssignmentStatus({ done: 0, total: 8, dueAt: yesterday, now }), 'LATE');
  assert.equal(deriveStudentAssignmentStatus({ done: 8, total: 8, dueAt: yesterday, completedAt: '2026-12-16T10:00:00Z', now }), 'DONE_LATE');
  assert.equal(deriveStudentAssignmentStatus({ done: 0, total: 0, dueAt: yesterday, now }), 'DONE');
  assert.equal(computeCompletionPercent(3, 8), 37);
  assert.equal(computeCompletionPercent(0, 0), 100);
});

test('teacher progress row decoder strictly whitelists allowed keys and strips private fields', () => {
  const raw = {
    memberId,
    displayName: 'Minh A.',
    done: 8,
    total: 8,
    percent: 100,
    signsMemorised: 8,
    status: 'DONE',
    cameraNotApplicable: false,
    startedAt: '2026-12-16T08:00:00Z',
    completedAt: '2026-12-16T08:10:00Z',
    activeSeconds: 420,
    accuracy: 92.4,
    late: false,
    // Private fields that MUST NEVER leak into the decoded DTO:
    email: 'private@example.test',
    userId: 'f'.repeat(24),
    cameraVideo: 'https://private.invalid/video.mp4',
    lastActivityAt: '2026-12-16T11:00:00Z',
  };
  const decoded = decodeProgressRow(raw);
  assert.ok(decoded);
  assert.deepEqual(Object.keys(decoded).sort(), [...TEACHER_PROGRESS_ROW_KEYS].sort());
  assert.equal(decoded.accuracy, 92);
  assert.equal('email' in decoded, false);
  assert.equal('userId' in decoded, false);
  assert.equal('cameraVideo' in decoded, false);
  assert.equal('lastActivityAt' in decoded, false);
  assert.equal(decodeProgressRow({ ...raw, memberId: 'bad-id' }), undefined);
  assert.equal(decodeProgressRow({ ...raw, percent: 105 }), undefined);
  assert.equal(decodeProgressRow({ ...raw, accuracy: 101 }), undefined);
});

test('homework decoders parse A1-A6, P1 and P5 payloads cleanly', () => {
  const baseAssignment = {
    id: assignmentId,
    kind: 'TOPIC',
    title: 'Gia đình 1',
    instructions: 'Học đủ 8 từ',
    openAt: '2026-12-16T00:00:00Z',
    dueAt: '2026-12-17T23:59:00Z',
    status: 'ACTIVE',
    itemCount: 8,
    requirements: { cameraRequired: false },
    counts: { notStarted: 1, inProgress: 1, done: 1, late: 0 },
    source: { topicId, offset: 0, limit: 8 },
  };
  assert.equal(decodeTeacherAssignmentList({ items: [baseAssignment], nextCursor: null })?.items.length, 1);
  assert.equal(decodeCreatedAssignment({ assignment: baseAssignment, skipped: [] })?.assignment.id, assignmentId);

  const board = decodeAssignmentProgressBoard({
    assignmentId,
    total: 8,
    summary: { notStarted: 1, inProgress: 1, done: 1, late: 0, cameraNotApplicable: 0, avgActiveSeconds: 315, pendingConsent: 1 },
    students: [
      {
        memberId,
        displayName: 'Minh A.',
        done: 8,
        total: 8,
        percent: 100,
        signsMemorised: 8,
        status: 'DONE',
        cameraNotApplicable: false,
        startedAt: '2026-12-16T08:00:00Z',
        completedAt: '2026-12-16T08:15:00Z',
        activeSeconds: 420,
        accuracy: 92,
        late: false,
      },
    ],
    hardWords: { visible: true, items: [{ refId: wordId, title: 'mẹ', kind: 'WORD' }] },
    nextCursor: null,
  });
  assert.ok(board);
  assert.equal(board.summary.pendingConsent, 1);
  assert.equal(board.hardWords.items[0].title, 'mẹ');

  const p5 = decodeMemberAssignments({
    items: [
      {
        assignmentId,
        title: 'Gia đình 1',
        dueAt: '2026-12-17T23:59:00Z',
        status: 'DONE_LATE',
        done: 8,
        total: 8,
        percent: 100,
        startedAt: '2026-12-17T23:00:00Z',
        completedAt: '2026-12-18T01:00:00Z',
        activeSeconds: 300,
        accuracy: 88,
      },
    ],
  });
  assert.equal(p5?.items[0].status, 'DONE_LATE');
  assert.equal(p5?.items[0].late, true);

  const mySummary = {
    id: assignmentId,
    classId,
    className: 'Test',
    kind: 'TOPIC',
    title: 'Gia đình 1',
    instructions: 'Học 8 từ',
    openAt: '2026-12-16T00:00:00Z',
    dueAt: '2026-12-17T23:59:00Z',
    status: 'ACTIVE',
    itemCount: 8,
    requirements: { cameraRequired: false },
    source: { topicId },
    my: {
      done: 3,
      total: 8,
      percent: 37,
      status: 'IN_PROGRESS',
      needsReview: 1,
      startedAt: '2026-12-16T09:00:00Z',
      completedAt: null,
      activeSeconds: 210,
    },
  };
  assert.equal(decodeMyAssignments({ items: [mySummary], nextCursor: null })?.items[0].my.percent, 37);
  const detail = decodeStudentAssignmentDetail({
    ...mySummary,
    items: [
      { kind: 'WORD', refId: wordId, title: 'mẹ', state: 'DONE' },
      { kind: 'WORD', refId: '4'.repeat(24), title: 'ba', state: 'NEEDS_REVIEW' },
    ],
  });
  assert.equal(detail?.items.length, 2);
});

test('sorting, filtering, formatting, re-consent check, and practice route builder work deterministically', () => {
  const store = createHomeworkFixtureStore();
  const list = store.listClassAssignments(classId).items;
  assert.equal(filterTeacherAssignments(list, 'ACTIVE').length, 1);
  assert.equal(filterTeacherAssignments(list, 'OVERDUE').length, 1);
  assert.equal(countDueSoonAssignments(list), 1);

  const board = store.getAssignmentProgress(classId, list[0].id);
  const byPercentDesc = sortProgressRows(board.students, 'percent', 'desc');
  assert.equal(byPercentDesc[0].percent, 100);
  assert.equal(byPercentDesc[2].percent, 0);
  const byAccuracyAsc = sortProgressRows(board.students, 'accuracy', 'asc');
  assert.equal(byAccuracyAsc[0].accuracy, null);

  const studentItems = store.listMyAssignments(classId).items;
  assert.equal(filterStudentAssignments(studentItems, 'TODO').length, 1);
  assert.equal(filterStudentAssignments(studentItems, 'DONE').length, 1);

  assert.equal(formatAccuracy(null), '—');
  assert.equal(formatAccuracy(87.6), '88%');
  assert.equal(formatActiveDuration(0, { minutes: 'p', seconds: 's' }), '—');
  assert.equal(formatActiveDuration(45, { minutes: 'p', seconds: 's' }), '45s');
  assert.equal(formatActiveDuration(125, { minutes: 'p', seconds: 's' }), '2p 5s');

  assert.equal(needsConsent20261216({ consentCurrent: true, consentVersion: CURRENT_CONSENT_VERSION }), false);
  assert.equal(needsConsent20261216({ consentCurrent: true, consentVersion: '2026-12-11' }), true);
  assert.equal(needsConsent20261216({ consentCurrent: false, consentVersion: CURRENT_CONSENT_VERSION }), true);

  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'TOPIC', source: { topicId } }),
    `/app/tu-dien/chu-de/${topicId}?assignmentId=${assignmentId}&study=1`,
  );
  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'TOPIC', source: { topicId } }, { kind: 'WORD', refId: wordId, state: 'TODO' }),
    `/app/tu-dien/chu-de/${topicId}?assignmentId=${assignmentId}&study=1&entryId=${wordId}`,
  );
  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'COLLECTION', source: { collectionId } }),
    `/app/tu-dien/bo-suu-tap/${collectionId}?assignmentId=${assignmentId}`,
  );
});

test('fixture store supports full create, edit, cancel, and P5 lifecycle', () => {
  const store = createHomeworkFixtureStore();
  const created = store.createClassAssignment(classId, {
    kind: 'TOPIC',
    source: { topicId, offset: 0, limit: 8 },
    title: 'Family signs',
    instructions: 'Practice 8 signs',
    dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    requirements: { cameraRequired: false },
    notifyStudents: true,
  });
  assert.equal(created.assignment.itemCount, 8);
  const updated = store.updateClassAssignment(classId, created.assignment.id, { title: 'Family signs v2' });
  assert.equal(updated.title, 'Family signs v2');
  const p5 = store.getMemberAssignments(classId, 'b11111111111111111111111');
  assert.ok(p5.items.some(row => row.assignmentId === created.assignment.id));
  store.cancelClassAssignment(classId, created.assignment.id);
  const afterCancel = store.listClassAssignments(classId).items.find(row => row.id === created.assignment.id);
  assert.equal(afterCancel?.status, 'CANCELLED');
});

test('classroom VI and EN message catalogs match keys and placeholders exactly', () => {
  assert.deepEqual(Object.keys(enClassroom).sort(), Object.keys(viClassroom).sort());
  const params = (text: string) => [...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map(m => m[1]).sort();
  for (const key of Object.keys(viClassroom) as Array<keyof typeof viClassroom>) {
    assert.ok(viClassroom[key].trim(), `vi.${key} must not be empty`);
    assert.ok(enClassroom[key].trim(), `en.${key} must not be empty`);
    assert.deepEqual(params(enClassroom[key]), params(viClassroom[key]), `placeholders must match for ${key}`);
  }
});
