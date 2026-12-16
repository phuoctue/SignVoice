import type {
  AssignmentCreateInput,
  AssignmentProgressBoard,
  AssignmentUpdateInput,
  MemberAssignmentRow,
  StudentAssignmentDetail,
  StudentAssignmentSummary,
  TeacherAssignment,
} from './homework.ts';

const DEMO_TOPIC_ID = '111111111111111111111111';
const DEMO_ASSIGNMENT_1 = 'a11111111111111111111111';
const DEMO_ASSIGNMENT_2 = 'a22222222222222222222222';
const DEMO_MEMBER_A = 'b11111111111111111111111';
const DEMO_MEMBER_B = 'b22222222222222222222222';
const DEMO_MEMBER_C = 'b33333333333333333333333';

function offsetIso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
}

function nextHexId(seq: number): string {
  return `a${seq.toString(16).padStart(23, '0')}`;
}

export function createHomeworkFixtureStore() {
  let seq = 10;
  const byClass = new Map<string, TeacherAssignment[]>();
  const boards = new Map<string, AssignmentProgressBoard>();

  function seedClass(classId: string): TeacherAssignment[] {
    const existing = byClass.get(classId);
    if (existing) return existing;
    const list: TeacherAssignment[] = [
      {
        id: DEMO_ASSIGNMENT_1,
        kind: 'TOPIC',
        title: 'Gia dinh 1 - Week 1',
        instructions: 'Practice all 8 family signs before tomorrow evening.',
        openAt: offsetIso(-24),
        dueAt: offsetIso(24),
        status: 'ACTIVE',
        itemCount: 8,
        requirements: { cameraRequired: false },
        counts: { notStarted: 1, inProgress: 1, done: 1, late: 0, doneLate: 0 },
        source: { topicId: DEMO_TOPIC_ID, offset: 0, limit: 8 },
      },
      {
        id: DEMO_ASSIGNMENT_2,
        kind: 'TOPIC',
        title: 'Chao hoi - Review',
        instructions: 'Review basic greetings.',
        openAt: offsetIso(-72),
        dueAt: offsetIso(-6),
        status: 'ACTIVE',
        itemCount: 6,
        requirements: { cameraRequired: false },
        counts: { notStarted: 0, inProgress: 0, done: 1, late: 1, doneLate: 1 },
        source: { topicId: DEMO_TOPIC_ID, offset: 0, limit: 6 },
      },
    ];
    byClass.set(classId, list);
    boards.set(DEMO_ASSIGNMENT_1, {
      assignmentId: DEMO_ASSIGNMENT_1,
      total: 8,
      summary: {
        notStarted: 1,
        inProgress: 1,
        done: 1,
        late: 0,
        doneLate: 0,
        cameraNotApplicable: 0,
        avgActiveSeconds: 315,
        pendingConsent: 1,
      },
      students: [
        {
          memberId: DEMO_MEMBER_A,
          displayName: 'Minh A.',
          done: 8,
          total: 8,
          percent: 100,
          signsMemorised: 8,
          status: 'DONE',
          cameraNotApplicable: false,
          startedAt: offsetIso(-10),
          completedAt: offsetIso(-9),
          activeSeconds: 420,
          accuracy: 92,
          late: false,
        },
        {
          memberId: DEMO_MEMBER_B,
          displayName: 'Lan B.',
          done: 3,
          total: 8,
          percent: 37,
          signsMemorised: 3,
          status: 'IN_PROGRESS',
          cameraNotApplicable: false,
          startedAt: offsetIso(-4),
          completedAt: null,
          activeSeconds: 210,
          accuracy: 75,
          late: false,
        },
        {
          memberId: DEMO_MEMBER_C,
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
          { refId: '211111111111111111111111', title: 'ba', kind: 'WORD' },
          { refId: '222222222222222222222222', title: 'me', kind: 'WORD' },
        ],
      },
      nextCursor: null,
    });
    boards.set(DEMO_ASSIGNMENT_2, {
      assignmentId: DEMO_ASSIGNMENT_2,
      total: 6,
      summary: {
        notStarted: 0,
        inProgress: 0,
        done: 1,
        late: 1,
        doneLate: 1,
        cameraNotApplicable: 0,
        avgActiveSeconds: 260,
        pendingConsent: 0,
      },
      students: [
        {
          memberId: DEMO_MEMBER_A,
          displayName: 'Minh A.',
          done: 6,
          total: 6,
          percent: 100,
          signsMemorised: 6,
          status: 'DONE',
          cameraNotApplicable: false,
          startedAt: offsetIso(-30),
          completedAt: offsetIso(-29),
          activeSeconds: 280,
          accuracy: 95,
          late: false,
        },
        {
          memberId: DEMO_MEMBER_B,
          displayName: 'Lan B.',
          done: 6,
          total: 6,
          percent: 100,
          signsMemorised: 6,
          status: 'DONE_LATE',
          cameraNotApplicable: false,
          startedAt: offsetIso(-5),
          completedAt: offsetIso(-4),
          activeSeconds: 240,
          accuracy: 83,
          late: true,
        },
        {
          memberId: DEMO_MEMBER_C,
          displayName: 'Nam C.',
          done: 2,
          total: 6,
          percent: 33,
          signsMemorised: 2,
          status: 'LATE',
          cameraNotApplicable: false,
          startedAt: offsetIso(-20),
          completedAt: null,
          activeSeconds: 110,
          accuracy: 50,
          late: true,
        },
      ],
      hardWords: { visible: false, items: [] },
      nextCursor: null,
    });
    return list;
  }

  return {
    listClassAssignments(classId: string) {
      return { items: [...seedClass(classId)], nextCursor: null };
    },
    createClassAssignment(classId: string, input: AssignmentCreateInput) {
      const list = seedClass(classId);
      const id = nextHexId(++seq);
      const itemCount = 'limit' in input.source && input.source.limit ? input.source.limit : 8;
      const assignment: TeacherAssignment = {
        id,
        kind: input.kind,
        title: input.title,
        instructions: input.instructions ?? '',
        openAt: input.openAt ?? new Date().toISOString(),
        dueAt: input.dueAt,
        status: 'ACTIVE',
        itemCount,
        requirements: { cameraRequired: false },
        counts: { notStarted: 3, inProgress: 0, done: 0, late: 0, doneLate: 0 },
        source: input.source,
      };
      list.unshift(assignment);
      boards.set(id, {
        assignmentId: id,
        total: itemCount,
        summary: {
          notStarted: 3,
          inProgress: 0,
          done: 0,
          late: 0,
          doneLate: 0,
          cameraNotApplicable: 0,
          avgActiveSeconds: 0,
          pendingConsent: 0,
        },
        students: [
          {
            memberId: DEMO_MEMBER_A,
            displayName: 'Minh A.',
            done: 0,
            total: itemCount,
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
        hardWords: { visible: false, items: [] },
        nextCursor: null,
      });
      return { assignment };
    },
    updateClassAssignment(classId: string, assignmentId: string, input: AssignmentUpdateInput): TeacherAssignment {
      const list = seedClass(classId);
      const target = list.find(item => item.id === assignmentId) ?? list[0];
      const updated: TeacherAssignment = {
        ...target,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
      };
      const idx = list.findIndex(item => item.id === target.id);
      if (idx >= 0) list[idx] = updated;
      return updated;
    },
    cancelClassAssignment(classId: string, assignmentId: string) {
      const list = seedClass(classId);
      const idx = list.findIndex(item => item.id === assignmentId);
      if (idx >= 0) list[idx] = { ...list[idx], status: 'CANCELLED' };
      return { status: 'CANCELLED' };
    },
    getAssignmentProgress(classId: string, assignmentId: string): AssignmentProgressBoard {
      seedClass(classId);
      const board = boards.get(assignmentId) ?? boards.get(DEMO_ASSIGNMENT_1);
      if (board) return board;
      return {
        assignmentId,
        total: 0,
        summary: { notStarted: 0, inProgress: 0, done: 0, late: 0, doneLate: 0, cameraNotApplicable: 0, avgActiveSeconds: 0, pendingConsent: 0 },
        students: [],
        hardWords: { visible: false, items: [] },
        nextCursor: null,
      };
    },
    getMemberAssignments(classId: string, memberId: string): { items: MemberAssignmentRow[] } {
      const list = seedClass(classId);
      return {
        items: list
          .filter(item => item.status === 'ACTIVE')
          .map(item => {
            const board = boards.get(item.id);
            const row = board?.students.find(student => student.memberId === memberId) ?? board?.students[0];
            return {
              assignmentId: item.id,
              title: item.title,
              dueAt: item.dueAt,
              status: row?.status ?? 'NOT_STARTED',
              done: row?.done ?? 0,
              total: row?.total ?? item.itemCount,
              percent: row?.percent ?? 0,
              startedAt: row?.startedAt ?? null,
              completedAt: row?.completedAt ?? null,
              activeSeconds: row?.activeSeconds ?? 0,
              accuracy: row?.accuracy ?? null,
              late: row?.late ?? false,
            };
          }),
      };
    },
    listMyAssignments(classId?: string): { items: StudentAssignmentSummary[]; nextCursor: null } {
      const cid = classId ?? 'c'.repeat(24);
      const list = seedClass(cid).filter(item => item.status === 'ACTIVE');
      return {
        items: list.map((item, idx) => ({
          id: item.id,
          classId: cid,
          kind: item.kind,
          title: item.title,
          instructions: item.instructions,
          openAt: item.openAt,
          dueAt: item.dueAt,
          status: item.status,
          itemCount: item.itemCount,
          requirements: item.requirements,
          source: item.source,
          my:
            idx === 0
              ? {
                  done: 3,
                  total: item.itemCount,
                  percent: Math.floor((300 / Math.max(1, item.itemCount))),
                  status: 'IN_PROGRESS',
                  needsReview: 1,
                  startedAt: offsetIso(-4),
                  completedAt: null,
                  activeSeconds: 210,
                }
              : {
                  done: item.itemCount,
                  total: item.itemCount,
                  percent: 100,
                  status: 'DONE',
                  needsReview: 0,
                  startedAt: offsetIso(-30),
                  completedAt: offsetIso(-28),
                  activeSeconds: 280,
                },
        })),
        nextCursor: null,
      };
    },
    getStudentAssignmentDetail(classId: string, assignmentId: string): StudentAssignmentDetail {
      const summary = this.listMyAssignments(classId).items.find(item => item.id === assignmentId) ?? this.listMyAssignments(classId).items[0];
      return {
        ...summary,
        items: [
          { kind: 'WORD', refId: '211111111111111111111111', title: 'ba', state: 'DONE' },
          { kind: 'WORD', refId: '222222222222222222222222', title: 'me', state: 'NEEDS_REVIEW' },
          { kind: 'WORD', refId: '233333333333333333333333', title: 'anh', state: 'TODO' },
          { kind: 'WORD', refId: '244444444444444444444444', title: 'chi', state: 'TODO' },
        ],
      };
    },
  };
}

export const homeworkFixtureFallback = createHomeworkFixtureStore();
