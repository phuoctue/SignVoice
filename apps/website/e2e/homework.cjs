// Homework UI e2e with isolated API fixtures covering teacher create wizard,
// progress board, per-student P5 drawer, and student homework + 2026-12-16 re-consent.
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
        nextCursor: null,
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
        nextCursor: null,
      },
    ],
  ]);

  const members = [
    { memberId: memberA, displayName: 'Minh A.', note: 'Học đều đặn', state: 'ACTIVE', joinedAt: '2026-12-14T00:00:00Z', assignmentsDone: 2, assignmentsTotal: 2 },
    { memberId: memberB, displayName: 'Lan B.', note: '', state: 'ACTIVE', joinedAt: '2026-12-14T02:00:00Z', assignmentsDone: 1, assignmentsTotal: 2 },
    { memberId: memberC, displayName: 'Nam C.', note: '', state: 'ACTIVE', joinedAt: '2026-12-15T00:00:00Z', assignmentsDone: 0, assignmentsTotal: 2 },
  ];

  return {
    assignments,
    boards,
    members,
    studentConsentVersion: '2026-12-11',
    studentConsentCurrent: false,
    writes: [],
  };
}

async function setupContext(browser, state, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  await fixtures(context);
  await context.route('**/api/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    const ok = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });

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
        pendingConsent: 1,
      });
    }
    if (p === `/api/v1/classes/${classId}/members`) {
      const st = url.searchParams.get('state') || 'ACTIVE';
      return ok({ items: state.members.filter(m => m.state === st), nextCursor: null });
    }
    if (p === `/api/v1/classes/${classId}/assignments`) {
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
              { refId: '300000000000000000000011', title: 'bố', kind: 'WORD' },
              { refId: '300000000000000000000012', title: 'mẹ', kind: 'WORD' },
            ],
          },
          nextCursor: null,
        });
        return ok({ assignment: created }, 201);
      }
      return ok({ items: state.assignments, nextCursor: null });
    }
    const progressMatch = p.match(new RegExp(`^/api/v1/classes/${classId}/assignments/([a-f0-9]{24})/progress$`));
    if (progressMatch) {
      return ok(state.boards.get(progressMatch[1]) || state.boards.get(assignmentExistingId));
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
      return ok({
        ...target,
        classId,
        teacherName: 'Cô Mai',
        my: {
          done: 3,
          total: target.itemCount,
          percent: Math.floor((300 / target.itemCount)),
          status: 'IN_PROGRESS',
          needsReview: 1,
          startedAt: '2026-12-16T04:10:00Z',
          completedAt: null,
          activeSeconds: 210,
        },
        items: [
          { kind: 'WORD', refId: '300000000000000000000011', title: 'bố', state: 'DONE' },
          { kind: 'WORD', refId: '300000000000000000000012', title: 'mẹ', state: 'NEEDS_REVIEW' },
          { kind: 'WORD', refId: '300000000000000000000013', title: 'anh trai', state: 'TODO' },
          { kind: 'WORD', refId: '300000000000000000000014', title: 'chị gái', state: 'UNAVAILABLE' },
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
      const activeList = state.assignments.filter(a => a.status === 'ACTIVE');
      return ok({
        items: activeList.map((a, index) => ({
          ...a,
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
              : index === 1
                ? {
                    done: 2,
                    total: a.itemCount,
                    percent: Math.floor(200 / a.itemCount),
                    status: 'LATE',
                    needsReview: 0,
                    startedAt: '2026-12-14T09:00:00Z',
                    completedAt: null,
                    activeSeconds: 140,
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
        })),
        nextCursor: null,
      });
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
    // 1. TEACHER FLOW: Class detail redesign -> Create Wizard -> Progress Board -> Students & P5 Drawer
    const teacher = await setupContext(browser, state, 'teacher');
    const tp = teacher.page;
    await tp.emulateMedia({ colorScheme: 'dark' });
    await tp.goto(`${origin}/app/giao-vien/hoc-sinh?class=${classId}`);
    await tp.getByTestId('teacher-homework-tab').waitFor();

    // Verify default tab is Bài tập and header has compact chips + actions
    assert.equal(await tp.locator('#class-tab-ASSIGNMENTS').getAttribute('aria-selected'), 'true');
    await tp.getByText('1 bài sắp đến hạn', { exact: true }).waitFor();
    await tp.getByRole('button', { name: 'Mã lớp & QR', exact: true }).waitFor();
    await tp.getByRole('button', { name: 'Thông tin lớp', exact: true }).waitFor();

    // Keyboard tab navigation check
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

    // Step 2: details
    await tp.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await tp.getByTestId('hw-wizard-step-2').waitFor();
    await tp.getByLabel('Tiêu đề bài tập').fill('Gia đình 1 – Tuần 1');
    await tp.getByLabel('Hướng dẫn cho học sinh (tùy chọn)').fill('Luyện đủ 8 ký hiệu gia đình trước tối mai.');
    await tp.getByRole('button', { name: 'Tiếp tục', exact: true }).click();

    // Step 3: review snapshot count & confirm
    await tp.getByTestId('hw-wizard-step-3').waitFor();
    await tp.getByText('8 từ (không đổi khi nội dung gốc thay đổi)', { exact: true }).waitFor();
    await tp.getByTestId('hw-confirm-create').click();

    // Progress Board for newly created assignment
    await tp.getByTestId('assignment-progress-board').waitFor();
    await tp.getByTestId('pending-consent-notice').waitFor();
    await tp.getByText('Minh A.', { exact: true }).first().waitFor();
    await tp.getByText('37%', { exact: true }).first().waitFor();
    await tp.getByText('bố', { exact: true }).waitFor();
    await tp.getByText('mẹ', { exact: true }).waitFor();

    // Verify disabled Nhắc & Xuất CSV with tooltip "Sắp có"
    const nudgeBtn = tp.getByRole('button', { name: /Nhắc người chưa xong/ });
    const csvBtn = tp.getByRole('button', { name: /Xuất CSV/ });
    assert.equal(await nudgeBtn.isDisabled(), true);
    assert.equal(await csvBtn.isDisabled(), true);
    assert.equal(await nudgeBtn.getAttribute('title'), 'Sắp có');
    assert.equal(await csvBtn.getAttribute('title'), 'Sắp có');

    // Audit & screenshot Teacher Board at 1440px and 360px
    await audit(tp);
    savedShots.push(await shot(tp, 'teacher-board-1440'));

    await tp.setViewportSize({ width: 360, height: 800 });
    await audit(tp);
    savedShots.push(await shot(tp, 'teacher-board-360'));
    await tp.setViewportSize({ width: 1440, height: 960 });

    // Test status filter & sorting on board
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Hoàn thành 1$/ }).click();
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 1);
    await tp.locator('.hw-board-filters').getByRole('button', { name: /^Tất cả/ }).click();
    assert.equal(await tp.locator('.hw-board-table tbody tr').count(), 3);
    await tp.locator('.hw-board-table thead').getByRole('button', { name: /Tiến độ/ }).click();

    // Test Edit with confirm dialog
    await tp.getByRole('button', { name: 'Sửa bài tập', exact: true }).click();
    await tp.locator('form[aria-label="Sửa bài tập"] input[name="title"]').fill('Gia đình 1 – Đã cập nhật');
    await tp.locator('form[aria-label="Sửa bài tập"]').getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await tp.getByRole('dialog').getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await tp.getByRole('heading', { name: 'Gia đình 1 – Đã cập nhật', exact: true }).waitFor();

    // Switch to Học sinh tab & inspect per-student P5 drawer
    await tp.locator('#class-tab-ACTIVE').click();
    await tp.getByTestId('members-pending-consent').waitFor();
    await tp.getByRole('button', { name: 'Xem bài tập của Minh A.', exact: true }).click();
    await tp.getByTestId('student-progress-drawer').waitFor();
    await tp.getByText('Tiến độ bài tập của Minh A.', { exact: true }).waitFor();
    await audit(tp);
    await tp.getByRole('button', { name: 'Đóng bảng học sinh', exact: true }).click();
    await tp.getByTestId('student-progress-drawer').waitFor({ state: 'detached' });

    // Test Cancel on secondary assignment (back to Bài tập tab -> open Bộ ký hiệu lớp sáng -> Hủy bài)
    await tp.locator('#class-tab-ASSIGNMENTS').click();
    await tp.getByRole('button', { name: 'Danh sách bài tập', exact: true }).click();
    await tp.getByTestId(`hw-open-board-${assignmentLateId}`).click();
    await tp.getByRole('button', { name: 'Hủy bài', exact: true }).click();
    await tp.getByRole('dialog').getByRole('button', { name: 'Hủy bài', exact: true }).click();
    await tp.getByText('Đã hủy bài tập.', { exact: true }).waitFor();

    assert.deepEqual(teacher.errors, []);
    await teacher.context.close();

    // 2. STUDENT FLOW: Re-consent 2026-12-16 banner -> Bài tập list -> Detail + ?assignmentId link
    const student = await setupContext(browser, state, 'student');
    const sp = student.page;
    await sp.emulateMedia({ colorScheme: 'dark' });
    await sp.goto(`${origin}/app/lop-cua-toi`);
    await sp.getByTestId(`reconsent-banner-${classId}`).waitFor();
    await sp.getByTestId(`student-homework-${classId}`).waitFor();

    // Screenshot Student List at 1440px and 360px (with re-consent banner + homework cards visible)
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

    // Open student assignment detail and verify items + Làm bài ?assignmentId=... link
    await sp.getByTestId(`student-hw-detail-${assignmentCreatedId}`).click();
    await sp.getByTestId('student-assignment-detail').waitFor();
    await sp.getByText('Đã xong', { exact: true }).first().waitFor();
    await sp.getByText('Cần ôn lại', { exact: true }).first().waitFor();
    await sp.getByText('Không khả dụng', { exact: true }).first().waitFor();
    const practiceHref = await sp.getByTestId('student-detail-practice-btn').getAttribute('href');
    assert.ok(practiceHref && practiceHref.includes(`assignmentId=${assignmentCreatedId}`), `Unexpected practice href: ${practiceHref}`);
    await audit(sp);

    assert.deepEqual(student.errors, []);
    await student.context.close();

    console.log(
      JSON.stringify({
        result: 'PASS',
        screenshots: savedShots,
        writes: state.writes.map(w => w.op),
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
