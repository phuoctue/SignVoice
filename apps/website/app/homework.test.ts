import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ApiError } from '../lib/app-session.ts';
import { submitCameraAttempt, type CameraAttemptPayload } from '../lib/camera-practice-api.ts';
import { decodeClassSummary, decodeMembers } from '../lib/classroom.ts';
import {
  CURRENT_CONSENT_VERSION,
  TEACHER_PROGRESS_ROW_KEYS,
  assignmentPracticeHref,
  boardSummaryCounts,
  cancelClassAssignment,
  computeCompletionPercent,
  countDueSoonAssignments,
  createClassAssignment,
  createPaginatedGuard,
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
  getAssignmentProgress,
  nudgeClassAssignment,
  exportAssignmentCsv,
  getMemberAssignments,
  getStudentAssignmentDetail,
  isRouteUnimplemented,
  listClassAssignments,
  listMyAssignments,
  needsConsent20261216,
  pickMostRecentActiveAssignment,
  pickNextAssignmentItem,
  saveWordProgress,
  sortProgressRows,
  updateClassAssignment,
} from '../lib/homework.ts';
import {
  completePracticeSession,
  startPracticeSession,
  submitPracticeAnswer,
  submitPracticeCameraResult,
} from '../lib/practice-session-api.ts';
import {
  saveReviewQuizAnswers,
  startTopicReviewQuiz,
  submitReviewQuiz,
} from '../lib/review-quiz-api.ts';
import {
  fetchTopicSentences,
  startSentenceExercise,
  submitSentenceAnswer,
} from '../lib/sentence-api.ts';
import { readStudyCursor, saveStudyCursor } from '../lib/study-cursor.ts';
import { topicPageUrl } from './(app)/app/tu-dien/learn-data.ts';
import { decodeLibraryEntry } from './(app)/app/tu-dien/library.ts';
import { createHomeworkFixtureStore } from '../e2e/homework-fixtures.ts';
import viClassroom from '../messages/vi/classroom.ts';
import enClassroom from '../messages/en/classroom.ts';
import viDictionary from '../messages/vi/dictionary.ts';
import enDictionary from '../messages/en/dictionary.ts';

const classId = 'c'.repeat(24);
const assignmentId = 'a'.repeat(24);
const topicId = '1'.repeat(24);
const collectionId = '2'.repeat(24);
const memberId = 'b'.repeat(24);
const wordId = '3'.repeat(24);
const wordId2 = '4'.repeat(24);
const unitId = '5'.repeat(24);
const sessionId = '6'.repeat(24);
const quizId = '7'.repeat(24);
const questionUuid = '11111111-2222-4333-8444-555555555555';
const optionUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

type MockRequestCall = {
  path: string;
  method: string;
  body: unknown;
};

function makeRecordingRequest(responder: (call: MockRequestCall) => unknown) {
  const calls: MockRequestCall[] = [];
  const request = (async (
    path: string,
    decode: (value: unknown) => unknown,
    options?: { method?: string; body?: unknown },
  ) => {
    const call: MockRequestCall = {
      path,
      method: options?.method ?? 'GET',
      body: options?.body,
    };
    calls.push(call);
    const raw = await responder(call);
    const decoded = decode(raw);
    if (decoded === undefined) throw new ApiError(502, 'INVALID_RESPONSE');
    return decoded;
  }) as unknown as Parameters<typeof listClassAssignments>[0];
  return { request, calls };
}

