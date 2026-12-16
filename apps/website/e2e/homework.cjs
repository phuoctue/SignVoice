// Homework UI e2e with isolated Playwright route fixtures (never bundled in production).
// Covers:
// 1. 501 and 404 ROUTE_NOT_FOUND error states ("Tính năng bài tập chưa sẵn sàng", no fabricated rows).
// 2. Direct entry to Học sinh tab fetches P1 (limit=1) for pendingConsent (hidden when no assignments, invalidated on refresh),
//    lazy P5 member summary ("—" until loaded), and unnamed pendingConsent notice.
// 3. Opaque cursor two-page pagination, out-of-order load-more guard, and server summaries for A2, P1, and A6.
// 4. Teacher create wizard, edit/cancel confirm dialogs, nudge receipt, CSV download, hard words.
// 5. Student 2026-12-16 re-consent, source-less A3 detail via Làm bài -> Làm tiếp -> entry learning/practice screen
//    forwarding assignmentId on topic word-list, practice create, answer, and complete requests.
// 6. WCAG 2.2 AA axe-core audit and 1440px / 360px layout checks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { fixtures } = require('./web-performance.cjs');

function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

const { chromium } = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.HWWEB_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';

const classId = 'c'.repeat(24);
const parentCatId = '100000000000000000000001';
const topicFamily1 = '100000000000000000000011';
const topicFamily2 = '100000000000000000000012';
const collectionId = '200000000000000000000001';
const assignmentExistingId = 'a10000000000000000000001';
const assignmentLateId = 'a20000000000000000000002';
const assignmentCreatedId = 'a30000000000000000000003';
const memberA = 'b10000000000000000000001';
const memberB = 'b20000000000000000000002';
const memberC = 'b30000000000000000000003';
const wordBo = '300000000000000000000011';
const wordMe = '300000000000000000000012';
const wordAnh = '300000000000000000000013';
const wordChi = '300000000000000000000014';
const practiceSessionId = '600000000000000000000001';
const q1Id = '11111111-2222-4333-8444-555555555551';
const opt1Id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1';
const opt2Id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2';
const opt3Id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee3';
const opt4Id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee4';
const videoPath = `/sign-media/${'a'.repeat(64)}.mp4`;

const OPAQUE_A2_CURSOR = 'opaque:a2:page=2;v1==';
const OPAQUE_P1_CURSOR = 'opaque:p1:alias=Nam+C.|b30000000000000000000003';
const OPAQUE_A6_CURSOR = 'opaque:a6:page=2;v1==';

const tomorrowIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
const yesterdayIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const openIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();

async function audit(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.evaluate(axe);
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(
      row => ({ id: row.id, targets: row.nodes.map(node => ({ target: node.target, reason: node.failureSummary })) }),
    ),
  );
  assert.deepEqual(violations, [], `Axe violations: ${JSON.stringify(violations)}`);
  const overflow = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    nodes: [...document.querySelectorAll('main *, [role="dialog"] *')]
      .filter(el => el.getBoundingClientRect().right > innerWidth + 1)
      .slice(0, 10)
      .map(el => ({ tag: el.tagName, class: String(el.className), right: Math.round(el.getBoundingClientRect().right) })),
  }));
  assert.ok(overflow.scroll <= overflow.width + 1, `Horizontal overflow: ${JSON.stringify(overflow)}`);
}

async function shot(page, name, fullPage = true) {
  const file = path.join(images, `HWWEB-${name}.png`);
  await page.screenshot({ path: file, fullPage });
  return file;
}

function createState() {
  const assignments = [
    {
      id: assignmentExistingId,
      kind: 'TOPIC',
      title: 'Chào hỏi cơ bản',
      instructions: 'Xem video mẫu và ôn đủ 6 ký hiệu chào hỏi.',
      openAt: openIso,
      dueAt: tomorrowIso,
      status: 'ACTIVE',
      itemCount: 6,
      requirements: { cameraRequired: false },
      counts: { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0 },
      source: { topicId: topicFamily2, offset: 0, limit: 6 },
    },
    {
      id: assignmentLateId,
      kind: 'COLLECTION',
      title: 'Bộ ký hiệu lớp sáng',
      instructions: 'Hoàn thành trước buổi học tuần trước.',
      openAt: openIso,
      dueAt: yesterdayIso,
      status: 'ACTIVE',
      itemCount: 5,
      requirements: { cameraRequired: false },
      counts: { notStarted: 0, inProgress: 0, done: 1, late: 1, doneLate: 1 },
      source: { collectionId },
    },
  ];

  const boards = new Map([
    [
      assignmentExistingId,
      {
        assignmentId: assignmentExistingId,
        total: 6,
        summary: { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0, cameraNotApplicable: 0, avgActiveSeconds: 300, pendingConsent: 1 },
        students: [
          {
            memberId: memberA,
            displayName: 'Minh A.',
            done: 6,
            total: 6,
            percent: 100,
            signsMemorised: 6,
            status: 'DONE',
            cameraNotApplicable: false,
            startedAt: '2026-12-16T02:00:00Z',
            completedAt: '2026-12-16T02:15:00Z',
            activeSeconds: 360,
            accuracy: 94,
            late: false,
          },
          {
            memberId: memberB,
            displayName: 'Lan B.',
            done: 3,
            total: 6,
            percent: 50,
            signsMemorised: 3,
            status: 'IN_PROGRESS',
            cameraNotApplicable: false,
            startedAt: '2026-12-16T04:00:00Z',
            completedAt: null,
            activeSeconds: 240,
            accuracy: 80,
            late: false,
          },
          {
            memberId: memberC,
            displayName: 'Nam C.',
            done: 0,
            total: 6,
            percent: 0,
            signsMemorised: 0,
            status: 'NOT_STARTED',
            cameraNotApplicable: false,
            startedAt: null,
            completedAt: null,
            activeSeconds: 0,
            accuracy: null,
            late: false,
          },
        ],
        hardWords: {
          visible: true,
          items: [
            { refId: '300000000000000000000001', title: 'xin chào', kind: 'WORD' },
            { refId: '300000000000000000000002', title: 'cảm ơn', kind: 'WORD' },
          ],
        },
      },
    ],
    [
      assignmentLateId,
      {
        assignmentId: assignmentLateId,
        total: 5,
        summary: { notStarted: 0, inProgress: 0, done: 1, late: 1, doneLate: 1, cameraNotApplicable: 0, avgActiveSeconds: 210, pendingConsent: 0 },
        students: [
          {
            memberId: memberA,
            displayName: 'Minh A.',
            done: 5,
            total: 5,
            percent: 100,
            signsMemorised: 5,
            status: 'DONE',
            cameraNotApplicable: false,
            startedAt: '2026-12-14T08:00:00Z',
            completedAt: '2026-12-14T08:12:00Z',
            activeSeconds: 250,
            accuracy: 96,
            late: false,
          },
          {
            memberId: memberB,
            displayName: 'Lan B.',
            done: 5,
            total: 5,
            percent: 100,
            signsMemorised: 5,
            status: 'DONE_LATE',
            cameraNotApplicable: false,
            startedAt: '2026-12-16T01:00:00Z',
            completedAt: '2026-12-16T01:15:00Z',
            activeSeconds: 170,
            accuracy: 84,
            late: true,
          },
          {
            memberId: memberC,
            displayName: 'Nam C.',
            done: 1,
            total: 5,
            percent: 20,
            signsMemorised: 1,
            status: 'LATE',
            cameraNotApplicable: false,
            startedAt: '2026-12-14T09:00:00Z',
            completedAt: null,
            activeSeconds: 95,
            accuracy: 50,
            late: true,
          },
        ],
        hardWords: { visible: false, items: [] },
      },
    ],
  ]);

  // Strict contract M1 member DTO (no undocumented assignmentsDone/assignmentsTotal fields).
  const members = [
    { memberId: memberA, displayName: 'Minh A.', note: 'Học đều đặn', state: 'ACTIVE', joinedAt: '2026-12-14T00:00:00Z' },
    { memberId: memberB, displayName: 'Lan B.', note: '', state: 'ACTIVE', joinedAt: '2026-12-14T02:00:00Z' },
    { memberId: memberC, displayName: 'Nam C.', note: '', state: 'ACTIVE', joinedAt: '2026-12-15T00:00:00Z' },
  ];

  return {
    assignments,
    boards,
    members,
    studentConsentVersion: '2026-12-11',
    studentConsentCurrent: false,
    writes: [],
    paginationCursors: [],
    progressRequests: [],
    learningAssignmentCalls: [],
    practiceAnswered: false,
    delayedA2Page2: null,
  };
}

async function setupContext(browser, state, role, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  await fixtures(context);
  await context.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    const ok = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    const fail = (status, code, message) => route.fulfill({ status, json: { success: false, error: { code, message } } });

    if (p.endsWith('/auth/me')) {
      return ok({
        id: (role === 'teacher' ? '9' : '8').repeat(24),
        displayName: role === 'teacher' ? 'Cô Mai' : 'Lan B.',
        isGuest: false,
        role: 'USER',
        permissions: role === 'teacher' ? ['teacher:use'] : [],
      });
    }
    if (p === '/api/v1/teachers/me') {
      return ok(role === 'teacher' ? { id: 'a'.repeat(24), displayName: 'Cô Mai', organisation: 'Trung tâm', role: 'TEACHER', status: 'APPROVED', version: 1 } : null);
    }
    if (p === '/api/v1/teachers/onboarding') return ok({ understood: true });
    if (p === '/api/v1/categories') {
      return ok({
        items: [
          { _id: parentCatId, name: 'Gia đình', slug: 'gia-dinh', parentId: null, sortOrder: 1, wordCount: 0 },
          { _id: topicFamily1, name: 'Gia đình 1', slug: 'gia-dinh-1', parentId: parentCatId, sortOrder: 1, wordCount: 8 },
          { _id: topicFamily2, name: 'Gia đình 2', slug: 'gia-dinh-2', parentId: parentCatId, sortOrder: 2, wordCount: 6 },
        ],
      });
    }
    if (p === '/api/v1/learning/topics') {
      return ok({
        items: [
          { _id: topicFamily1, name: 'Gia đình 1', wordCount: 8, learnerCount: 15, enrolled: true },
          { _id: topicFamily2, name: 'Gia đình 2', wordCount: 6, learnerCount: 12, enrolled: false },
        ],
        pagination: { page: 1, pages: 1, total: 2 },
      });
    }
    if (p === '/api/v1/collection-teaching/owned') {
      return ok({
        items: [{ _id: collectionId, name: 'Bộ ký hiệu lớp sáng', wordCount: 5, reviewCount: 0, personalWordCount: 0, shared: false, discoverable: false }],
        pagination: { page: 1, pages: 1, total: 1 },
      });
    }
    if (p === `/api/v1/classes/${classId}`) {
      // Strict contract C3 class DTO (NO undocumented pendingConsent field).
      return ok({
        id: classId,
        name: 'Test',
        description: 'Lớp ký hiệu buổi tối · K2026',
        joinMode: 'APPROVE',
        status: 'ACTIVE',
        studentCount: state.members.length,
        pendingCount: 0,
        joinCodeActive: true,
        assignmentCount: state.assignments.filter(a => a.status === 'ACTIVE').length,
        dueSoonCount: 1,
      });
    }
    if (p === `/api/v1/classes/${classId}/members`) {
      const st = url.searchParams.get('state') || 'ACTIVE';
      return ok({ items: state.members.filter(m => m.state === st), nextCursor: null });
    }
    const memberEditMatch = p.match(new RegExp(`^/api/v1/classes/${classId}/members/([a-f0-9]{24})$`));
    if (memberEditMatch && method === 'PATCH') {
      const mid = memberEditMatch[1];
      const member = state.members.find(m => m.memberId === mid);
      if (member && typeof body?.note === 'string') member.note = body.note;
      state.writes.push({ op: 'edit_member', mid });
      return ok({ updated: true });
    }
    if (p === `/api/v1/classes/${classId}/nudge` && method === 'POST') {
      assert.deepEqual(Object.keys(body), ['assignmentId']);
      state.writes.push({op: 'nudge', body});
      return ok({accepted: true}, 202);
    }
    const csvMatch = p.match(new RegExp(`^/api/v1/classes/${classId}/assignments/([a-f0-9]{24})/export\\.csv$`));
    if (csvMatch && method === 'GET') {
      state.writes.push({op: 'export', aid: csvMatch[1]});
      return route.fulfill({status: 200, contentType: 'text/csv; charset=utf-8',
        headers: {'Content-Disposition': 'attachment; filename="class-fixture.csv"'},
        body: '\uFEFF"# SignVoice export 2026-12-16"\r\n"displayName","done","total","percent","status","startedAt","completedAt","activeMinutes","accuracy","late"\r\n"Minh A.","8","8","100","DONE","","","2","100","false"\r\n'});
    }
    if (p === `/api/v1/classes/${classId}/assignments`) {
      if (options.unimplementedTeacher) {
        return fail(options.unimplementedTeacher.status, options.unimplementedTeacher.code, 'Not implemented');
      }
      if (method === 'POST') {
        state.writes.push({ op: 'create', body });
        const created = {
          id: assignmentCreatedId,
          kind: body.kind,
          title: body.title,
          instructions: body.instructions || '',
          openAt: body.openAt || openIso,
          dueAt: body.dueAt,
          status: 'ACTIVE',
          itemCount: body.source?.limit || 8,
          requirements: { cameraRequired: false },
          counts: { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0 },
          source: body.source,
        };
        state.assignments.unshift(created);
        state.boards.set(assignmentCreatedId, {
          assignmentId: assignmentCreatedId,
          total: 8,
          summary: { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0, cameraNotApplicable: 0, avgActiveSeconds: 315, pendingConsent: 1 },
          students: [
            {
              memberId: memberA,
              displayName: 'Minh A.',
              done: 8,
              total: 8,
              percent: 100,
              signsMemorised: 8,
              status: 'DONE',
              cameraNotApplicable: false,
              startedAt: '2026-12-16T03:00:00Z',
              completedAt: '2026-12-16T03:12:00Z',
              activeSeconds: 420,
              accuracy: 92,
              late: false,
            },
            {
              memberId: memberB,
              displayName: 'Lan B.',
              done: 3,
              total: 8,
              percent: 37,
              signsMemorised: 3,
              status: 'IN_PROGRESS',
              cameraNotApplicable: false,
              startedAt: '2026-12-16T04:10:00Z',
              completedAt: null,
              activeSeconds: 210,
              accuracy: 75,
              late: false,
            },
            {
              memberId: memberC,
              displayName: 'Nam C.',
              done: 0,
              total: 8,
              percent: 0,
              signsMemorised: 0,
              status: 'NOT_STARTED',
              cameraNotApplicable: false,
              startedAt: null,
              completedAt: null,
              activeSeconds: 0,
              accuracy: null,
              late: false,
            },
          ],
          hardWords: {
            visible: true,
            items: [
              { refId: wordBo, title: 'bố', kind: 'WORD' },
              { refId: wordMe, title: 'mẹ', kind: 'WORD' },
            ],
          },
        });
        return ok({ assignment: created }, 201);
      }

      const statusParam = url.searchParams.get('status');
      const cursorParam = url.searchParams.get('cursor');
      const now = Date.now();
      const filtered =
        statusParam === 'OVERDUE'
          ? state.assignments.filter(a => a.status === 'ACTIVE' && Date.parse(a.dueAt) < now)
          : statusParam
            ? state.assignments.filter(a => a.status === statusParam)
            : state.assignments;
      const summary = {
        all: state.assignments.length,
        active: state.assignments.filter(a => a.status === 'ACTIVE' && Date.parse(a.dueAt) >= now).length,
        overdue: state.assignments.filter(a => a.status === 'ACTIVE' && Date.parse(a.dueAt) < now).length,
        cancelled: state.assignments.filter(a => a.status === 'CANCELLED').length,
      };
      if (filtered.length > 1) {
        if (!cursorParam) {
          return ok({ items: filtered.slice(0, 1), nextCursor: OPAQUE_A2_CURSOR, summary });
        }
        if (cursorParam === OPAQUE_A2_CURSOR) {
          if (!statusParam && state.delayedA2Page2) {
            const gate = state.delayedA2Page2;
            state.delayedA2Page2 = null;
            gate.onHit();
            await gate.promise;
            await ok({ items: filtered.slice(1), nextCursor: null, summary }).catch(() => {});
            return;
          }
          state.paginationCursors.push({ route: 'A2', cursor: cursorParam });
          return ok({ items: filtered.slice(1), nextCursor: null, summary });
        }
      }
      return ok({ items: filtered, nextCursor: null, summary });
    }
    const progressMatch = p.match(new RegExp(`^/api/v1/classes/${classId}/assignments/([a-f0-9]{24})/progress$`));
    if (progressMatch) {
      const board = state.boards.get(progressMatch[1]) || state.boards.get(assignmentExistingId);
      const statusParam = url.searchParams.get('status');
      const cursorParam = url.searchParams.get('cursor');
      const limitParam = url.searchParams.get('limit');
      state.progressRequests.push({
        aid: progressMatch[1],
        limit: limitParam,
        status: statusParam,
        cursor: cursorParam,
      });
      const matchingStudents = statusParam ? board.students.filter(s => s.status === statusParam) : board.students;
      if (limitParam === '1' && !cursorParam) {
        return ok({
          ...board,
          students: matchingStudents.slice(0, 1),
          nextCursor: matchingStudents.length > 1 ? OPAQUE_P1_CURSOR : null,
        });
      }
      if (matchingStudents.length > 2) {
        if (!cursorParam) {
          return ok({
            ...board,
            students: matchingStudents.slice(0, 2),
            nextCursor: OPAQUE_P1_CURSOR,
          });
        }
        if (cursorParam === OPAQUE_P1_CURSOR) {
          state.paginationCursors.push({ route: 'P1', cursor: cursorParam });
          return ok({
            ...board,
            students: matchingStudents.slice(2),
            nextCursor: null,
          });
        }
      }
      return ok({ ...board, students: matchingStudents, nextCursor: null });
    }
    const detailMatch = p.match(new RegExp(`^/api/v1/classes/${classId}/assignments/([a-f0-9]{24})$`));
    if (detailMatch) {
      const aid = detailMatch[1];
      const idx = state.assignments.findIndex(item => item.id === aid);
      if (method === 'PATCH') {
        state.writes.push({ op: 'edit', aid, body });
        if (idx >= 0) state.assignments[idx] = { ...state.assignments[idx], ...body };
        return ok(state.assignments[idx]);
      }
      if (method === 'DELETE') {
        state.writes.push({ op: 'cancel', aid });
        if (idx >= 0) state.assignments[idx] = { ...state.assignments[idx], status: 'CANCELLED' };
        return ok({ status: 'CANCELLED' });
      }
      const target = state.assignments[idx] || state.assignments[0];
      // Deliberately omit `source` to exercise a source-less A3 DTO per contract §4.5!
      const { source: _omitted, ...sourcelessTarget } = target;
      return ok({
        ...sourcelessTarget,
        classId,
        teacherName: 'Cô Mai',
        my: {
          done: 3,
          total: target.itemCount,
          percent: Math.floor(300 / target.itemCount),
          status: 'IN_PROGRESS',
          needsReview: 1,
          startedAt: '2026-12-16T04:10:00Z',
          completedAt: null,
          activeSeconds: 210,
        },
        items: [
          { kind: 'WORD', refId: wordBo, title: 'bố', state: 'DONE' },
          { kind: 'WORD', refId: wordMe, title: 'mẹ', state: 'NEEDS_REVIEW' },
          { kind: 'WORD', refId: wordAnh, title: 'anh trai', state: 'TODO' },
          { kind: 'WORD', refId: wordChi, title: 'chị gái', state: 'UNAVAILABLE' },
        ],
      });
    }
    const p5Match = p.match(new RegExp(`^/api/v1/classes/${classId}/members/([a-f0-9]{24})/assignments$`));
    if (p5Match) {
      const mid = p5Match[1];
      const rows = state.assignments
        .filter(a => a.status === 'ACTIVE')
        .map(a => {
          const b = state.boards.get(a.id);
          const s = b?.students.find(row => row.memberId === mid) || b?.students[0];
          return {
            assignmentId: a.id,
            title: a.title,
            dueAt: a.dueAt,
            status: s?.status || 'NOT_STARTED',
            done: s?.done || 0,
            total: s?.total || a.itemCount,
            percent: s?.percent || 0,
            startedAt: s?.startedAt || null,
            completedAt: s?.completedAt || null,
            activeSeconds: s?.activeSeconds || 0,
            accuracy: s?.accuracy ?? null,
          };
        });
      return ok({ items: rows });
    }
    if (p === '/api/v1/me/classes') {
      return ok({
        items: [
          {
            classId,
            name: 'Test',
            teacherName: 'Cô Mai',
            teacherVerified: true,
            role: 'STUDENT',
            state: 'ACTIVE',
            classAlias: 'Lan B.',
            archived: false,
            suspended: false,
            consentCurrent: state.studentConsentCurrent,
            consentVersion: state.studentConsentVersion,
            studentPath: null,
          },
        ],
        invitations: [],
        nextCursor: null,
      });
    }
    if (p === `/api/v1/classes/${classId}/consent` && method === 'POST') {
      assert.equal(body.consentVersion, '2026-12-16');
      assert.equal(body.eligibilityConfirmed, true);
      state.writes.push({ op: 'reconsent', version: body.consentVersion });
      state.studentConsentVersion = '2026-12-16';
      state.studentConsentCurrent = true;
      return ok({ consented: true });
    }
    if (p === '/api/v1/me/assignments') {
      if (options.unimplementedStudent) {
        return fail(options.unimplementedStudent.status, options.unimplementedStudent.code, 'Route not found');
      }
      const activeList = state.assignments.filter(a => a.status === 'ACTIVE');
      const allStudentItems = activeList.map((a, index) => {
        const { source: _omitted, ...sourceless } = a;
        return {
          ...sourceless,
          classId,
          className: 'Test',
          teacherName: 'Cô Mai',
          my:
            index === 0
              ? {
                  done: 3,
                  total: a.itemCount,
                  percent: Math.floor(300 / a.itemCount),
                  status: 'IN_PROGRESS',
                  needsReview: 1,
                  startedAt: '2026-12-16T04:10:00Z',
                  completedAt: null,
                  activeSeconds: 210,
                }
              : {
                  done: a.itemCount,
                  total: a.itemCount,
                  percent: 100,
                  status: 'DONE',
                  needsReview: 0,
                  startedAt: '2026-12-14T08:00:00Z',
                  completedAt: '2026-12-14T08:12:00Z',
                  activeSeconds: 250,
                },
        };
      });
      const summary = {
        all: allStudentItems.length,
        todo: allStudentItems.filter(item => item.my.status === 'IN_PROGRESS' || item.my.status === 'NOT_STARTED').length,
        overdue: allStudentItems.filter(item => item.my.status === 'LATE').length,
        done: allStudentItems.filter(item => item.my.status === 'DONE' || item.my.status === 'DONE_LATE').length,
      };
      const cursorParam = url.searchParams.get('cursor');
      if (allStudentItems.length > 1) {
        if (!cursorParam) {
          return ok({ items: allStudentItems.slice(0, 1), nextCursor: OPAQUE_A6_CURSOR, summary });
        }
        if (cursorParam === OPAQUE_A6_CURSOR) {
          state.paginationCursors.push({ route: 'A6', cursor: cursorParam });
          return ok({ items: allStudentItems.slice(1), nextCursor: null, summary });
        }
      }
      return ok({ items: allStudentItems, nextCursor: null, summary });
    }

    // Learning/practice destination mocks for verifying assignmentId forwarding
    if (p === `/api/v1/dictionary/${wordMe}`) {
      return ok({
        _id: wordMe,
        word: 'mẹ',
        definition: 'Người phụ nữ sinh ra mình',
        categoryId: { _id: topicFamily1, name: 'Gia đình 1', slug: 'gia-dinh-1' },
        usageExample: 'Mẹ em rất hiền.',
        notes: '',
        videoUrl: videoPath,
        thumbnailUrl: '',
        imageUrls: [],
      });
    }
    if (p === '/api/v1/learning/camera-policy') {
      return ok({
        enabled: false,
        thresholds: { score: 0.5, quality: 0.8 },
        scorerVersion: 'landmark-dtw-v2',
        requiredForProgress: false,
        bypassReasons: ['NO_CAMERA', 'PERMISSION_DENIED', 'NO_TEMPLATE'],
        allowedTemplateStatuses: ['READY'],
      });
    }
    if (p === `/api/v1/learning/topics/${topicFamily1}`) {
      state.learningAssignmentCalls.push({
        op: 'topic_words',
        assignmentId: url.searchParams.get('assignmentId'),
      });
      return ok({
        topic: { _id: topicFamily1, name: 'Gia đình 1', learnerCount: 15 },
        enrolled: true,
        summary: { learning: 2, remembered: 1, review: 1, total: 4 },
        pagination: { page: 1, pageSize: 20, pages: 1, total: 4 },
        items: [
          { _id: wordBo, word: 'bố', definition: 'Cha', stage: 'REMEMBERED', unlocked: true, videoUrl: videoPath, imageUrls: [] },
          { _id: wordMe, word: 'mẹ', definition: 'Mẹ', stage: 'REVIEW', unlocked: true, videoUrl: videoPath, imageUrls: [] },
          { _id: wordAnh, word: 'anh trai', definition: 'Anh', stage: 'LEARNING', unlocked: true, videoUrl: videoPath, imageUrls: [] },
          { _id: wordChi, word: 'chị gái', definition: 'Chị', stage: 'LEARNING', unlocked: true, videoUrl: videoPath, imageUrls: [] },
        ],
      });
    }
    if (p === `/api/v1/learning/topics/${topicFamily1}/cursor`) {
      state.learningAssignmentCalls.push({
        op: method === 'PATCH' ? 'cursor_save' : 'cursor_read',
        assignmentId: method === 'PATCH' ? (body?.assignmentId ?? null) : url.searchParams.get('assignmentId'),
      });
      if (method === 'PATCH') return ok({ entryId: body?.entryId || wordMe, page: 1, version: 2 });
      return ok({ entryId: wordMe, page: 1, version: 1 });
    }
    if (p === `/api/v1/learning/topics/${topicFamily1}/practice-sessions` && method === 'POST') {
      state.learningAssignmentCalls.push({
        op: 'practice_start',
        assignmentId: body?.assignmentId ?? null,
      });
      state.practiceAnswered = false;
      return ok({
        sessionId: practiceSessionId,
        status: 'OPEN',
        page: 1,
        expiresAt: tomorrowIso,
        remaining: 1,
        questions: [
          {
            questionId: q1Id,
            direction: 'VIDEO_TO_MEANING',
            prompt: { videoUrl: videoPath, posterUrl: '', answerMaskKind: null, answerMasked: false },
            attempts: 0,
            lastCorrect: null,
            solved: false,
            exhausted: false,
            options: [
              { optionId: opt1Id, label: 'mẹ' },
              { optionId: opt2Id, label: 'bố' },
              { optionId: opt3Id, label: 'anh trai' },
              { optionId: opt4Id, label: 'chị gái' },
            ],
          },
        ],
      });
    }
    if (p === `/api/v1/learning/practice-sessions/${practiceSessionId}` && method === 'GET') {
      return ok({
        sessionId: practiceSessionId,
        status: 'OPEN',
        page: 1,
        expiresAt: tomorrowIso,
        remaining: state.practiceAnswered ? 0 : 1,
        questions: [
          {
            questionId: q1Id,
            direction: 'VIDEO_TO_MEANING',
            prompt: { videoUrl: videoPath, posterUrl: '', answerMaskKind: null, answerMasked: false },
            attempts: state.practiceAnswered ? 1 : 0,
            lastCorrect: state.practiceAnswered ? true : null,
            solved: state.practiceAnswered,
            exhausted: false,
            options: [
              { optionId: opt1Id, label: 'mẹ' },
              { optionId: opt2Id, label: 'bố' },
              { optionId: opt3Id, label: 'anh trai' },
              { optionId: opt4Id, label: 'chị gái' },
            ],
          },
        ],
      });
    }
    if (p === `/api/v1/learning/practice-sessions/${practiceSessionId}/answers` && method === 'POST') {
      state.learningAssignmentCalls.push({
        op: 'practice_answer',
        assignmentId: body?.assignmentId ?? null,
      });
      state.practiceAnswered = true;
      return ok({ correct: true, attempts: 1, requeue: false, remaining: 0, correctOptionId: opt1Id });
    }
    if (p === `/api/v1/learning/practice-sessions/${practiceSessionId}/complete` && method === 'POST') {
      state.learningAssignmentCalls.push({
        op: 'practice_complete',
        assignmentId: body?.assignmentId ?? null,
      });
      return ok({
        summary: { score: 1, total: 1 },
        updated: [{ entryId: wordMe, stage: 'REMEMBERED', nextReviewAt: tomorrowIso, promoted: true }],
      });
    }
    if (p === `/api/v1/learning/topics/${topicFamily1}/sentences`) {
      return ok({ units: [], summary: { total: 0, unlocked: 0, seen: 0, meaningCorrect: 0 } });
    }
    if (p === '/api/v1/realtime') return route.fulfill({ status: 503, body: '' });
    return route.fallback();
  });

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  return { context, page, errors };
}