test('lib/homework.ts never imports fixtures and lib/homework-fixtures.ts does not exist', () => {
  const source = fs.readFileSync(new URL('../lib/homework.ts', import.meta.url), 'utf8');
  assert.equal(source.includes('homework-fixtures'), false);
  assert.equal(fs.existsSync(new URL('../lib/homework-fixtures.ts', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../e2e/homework-fixtures.ts', import.meta.url)), true);
});

test('all read and write homework client calls propagate 501 and 404 ROUTE_NOT_FOUND errors', async () => {
  const failureCases = [
    new ApiError(501, 'NOT_IMPLEMENTED'),
    new ApiError(404, 'ROUTE_NOT_FOUND'),
  ];

  for (const expectedError of failureCases) {
    assert.equal(isRouteUnimplemented(expectedError), true);
    const failingRequest = (async () => {
      throw expectedError;
    }) as unknown as Parameters<typeof listClassAssignments>[0];

    await assert.rejects(() => listClassAssignments(failingRequest, classId), err => err === expectedError);
    await assert.rejects(() => getAssignmentProgress(failingRequest, classId, assignmentId), err => err === expectedError);
    await assert.rejects(() => getMemberAssignments(failingRequest, classId, memberId), err => err === expectedError);
    await assert.rejects(() => listMyAssignments(failingRequest, { classId }), err => err === expectedError);
    await assert.rejects(() => getStudentAssignmentDetail(failingRequest, classId, assignmentId), err => err === expectedError);
    await assert.rejects(
      () =>
        createClassAssignment(failingRequest, classId, {
          kind: 'TOPIC',
          source: { topicId, offset: 0, limit: 8 },
          title: 'Cannot succeed without server',
          dueAt: '2026-12-20T12:00:00Z',
          requirements: { cameraRequired: false },
          notifyStudents: true,
        }),
      err => err === expectedError,
    );
    await assert.rejects(
      () => updateClassAssignment(failingRequest, classId, assignmentId, { title: 'Updated' }),
      err => err === expectedError,
    );
    await assert.rejects(() => cancelClassAssignment(failingRequest, classId, assignmentId), err => err === expectedError);
  }

  assert.equal(isRouteUnimplemented(new ApiError(404, 'NOT_FOUND')), false);
  assert.equal(isRouteUnimplemented(new ApiError(500, 'INTERNAL_ERROR')), false);
  assert.equal(isRouteUnimplemented(new Error('network')), false);
});

test('classroom decoders do not rely on undocumented pendingConsent or member progress fields', () => {
  const cls = decodeClassSummary({
    id: classId,
    name: 'Test',
    description: 'Desc',
    joinMode: 'APPROVE',
    status: 'ACTIVE',
    studentCount: 3,
    pendingCount: 1,
    joinCodeActive: true,
    assignmentCount: 2,
    dueSoonCount: 1,
    pendingConsent: 2,
  });
  assert.ok(cls);
  assert.equal('pendingConsent' in cls, false);
  assert.equal(cls.assignmentCount, 2);
  assert.equal(cls.dueSoonCount, 1);

  const members = decodeMembers({
    items: [
      {
        memberId,
        displayName: 'Minh A.',
        note: '',
        state: 'ACTIVE',
        joinedAt: '2026-12-14T00:00:00Z',
        assignmentsDone: 2,
        assignmentsTotal: 3,
      },
    ],
  });
  assert.ok(members);
  assert.equal('assignmentsDone' in members.items[0], false);
  assert.equal('assignmentsTotal' in members.items[0], false);
});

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

test('opaque cursors and two-page pagination work for A2, A6, and P1 with server summaries', async () => {
  const opaqueA2 = 'cursor:a2:page=2;v1==';
  const opaqueA6 = 'opaque_my_assignments_page_2';
  const opaqueP1 = 'alias:Lan+B.|b22222222222222222222222';

  const makeTeacherItem = (id: string, title: string) => ({
    id,
    kind: 'TOPIC',
    title,
    instructions: '',
    openAt: '2026-12-16T00:00:00Z',
    dueAt: '2026-12-17T23:59:00Z',
    status: 'ACTIVE',
    itemCount: 8,
    requirements: { cameraRequired: false },
    counts: { notStarted: 1, inProgress: 1, done: 1, late: 0 },
  });

  const a2 = makeRecordingRequest(call => {
    const url = new URL(call.path, 'https://signvoice.invalid');
    if (!url.searchParams.get('cursor')) {
      return {
        items: [makeTeacherItem('a1'.repeat(12), 'Bài 1')],
        nextCursor: opaqueA2,
        summary: { all: 2, active: 2, overdue: 0, cancelled: 0 },
      };
    }
    assert.equal(url.searchParams.get('cursor'), opaqueA2);
    return {
      items: [makeTeacherItem('a2'.repeat(12), 'Bài 2')],
      nextCursor: null,
      summary: { all: 2, active: 2, overdue: 0, cancelled: 0 },
    };
  });

  const a2Page1 = await listClassAssignments(a2.request, classId, { status: 'ACTIVE', limit: 1 });
  assert.equal(a2Page1.nextCursor, opaqueA2);
  assert.equal(a2Page1.summary?.active, 2);
  assert.equal(a2Page1.items.length, 1);
  const a2Page2 = await listClassAssignments(a2.request, classId, { status: 'ACTIVE', cursor: a2Page1.nextCursor ?? undefined, limit: 1 });
  assert.equal(a2Page2.nextCursor, null);
  assert.equal(a2Page2.items[0].title, 'Bài 2');
  assert.equal(a2.calls.length, 2);
  assert.ok(a2.calls[1].path.includes(`cursor=${encodeURIComponent(opaqueA2)}`));

  const makeStudentRow = (mid: string, name: string, status: 'DONE' | 'IN_PROGRESS' | 'NOT_STARTED') => ({
    memberId: mid,
    displayName: name,
    done: status === 'DONE' ? 8 : status === 'IN_PROGRESS' ? 3 : 0,
    total: 8,
    percent: status === 'DONE' ? 100 : status === 'IN_PROGRESS' ? 37 : 0,
    signsMemorised: status === 'DONE' ? 8 : status === 'IN_PROGRESS' ? 3 : 0,
    status,
    cameraNotApplicable: false,
    startedAt: status === 'NOT_STARTED' ? null : '2026-12-16T08:00:00Z',
    completedAt: status === 'DONE' ? '2026-12-16T08:15:00Z' : null,
    activeSeconds: status === 'NOT_STARTED' ? 0 : 200,
    accuracy: status === 'NOT_STARTED' ? null : 88,
    late: false,
  });

  const p1 = makeRecordingRequest(call => {
    const url = new URL(call.path, 'https://signvoice.invalid');
    const summary = { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0, cameraNotApplicable: 0, avgActiveSeconds: 300, pendingConsent: 1 };
    if (!url.searchParams.get('cursor')) {
      return {
        assignmentId,
        total: 8,
        summary,
        students: [makeStudentRow('b1'.repeat(12), 'Minh A.', 'DONE')],
        hardWords: { visible: true, items: [{ refId: wordId, title: 'mẹ', kind: 'WORD' }] },
        nextCursor: opaqueP1,
      };
    }
    assert.equal(url.searchParams.get('cursor'), opaqueP1);
    return {
      assignmentId,
      total: 8,
      summary,
      students: [
        makeStudentRow('b2'.repeat(12), 'Lan B.', 'IN_PROGRESS'),
        makeStudentRow('b3'.repeat(12), 'Nam C.', 'NOT_STARTED'),
      ],
      hardWords: { visible: true, items: [{ refId: wordId, title: 'mẹ', kind: 'WORD' }] },
      nextCursor: null,
    };
  });

  const p1Page1 = await getAssignmentProgress(p1.request, classId, assignmentId, { status: 'DONE', limit: 1 });
  assert.ok(p1.calls[0].path.includes('status=DONE'));
  assert.equal(p1Page1.students.length, 1);
  assert.equal(p1Page1.nextCursor, opaqueP1);
  // Server summary reports all 3 eligible students even when only page 1 (1 student) is loaded.
  const countsFromSummary = boardSummaryCounts(p1Page1.summary);
  assert.equal(countsFromSummary.ALL, 3);
  assert.equal(countsFromSummary.DONE, 1);
  assert.equal(countsFromSummary.IN_PROGRESS, 1);
  assert.equal(countsFromSummary.NOT_STARTED, 1);
  // HWBE1 summary omits doneLate and counts DONE_LATE in both done & late; avoid double-counting ALL when both > 0.
  const overlapping = boardSummaryCounts({
    notStarted: 0,
    inProgress: 0,
    done: 2,
    late: 2,
    cameraNotApplicable: 0,
    avgActiveSeconds: 180,
    pendingConsent: 0,
  });
  assert.equal(overlapping.ALL, undefined);
  assert.equal(overlapping.DONE, 2);
  assert.equal(overlapping.LATE, 2);
  const p1Page2 = await getAssignmentProgress(p1.request, classId, assignmentId, { cursor: p1Page1.nextCursor ?? undefined });
  assert.equal(p1Page2.nextCursor, null);
  assert.equal(p1Page2.students.length, 2);

  const makeMyItem = (id: string, title: string, status: 'IN_PROGRESS' | 'DONE') => ({
    id,
    classId,
    className: 'Test',
    kind: 'TOPIC',
    title,
    instructions: '',
    openAt: '2026-12-16T00:00:00Z',
    dueAt: '2026-12-17T23:59:00Z',
    status: 'ACTIVE',
    itemCount: 8,
    requirements: { cameraRequired: false },
    my: {
      done: status === 'DONE' ? 8 : 3,
      total: 8,
      percent: status === 'DONE' ? 100 : 37,
      status,
      needsReview: 0,
      startedAt: '2026-12-16T08:00:00Z',
      completedAt: status === 'DONE' ? '2026-12-16T09:00:00Z' : null,
      activeSeconds: 200,
    },
  });

  const a6 = makeRecordingRequest(call => {
    const url = new URL(call.path, 'https://signvoice.invalid');
    if (!url.searchParams.get('cursor')) {
      return {
        items: [makeMyItem('a1'.repeat(12), 'Trang 1', 'IN_PROGRESS')],
        nextCursor: opaqueA6,
        summary: { all: 2, todo: 1, overdue: 0, done: 1 },
      };
    }
    assert.equal(url.searchParams.get('cursor'), opaqueA6);
    return {
      items: [makeMyItem('a2'.repeat(12), 'Trang 2', 'DONE')],
      nextCursor: null,
      summary: { all: 2, todo: 1, overdue: 0, done: 1 },
    };
  });

  const a6Page1 = await listMyAssignments(a6.request, { classId });
  assert.equal(a6Page1.nextCursor, opaqueA6);
  assert.equal(a6Page1.summary?.all, 2);
  assert.equal(a6Page1.summary?.done, 1);
  const a6Page2 = await listMyAssignments(a6.request, { classId, cursor: a6Page1.nextCursor ?? undefined });
  assert.equal(a6Page2.nextCursor, null);
  assert.equal(a6Page2.items[0].title, 'Trang 2');
});

test('pickMostRecentActiveAssignment selects the latest ACTIVE assignment and returns undefined when none exist', () => {
  const base = {
    kind: 'TOPIC' as const,
    instructions: '',
    itemCount: 8,
    requirements: { cameraRequired: false },
    counts: { notStarted: 1, inProgress: 0, done: 0, late: 0, doneLate: 0 },
  };
  assert.equal(pickMostRecentActiveAssignment(undefined), undefined);
  assert.equal(pickMostRecentActiveAssignment([]), undefined);
  assert.equal(
    pickMostRecentActiveAssignment([
      { ...base, id: 'a1'.repeat(12), title: 'Cancelled', status: 'CANCELLED', openAt: '2026-12-16T08:00:00Z', dueAt: '2026-12-20T00:00:00Z' },
    ]),
    undefined,
  );
  const picked = pickMostRecentActiveAssignment([
    { ...base, id: 'a1'.repeat(12), title: 'Older', status: 'ACTIVE', openAt: '2026-12-14T00:00:00Z', dueAt: '2026-12-15T00:00:00Z' },
    { ...base, id: 'a2'.repeat(12), title: 'Cancelled newest', status: 'CANCELLED', openAt: '2026-12-17T00:00:00Z', dueAt: '2026-12-21T00:00:00Z' },
    { ...base, id: 'a3'.repeat(12), title: 'Newest active', status: 'ACTIVE', openAt: '2026-12-16T00:00:00Z', dueAt: '2026-12-18T00:00:00Z' },
    { ...base, id: 'a4'.repeat(12), title: 'Same open earlier due', status: 'ACTIVE', openAt: '2026-12-16T00:00:00Z', dueAt: '2026-12-17T00:00:00Z' },
  ]);
  assert.equal(picked?.id, 'a3'.repeat(12));
});

test('paginated query guard ignores out-of-order page-2 resolutions across A2, P1, and A6', async () => {
  type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
  const defer = <T,>(): Deferred<T> => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(r => {
      resolve = r;
    });
    return { promise, resolve };
  };

  // Start page 2, reset (filter change / refresh), resolve new page 1 with a cursor,
  // then resolve the old page 2 LAST (ignoring AbortSignal on purpose to verify generation fencing too).
  for (const label of ['A2', 'P1', 'A6'] as const) {
    const guard = createPaginatedGuard();
    let rows = [`${label}-old-1`];
    let nextCursor: string | null = `cursor-${label}-old-2`;

    const first = guard.reset();
    assert.equal(guard.isCurrent(first.gen, first.signal), true);

    const oldPage2Deferred = defer<{ items: string[]; nextCursor: string | null }>();
    const loadMore = guard.beginLoadMore();
    const oldLoadMoreTask = oldPage2Deferred.promise.then(res => {
      if (!guard.isCurrent(loadMore.gen, loadMore.signal)) return;
      rows = [...rows, ...res.items];
      nextCursor = res.nextCursor;
    });

    // Filter change / realtime refresh resets the list before old page 2 finishes.
    const refreshed = guard.reset();
    assert.equal(loadMore.signal.aborted, true, `${label} old load-more must be aborted on reset`);
    assert.equal(guard.isCurrent(loadMore.gen, loadMore.signal), false);

    // New page 1 resolves with fresh rows and a new cursor.
    if (guard.isCurrent(refreshed.gen, refreshed.signal)) {
      rows = [`${label}-new-1`];
      nextCursor = `cursor-${label}-new-2`;
    }

    // Old page 2 resolves LAST with stale rows and a null cursor.
    oldPage2Deferred.resolve({ items: [`${label}-stale-2`], nextCursor: null });
    await oldLoadMoreTask;

    assert.deepEqual(rows, [`${label}-new-1`], `${label} stale page-2 rows must be ignored`);
    assert.equal(nextCursor, `cursor-${label}-new-2`, `${label} stale null cursor must not overwrite new cursor`);
  }
});

test('source-less A3 DTO routes Làm tiếp and items to entry practice screen and never ReviewHub', () => {
  const sourcelessA3 = decodeStudentAssignmentDetail({
    id: assignmentId,
    classId,
    className: 'Test',
    kind: 'TOPIC',
    title: 'Gia đình 1',
    instructions: 'Học 3 từ',
    openAt: '2026-12-16T00:00:00Z',
    dueAt: '2026-12-17T23:59:00Z',
    status: 'ACTIVE',
    itemCount: 3,
    requirements: { cameraRequired: false },
    my: {
      done: 1,
      total: 3,
      percent: 33,
      status: 'IN_PROGRESS',
      needsReview: 1,
      startedAt: '2026-12-16T09:00:00Z',
      completedAt: null,
      activeSeconds: 120,
    },
    items: [
      { kind: 'WORD', refId: wordId, title: 'bố', state: 'DONE' },
      { kind: 'WORD', refId: wordId2, title: 'mẹ', state: 'NEEDS_REVIEW' },
      { kind: 'WORD', refId: '5'.repeat(24), title: 'anh', state: 'UNAVAILABLE' },
    ],
  });
  assert.ok(sourcelessA3);
  assert.equal(sourcelessA3.source, undefined);

  const next = pickNextAssignmentItem(sourcelessA3.items);
  assert.equal(next?.refId, wordId2);
  const continueHref = assignmentPracticeHref(sourcelessA3, next);
  assert.equal(continueHref, `/app/tu-dien/${wordId2}?assignmentId=${assignmentId}`);
  assert.equal(continueHref?.includes('/on-tap'), false);

  // Without an item or with an UNAVAILABLE item, never fall back to general ReviewHub.
  assert.equal(assignmentPracticeHref(sourcelessA3), null);
  assert.equal(assignmentPracticeHref(sourcelessA3, sourcelessA3.items[2]), null);

  // When topic source is present, word item goes directly to topic study with entryId and assignmentId.
  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'TOPIC', source: { topicId } }, { kind: 'WORD', refId: wordId2, state: 'TODO' }),
    `/app/tu-dien/chu-de/${topicId}?assignmentId=${assignmentId}&study=1&entryId=${wordId2}`,
  );
  // Collection items go directly to the entry practice route with assignmentId.
  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'COLLECTION', source: { collectionId } }, { kind: 'WORD', refId: wordId2, state: 'TODO' }),
    `/app/tu-dien/${wordId2}?assignmentId=${assignmentId}`,
  );
  // Sentence item routes to sentence screen with assignmentId and unit (never word ReviewHub).
  assert.equal(
    assignmentPracticeHref({ id: assignmentId, kind: 'SENTENCES' }, { kind: 'SENTENCE', refId: unitId, contentVersion: 2, state: 'TODO' }),
    `/app/tu-dien/on-tap/cau?assignmentId=${assignmentId}&unit=${unitId}&version=2`,
  );
});