async function run() {
  fs.mkdirSync(images, { recursive: true });
  const state = createState();
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  const savedShots = [];

  try {
    // 0. UNIMPLEMENTED ROUTE ERRORS (501 & 404 ROUTE_NOT_FOUND) — must show error + retry, NEVER fabricate rows
    {
      const unimplTeacher = await setupContext(browser, createState(), 'teacher', {
        unimplementedTeacher: { status: 501, code: 'NOT_IMPLEMENTED' },
      });
      await unimplTeacher.page.goto(`${origin}/app/giao-vien/hoc-sinh?class=${classId}`);
      await unimplTeacher.page.getByText('Tính năng bài tập chưa sẵn sàng', { exact: true }).waitFor();
      assert.equal(await unimplTeacher.page.locator('.hw-assignment-card').count(), 0);
      assert.deepEqual(unimplTeacher.errors, []);
      await unimplTeacher.context.close();

      const unimplStudent = await setupContext(browser, createState(), 'student', {
        unimplementedStudent: { status: 404, code: 'ROUTE_NOT_FOUND' },
      });
      await unimplStudent.page.goto(`${origin}/app/lop-cua-toi`);
      await unimplStudent.page.getByText('Tính năng bài tập chưa sẵn sàng', { exact: true }).waitFor();
      assert.equal(await unimplStudent.page.locator('.hw-student-card').count(), 0);
      assert.deepEqual(unimplStudent.errors, []);
      await unimplStudent.context.close();

      // Direct entry to Học sinh with NO assignments -> count unknown, notice MUST stay hidden, zero P1 requests
      const emptyState = createState();
      emptyState.assignments = [];
      const emptyTeacher = await setupContext(browser, emptyState, 'teacher');
      await emptyTeacher.page.goto(`${origin}/app/giao-vien/hoc-sinh?class=${classId}&tab=students`);
      await emptyTeacher.page.locator('#class-tab-ACTIVE[aria-selected="true"]').waitFor();
      await emptyTeacher.page.getByTestId(`member-summary-${memberA}`).waitFor();
      await emptyTeacher.page.waitForTimeout(150);
      assert.equal(await emptyTeacher.page.getByTestId('members-pending-consent').count(), 0);
      assert.equal(emptyState.progressRequests.length, 0);
      assert.deepEqual(emptyTeacher.errors, []);
      await emptyTeacher.context.close();
    }

    // 1. TEACHER FLOW: Direct entry to Học sinh tab -> pendingConsent P1(limit=1) + refresh invalidation ->
    //    lazy P5 summary -> A2 two-page pagination -> Wizard -> P1 two-page pagination -> out-of-order guard
    const teacher = await setupContext(browser, state, 'teacher');
    const tp = teacher.page;
    await tp.emulateMedia({ colorScheme: 'dark' });

    // Direct entry to Học sinh tab fetches P1 page 1 (limit=1) of most recent ACTIVE assignment for pendingConsent
    await tp.goto(`${origin}/app/giao-vien/hoc-sinh?class=${classId}&tab=students`);
    await tp.locator('#class-tab-ACTIVE[aria-selected="true"]').waitFor();
    await tp.getByTestId(`member-summary-${memberA}`).waitFor();
    // Missing assignmentsDone must show "—" (NOT "0/2 bài")
    assert.equal((await tp.getByTestId(`member-summary-${memberA}`).locator('[aria-hidden="true"]').textContent()).trim(), '—');
    assert.equal((await tp.getByTestId(`member-summary-${memberA}`).textContent()).includes('0/'), false);
    // Direct entry shows unnamed pendingConsent notice with positive count (1) and NO student names
    const directNotice = tp.getByTestId('members-pending-consent');
    await directNotice.waitFor();
    const directNoticeText = (await directNotice.textContent()).trim();
    assert.equal(directNoticeText, '1 học sinh chưa đồng ý điều khoản mới nên chưa hiển thị tại đây.');
    for (const forbidden of ['Minh A.', 'Lan B.', 'Nam C.', '@']) {
      assert.equal(directNoticeText.includes(forbidden), false, `Notice must stay anonymous, found ${forbidden}`);
    }
    assert.equal(state.progressRequests.length, 1);
    assert.equal(state.progressRequests[0].aid, assignmentExistingId);
    assert.equal(state.progressRequests[0].limit, '1');

    // Refresh invalidates cached pendingConsent and refetches the updated count
    state.boards.get(assignmentExistingId).summary.pendingConsent = 2;
    await tp.locator('.class-member').first().getByRole('button', { name: 'Sửa', exact: true }).click();
    await tp.locator('.class-member-edit button[type="submit"]').click();
    await tp.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="members-pending-consent"]')
          ?.textContent?.includes('2 học sinh chưa đồng ý'),
    );
    const refreshedNoticeText = (await directNotice.textContent()).trim();
    for (const forbidden of ['Minh A.', 'Lan B.', 'Nam C.', '@']) {
      assert.equal(refreshedNoticeText.includes(forbidden), false);
    }
    state.boards.get(assignmentExistingId).summary.pendingConsent = 1;

    // Open P5 drawer lazily for Minh A. -> populates summary pill from P5
    await tp.getByRole('button', { name: 'Xem bài tập của Minh A.', exact: true }).click();
    await tp.getByTestId('student-progress-drawer').waitFor();
    await tp.getByText('Tiến độ bài tập của Minh A.', { exact: true }).waitFor();
    await audit(tp);
    await tp.getByRole('button', { name: 'Đóng bảng học sinh', exact: true }).click();
    await tp.getByTestId('student-progress-drawer').waitFor({ state: 'detached' });
    assert.equal((await tp.getByTestId(`member-summary-${memberA}`).textContent()).trim(), '2/2 bài');
    // Uninspected student Lan B. stays "—"
    assert.equal((await tp.getByTestId(`member-summary-${memberB}`).locator('[aria-hidden="true"]').textContent()).trim(), '—');

    // Switch to Bài tập tab and verify two-page opaque cursor pagination for A2 + server summary counts
    await tp.locator('#class-tab-ASSIGNMENTS').click();
    await tp.getByTestId('teacher-homework-tab').waitFor();
    assert.equal(await tp.locator('.hw-assignment-card').count(), 1);
    await tp.getByTestId('hw-assignments-load-more').click();
    await tp.getByText('Bộ ký hiệu lớp sáng', { exact: true }).waitFor();
    assert.equal(await tp.locator('.hw-assignment-card').count(), 2);

    // Verify compact header chips + actions + keyboard tab navigation
    await tp.getByText('1 bài sắp đến hạn', { exact: true }).waitFor();
    await tp.getByRole('button', { name: 'Mã lớp & QR', exact: true }).waitFor();
    await tp.getByRole('button', { name: 'Thông tin lớp', exact: true }).waitFor();
    await tp.locator('#class-tab-ASSIGNMENTS').focus();
    await tp.keyboard.press('ArrowRight');
    assert.equal(await tp.locator('#class-tab-ACTIVE').getAttribute('aria-selected'), 'true');
    await tp.keyboard.press('Home');
    assert.equal(await tp.locator('#class-tab-ASSIGNMENTS').getAttribute('aria-selected'), 'true');

    // Open 3-step Create Assignment Wizard
    await tp.getByTestId('hw-create-btn').click();
    await tp.getByTestId('hw-wizard-step-1').waitFor();
    await tp.getByRole('button', { name: /Gia đình 1/ }).click();
    await audit(tp);
    savedShots.push(await shot(tp, 'wizard-1440', false));

    await tp.setViewportSize({ width: 360, height: 800 });
    await audit(tp);
    savedShots.push(await shot(tp, 'wizard-360', false));
    await tp.setViewportSize({ width: 1440, height: 960 });

    // Step 2 & 3
    await tp.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await tp.getByTestId('hw-wizard-step-2').waitFor();
    await tp.getByLabel('Tiêu đề bài tập').fill('Gia đình 1 – Tuần 1');
    await tp.getByLabel('Hướng dẫn cho học sinh (tùy chọn)').fill('Luyện đủ 8 ký hiệu gia đình trước tối mai.');
    await tp.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await tp.getByTestId('hw-wizard-step-3').waitFor();
    await tp.getByText('8 từ (không đổi khi nội dung gốc thay đổi)', { exact: true }).waitFor();
    await tp.getByTestId('hw-confirm-create').click();

    // Progress Board for newly created assignment — page 1 loads 2 of 3 students, summary chip shows server total 3!
    await tp.getByTestId('assignment-progress-board').waitFor();
    await tp.getByTestId('pending-consent-notice').waitFor();
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 2);
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Tất cả 3$/ }).waitFor();
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Chưa làm 1$/ }).waitFor();

    // Load page 2 via opaque cursor on P1 board
    await tp.getByTestId('hw-board-load-more').click();
    await tp.getByText('Nam C.', { exact: true }).first().waitFor();
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 3);
    await tp.getByText('37%', { exact: true }).first().waitFor();
    await tp.getByText('bố', { exact: true }).waitFor();
    await tp.getByText('mẹ', { exact: true }).waitFor();

    // BE2: reminder receipt reveals no delivery count; CSV uses the authenticated raw transport.
    const nudgeBtn = tp.getByRole('button', { name: /Nhắc người chưa xong/ });
    const csvBtn = tp.getByRole('button', { name: /Xuất CSV/ });
    assert.equal(await nudgeBtn.isEnabled(), true);
    assert.equal(await csvBtn.isEnabled(), true);
    await nudgeBtn.click();
    await tp.getByText('Đã tiếp nhận yêu cầu nhắc làm bài.', {exact: true}).waitFor();
    assert.deepEqual(state.writes.find(w => w.op === 'nudge').body, {assignmentId: assignmentCreatedId});
    const downloading = tp.waitForEvent('download');
    await csvBtn.click();
    const downloaded = await downloading;
    assert.equal(downloaded.suggestedFilename(), `class-${classId}-${assignmentCreatedId}.csv`);
    assert.ok(fs.readFileSync(await downloaded.path(), 'utf8').startsWith('\uFEFF"# SignVoice export'));
    await tp.getByText('Đã tải CSV. Hãy bảo quản dữ liệu đã xuất.', {exact: true}).waitFor();

    // Audit & screenshot Teacher Board at 1440px and 360px
    await audit(tp);
    savedShots.push(await shot(tp, 'teacher-board-1440'));

    await tp.setViewportSize({ width: 360, height: 800 });
    await audit(tp);
    savedShots.push(await shot(tp, 'teacher-board-360'));
    await tp.setViewportSize({ width: 1440, height: 960 });

    // Status filter & sorting on board (server-side P1 ?status= filter)
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Hoàn thành 1$/ }).click();
    await tp.waitForFunction(() => document.querySelectorAll('.hw-board-table tbody tr').length === 1);
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 1);
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Tất cả 3$/ }).click();
    await tp.waitForFunction(() => document.querySelectorAll('.hw-board-table tbody tr').length === 2);
    await tp.getByTestId('hw-board-load-more').click();
    await tp.waitForFunction(() => document.querySelectorAll('.hw-board-table tbody tr').length === 3);
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 3);
    await tp.locator('.hw-board-table thead').getByRole('button', { name: /Tiến độ/ }).click();

    // Edit with confirm dialog
    await tp.getByRole('button', { name: 'Sửa bài tập', exact: true }).click();
    await tp.locator('form[aria-label="Sửa bài tập"] input[name="title"]').fill('Gia đình 1 – Đã cập nhật');
    await tp.locator('form[aria-label="Sửa bài tập"]').getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await tp.getByRole('dialog').getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await tp.getByRole('heading', { name: 'Gia đình 1 – Đã cập nhật', exact: true }).waitFor();

    // After editing the assignment (which invalidated revision), switching to Học sinh tab refetches & shows unnamed notice
    await tp.locator('#class-tab-ACTIVE').click();
    await tp.getByTestId('members-pending-consent').waitFor();
    const afterEditNoticeText = (await tp.getByTestId('members-pending-consent').textContent()).trim();
    assert.equal(afterEditNoticeText, '1 học sinh chưa đồng ý điều khoản mới nên chưa hiển thị tại đây.');
    for (const forbidden of ['Minh A.', 'Lan B.', 'Nam C.', '@']) {
      assert.equal(afterEditNoticeText.includes(forbidden), false);
    }

    // Back to Bài tập list: verify out-of-order page-2 resolution cannot overwrite a new filter's list or cursor
    await tp.locator('#class-tab-ASSIGNMENTS').click();
    await tp.getByRole('button', { name: 'Danh sách bài tập', exact: true }).click();
    await tp.getByTestId('hw-assignments-load-more').waitFor();
    {
      let hitPage2;
      let releasePage2;
      const page2Hit = new Promise(r => {
        hitPage2 = r;
      });
      const page2Release = new Promise(r => {
        releasePage2 = r;
      });
      state.delayedA2Page2 = { onHit: hitPage2, promise: page2Release };

      await tp.getByTestId('hw-assignments-load-more').click();
      await page2Hit;

      // Change filter to Đang mở (ACTIVE) while old ALL page 2 is still in flight; new page 1 returns a cursor
      await tp.locator('.hw-toolbar').getByRole('button', { name: /^Đang mở/ }).click();
      await tp.getByTestId('hw-assignments-load-more').waitFor();
      assert.equal(await tp.locator('.hw-assignment-card').count(), 1);

      // Resolve old page 2 LAST -> stale overdue row & null cursor must be ignored
      releasePage2();
      await tp.waitForTimeout(150);
      assert.equal(await tp.getByText('Bộ ký hiệu lớp sáng', { exact: true }).count(), 0);
      assert.equal(await tp.getByTestId('hw-assignments-load-more').isVisible(), true);

      // Return to Tất cả to continue cancellation check
      await tp.locator('.hw-toolbar').getByRole('button', { name: /^Tất cả/ }).click();
      await tp.getByTestId('hw-assignments-load-more').waitFor();
    }

    // Cancel secondary assignment (load page 2 on A2 if needed -> open -> cancel confirm)
    if (await tp.getByTestId('hw-assignments-load-more').isVisible()) {
      await tp.getByTestId('hw-assignments-load-more').click();
    }
    await tp.getByTestId(`hw-open-board-${assignmentLateId}`).click();
    await tp.getByRole('button', { name: 'Hủy bài', exact: true }).click();
    await tp.getByRole('dialog').getByRole('button', { name: 'Hủy bài', exact: true }).click();
    await tp.getByText('Đã hủy bài tập.', { exact: true }).waitFor();

    assert.deepEqual(teacher.errors, []);
    await teacher.context.close();

    // 2. STUDENT FLOW: Re-consent 2026-12-16 -> A6 two-page pagination -> Làm bài opens source-less A3 ->
    //    Làm tiếp navigates to entry study/practice screen -> verifies assignmentId forwarded in fetch requests!
    const student = await setupContext(browser, state, 'student');
    const sp = student.page;
    await sp.emulateMedia({ colorScheme: 'dark' });
    await sp.goto(`${origin}/app/lop-cua-toi`);
    await sp.getByTestId(`reconsent-banner-${classId}`).waitFor();
    await sp.getByTestId(`student-homework-${classId}`).waitFor();

    // Verify A6 page 1 shows server summary counts (2 total) and loads page 2 via opaque cursor
    assert.equal(await sp.locator('.hw-student-card').count(), 1);
    await sp.locator('.hw-student-filters').getByRole('button', { name: /^Tất cả 2$/ }).waitFor();
    await sp.getByTestId('student-hw-load-more').click();
    assert.equal(await sp.locator('.hw-student-card').count(), 2);

    // Screenshot Student List at 1440px and 360px
    await audit(sp);
    savedShots.push(await shot(sp, 'student-list-1440'));

    await sp.setViewportSize({ width: 360, height: 800 });
    await audit(sp);
    savedShots.push(await shot(sp, 'student-list-360'));
    await sp.setViewportSize({ width: 1440, height: 960 });

    // Complete 2026-12-16 re-consent
    await sp.getByTestId(`reconsent-banner-${classId}`).getByRole('button', { name: 'Xem lại và đồng ý', exact: true }).click();
    await sp.getByText(/Phiên bản 2026-12-16/).waitFor();
    await sp.getByRole('checkbox', { name: 'Tôi xác nhận mình từ 16 tuổi hoặc là học viên trung tâm.' }).check();
    await sp.locator('.class-consent button[type="submit"]').click();
    await sp.getByTestId(`reconsent-banner-${classId}`).waitFor({ state: 'detached' });

    // Clicking "Làm bài" opens the A3 detail modal (source-less DTO!)
    await sp.getByTestId(`student-hw-practice-${assignmentCreatedId}`).click();
    await sp.getByTestId('student-assignment-detail').waitFor();
    await sp.getByText('Đã xong', { exact: true }).first().waitFor();
    await sp.getByText('Cần ôn lại', { exact: true }).first().waitFor();
    await sp.getByText('Không khả dụng', { exact: true }).first().waitFor();

    const continueBtn = sp.getByTestId('student-detail-practice-btn');
    const practiceHref = await continueBtn.getAttribute('href');
    assert.equal(practiceHref, `/app/tu-dien/${wordMe}?assignmentId=${assignmentCreatedId}`);
    assert.equal(practiceHref.includes('/on-tap'), false);
    await audit(sp);

    // Click "Làm tiếp" -> opens /app/tu-dien/<wordMe>?assignmentId=<assignmentCreatedId> -> renders TopicStudy
    await continueBtn.click();
    await sp.getByTestId('topic-study').waitFor();
    await sp.getByRole('heading', { name: /mẹ/i }).waitFor();

    // Open practice from TopicStudy sidebar, answer 1 question, complete session
    await sp.locator('.study-practice-link').click();
    await sp.getByTestId('study-text-choices').waitFor();
    await sp.locator(`[data-option-id="${opt1Id}"]`).click();
    await sp.locator('.study-footer button.primary').click();
    await sp.getByTestId('practice-feedback').waitFor();
    await sp.locator('.study-footer button.primary').click();
    await sp.getByTestId('practice-results').waitFor();

    // Verify destination page actually forwarded assignmentId on word-list, cursor, practice create, answer, AND complete!
    const ops = Object.fromEntries(state.learningAssignmentCalls.map(c => [c.op, c.assignmentId]));
    assert.equal(ops.topic_words, assignmentCreatedId, `topic_words missing assignmentId: ${JSON.stringify(state.learningAssignmentCalls)}`);
    assert.equal(ops.cursor_read, assignmentCreatedId, `cursor_read missing assignmentId: ${JSON.stringify(state.learningAssignmentCalls)}`);
    assert.equal(ops.practice_start, assignmentCreatedId, `practice_start missing assignmentId: ${JSON.stringify(state.learningAssignmentCalls)}`);
    assert.equal(ops.practice_answer, assignmentCreatedId, `practice_answer missing assignmentId: ${JSON.stringify(state.learningAssignmentCalls)}`);
    assert.equal(ops.practice_complete, assignmentCreatedId, `practice_complete missing assignmentId: ${JSON.stringify(state.learningAssignmentCalls)}`);

    // Verify all three paginated routes used opaque cursors
    const cursorRoutes = new Set(state.paginationCursors.map(c => c.route));
    assert.deepEqual([...cursorRoutes].sort(), ['A2', 'A6', 'P1']);

    assert.deepEqual(student.errors, []);
    await student.context.close();

    console.log(
      JSON.stringify({
        result: 'PASS',
        screenshots: savedShots,
        writes: state.writes.map(w => w.op),
        paginationCursors: state.paginationCursors,
        learningAssignmentCalls: state.learningAssignmentCalls,
        axe: true,
        widths: [1440, 360],
      }),
    );
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