test('learning API helpers and dictionary entry decoder forward optional assignmentId cleanly', async () => {
  assert.equal(
    topicPageUrl(topicId, 2, 'ALL', assignmentId),
    `/api/v1/learning/topics/${topicId}?page=2&stage=ALL&inlineThumbs=0&assignmentId=${assignmentId}`,
  );
  assert.equal(
    topicPageUrl(topicId, 2, 'ALL'),
    `/api/v1/learning/topics/${topicId}?page=2&stage=ALL&inlineThumbs=0`,
  );

  const entry = decodeLibraryEntry({
    _id: wordId,
    word: 'mẹ',
    categoryId: { _id: topicId, name: 'Gia đình 1' },
    definition: 'Người sinh ra mình',
  });
  assert.equal(entry?.categoryId, topicId);

  const recorded = makeRecordingRequest(call => {
    if (call.path.includes('/practice-sessions') && call.path.endsWith('/practice-sessions')) {
      return {
        sessionId,
        status: 'OPEN',
        page: 1,
        expiresAt: '2026-12-17T00:00:00Z',
        remaining: 1,
        questions: [
          {
            questionId: questionUuid,
            direction: 'WORD_TO_VIDEO',
            prompt: { label: 'mẹ' },
            attempts: 0,
            lastCorrect: null,
            solved: false,
            exhausted: false,
            options: [
              { optionId: optionUuid, videoUrl: `/sign-media/${'a'.repeat(64)}.mp4`, posterUrl: '', answerMaskKind: null, answerMasked: false },
              { optionId: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee', videoUrl: `/sign-media/${'b'.repeat(64)}.mp4`, posterUrl: '', answerMaskKind: null, answerMasked: false },
              { optionId: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee', videoUrl: `/sign-media/${'c'.repeat(64)}.mp4`, posterUrl: '', answerMaskKind: null, answerMasked: false },
              { optionId: 'dddddddd-bbbb-4ccc-8ddd-eeeeeeeeeeee', videoUrl: `/sign-media/${'d'.repeat(64)}.mp4`, posterUrl: '', answerMaskKind: null, answerMasked: false },
            ],
          },
        ],
      };
    }
    if (call.path.includes('/quizzes') || call.path.endsWith('/quiz')) {
      return {
        _id: quizId,
        topicId,
        kind: 'VIDEO_CHOICE',
        status: 'DRAFT',
        questions: [],
        answers: [],
      };
    }
    if (call.path.endsWith('/answers') || call.path.endsWith('/camera-results')) {
      return { correct: true, attempts: 1, requeue: false, remaining: 0 };
    }
    if (call.path.endsWith('/complete')) {
      return { summary: { score: 1, total: 1 }, updated: [{ entryId: wordId, stage: 'REMEMBERED', nextReviewAt: null, promoted: true }] };
    }
    if (call.path.endsWith('/camera-attempts')) {
      return { passed: true, bypass: false, bestScore: 0.9, unlocked: true };
    }
    if (call.path.endsWith('/sentences') || call.path.includes('/sentences?')) {
      return { units: [], summary: { total: 0, unlocked: 0, seen: 0, meaningCorrect: 0 } };
    }
    if (call.path.endsWith('/exercises')) {
      return {
        exerciseId: sessionId,
        unitId,
        contentVersion: 1,
        type: 'WATCH_AND_PICK_MEANING',
        videoUrl: `/sign-media/${'a'.repeat(64)}.mp4`,
        options: [
          { id: optionUuid, text: 'Xin chào' },
          { id: questionUuid, text: 'Tạm biệt' },
          { id: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee', text: 'Cảm ơn' },
          { id: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee', text: 'Xin lỗi' },
        ],
        expiresAt: '2026-12-17T00:00:00Z',
      };
    }
    if (call.path.includes('/cursor')) {
      return {
        entryId: wordId,
        version: 1,
        page: 1,
        ordinal: 1,
        pageSize: 20,
        word: 'mẹ',
        updatedAt: '2026-12-16T00:00:00Z',
        contentVersion: null,
      };
    }
    if (call.path.endsWith('/answer')) {
      return { correct: true, firstTry: true, replayed: false };
    }
    return { stage: 'REMEMBERED' };
  });

  await startPracticeSession(recorded.request, topicId, { page: 1, assignmentId });
  await submitPracticeAnswer(recorded.request, sessionId, { questionId: questionUuid, optionId: optionUuid, attempt: 1, assignmentId });
  await submitPracticeCameraResult(recorded.request, sessionId, { questionId: questionUuid, attemptId: 'cam_attempt_1234', assignmentId });
  await completePracticeSession(recorded.request, sessionId, { assignmentId });
  await saveWordProgress(recorded.request, wordId, 'REMEMBERED', { assignmentId });
  await readStudyCursor(recorded.request, topicId, undefined, wordId, assignmentId);
  await saveStudyCursor(recorded.request, topicId, wordId, 1, undefined, assignmentId);
  const camPayload: CameraAttemptPayload = {
    attemptId: 'cam_attempt_5678',
    entryId: wordId,
    score: 0.9,
    quality: 0.9,
    reasons: [],
    templateVersion: '1',
    scorerVersion: 'landmark-dtw-v2',
    durationMs: 1200,
    outcome: 'PASS',
    assignmentId,
  };
  await submitCameraAttempt(recorded.request, topicId, camPayload);
  await startTopicReviewQuiz(recorded.request, topicId, 'VIDEO_CHOICE', undefined, assignmentId);
  await saveReviewQuizAnswers(recorded.request, quizId, ['mẹ'], undefined, assignmentId);
  await submitReviewQuiz(recorded.request, quizId, undefined, assignmentId);
  await fetchTopicSentences(recorded.request, topicId, undefined, assignmentId);
  await startSentenceExercise(recorded.request, unitId, 'WATCH_AND_PICK_MEANING', undefined, false, assignmentId);
  await submitSentenceAnswer(recorded.request, unitId, { exerciseId: sessionId, choiceId: optionUuid }, undefined, assignmentId);

  for (const call of recorded.calls) {
    if (call.method === 'GET') {
      assert.ok(call.path.includes(`assignmentId=${assignmentId}`), `GET ${call.path} should include assignmentId`);
    } else {
      assert.equal((call.body as Record<string, unknown>)?.assignmentId, assignmentId, `${call.method} ${call.path} should include assignmentId in body`);
    }
  }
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
  assert.equal(board.summary.doneLate, undefined);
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
    my: {
      done: 3,
      total: 8,
      percent: 37,
      status: 'IN_PROGRESS',
      needsReview: 1,
      startedAt: '2026-12-16T09:00:00Z',
      completedAt: null,
      activeSeconds: 210,
      accuracy: 80,
      late: false,
    },
  };
  const decodedMy = decodeMyAssignments({ items: [mySummary], nextCursor: null });
  assert.equal(decodedMy?.items[0].my.percent, 37);
  assert.equal(decodedMy?.items[0].my.accuracy, 80);
  assert.equal(decodedMy?.items[0].my.late, false);
});

test('sorting, filtering, formatting, re-consent check, and test fixture store lifecycle work', () => {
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

test('classroom and dictionary VI/EN message catalogs match keys and placeholders exactly', () => {
  const assertParity = (vi: Record<string, string>, en: Record<string, string>, name: string) => {
    assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort(), `${name} keys must match`);
    const params = (text: string) => [...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map(m => m[1]).sort();
    for (const key of Object.keys(vi)) {
      assert.ok(vi[key].trim(), `${name}.vi.${key} must not be empty`);
      assert.ok(en[key].trim(), `${name}.en.${key} must not be empty`);
      assert.deepEqual(params(en[key]), params(vi[key]), `placeholders must match for ${name}.${key}`);
    }
  };
  assertParity(viClassroom, enClassroom, 'classroom');
  assertParity(viDictionary, enDictionary, 'dictionary');
});

test('nudge sends only assignmentId and accepts only the fixed receipt', async () => {
  const api = makeRecordingRequest(() => ({accepted: true}));
  assert.deepEqual(await nudgeClassAssignment(api.request, classId, assignmentId), {accepted: true});
  assert.deepEqual(api.calls[0], {path: `/api/v1/classes/${classId}/nudge`, method: 'POST', body: {assignmentId}});
  const leaking = makeRecordingRequest(() => ({accepted: true, sent: 1}));
  await assert.rejects(() => nudgeClassAssignment(leaking.request, classId, assignmentId));
});

test('CSV uses the authenticated text transport, preserves BOM and rejects HTML', async () => {
  const paths: string[] = [];
  const raw: Parameters<typeof exportAssignmentCsv>[0] = async path => {
    paths.push(path); return {text: '"# SignVoice export 2026-12-16"\r\n', contentType: 'text/csv; charset=utf-8', contentDisposition: null};
  };
  const result = await exportAssignmentCsv(raw, classId, assignmentId);
  assert.equal(paths[0], `/api/v1/classes/${classId}/assignments/${assignmentId}/export.csv`);
  assert.ok(result.text.startsWith('\uFEFF"# SignVoice export'));
  assert.equal(result.filename, `class-${classId}-${assignmentId}.csv`);
  await assert.rejects(() => exportAssignmentCsv(async () => ({text: '<html>login</html>', contentType: 'text/html', contentDisposition: null}), classId, assignmentId));
});
