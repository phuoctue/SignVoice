import { ApiError, type createAppSession } from './app-session.ts';
import { record } from './auth-session.ts';
import { homeworkFixtureFallback } from './homework-fixtures.ts';

const objectId = /^[a-f\d]{24}$/i;

export const CURRENT_CONSENT_VERSION = '2026-12-16';
export const MAX_ASSIGNMENT_ITEMS = 200;

export type AssignmentKind = 'TOPIC' | 'COLLECTION' | 'SENTENCES';
export type AssignmentStatus = 'ACTIVE' | 'CANCELLED';
export type AssignmentProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'DONE' | 'LATE' | 'DONE_LATE';
export type AssignmentItemState = 'DONE' | 'NEEDS_REVIEW' | 'TODO' | 'UNAVAILABLE';
export type TeacherAssignmentFilter = 'ALL' | 'ACTIVE' | 'OVERDUE' | 'CANCELLED';
export type StudentAssignmentBucket = 'ALL' | 'TODO' | 'OVERDUE' | 'DONE';
export type BoardSortKey = 'displayName' | 'status' | 'percent' | 'startedAt' | 'completedAt' | 'activeSeconds' | 'accuracy' | 'late';
export type SortDirection = 'asc' | 'desc';

export type AssignmentCounts = {
  notStarted: number;
  inProgress: number;
  done: number;
  late: number;
  doneLate: number;
};

export type AssignmentSource = {
  topicId?: string;
  offset?: number;
  limit?: number;
  collectionId?: string;
  unitIds?: string[];
};

export type AssignmentRequirements = {
  cameraRequired: boolean;
};

export type TeacherAssignment = {
  id: string;
  kind: AssignmentKind;
  title: string;
  instructions: string;
  openAt: string;
  dueAt: string;
  status: AssignmentStatus;
  itemCount: number;
  requirements: AssignmentRequirements;
  counts: AssignmentCounts;
  source?: AssignmentSource;
};

/** Strict whitelist DTO for teacher progress board rows (never includes email, userId, or camera media). */
export type AssignmentProgressRow = {
  memberId: string;
  displayName: string;
  done: number;
  total: number;
  percent: number;
  signsMemorised: number;
  status: AssignmentProgressStatus;
  cameraNotApplicable: boolean;
  startedAt: string | null;
  completedAt: string | null;
  activeSeconds: number;
  accuracy: number | null;
  late: boolean;
};

export const TEACHER_PROGRESS_ROW_KEYS = [
  'memberId',
  'displayName',
  'done',
  'total',
  'percent',
  'signsMemorised',
  'status',
  'cameraNotApplicable',
  'startedAt',
  'completedAt',
  'activeSeconds',
  'accuracy',
  'late',
] as const;

export type AssignmentHardWord = {
  refId: string;
  title: string;
  kind: 'WORD' | 'SENTENCE';
};

export type AssignmentProgressSummary = {
  notStarted: number;
  inProgress: number;
  done: number;
  late: number;
  doneLate: number;
  cameraNotApplicable: number;
  avgActiveSeconds: number;
  pendingConsent: number;
};

export type AssignmentProgressBoard = {
  assignmentId: string;
  total: number;
  summary: AssignmentProgressSummary;
  students: AssignmentProgressRow[];
  hardWords: {
    visible: boolean;
    items: AssignmentHardWord[];
  };
  nextCursor: string | null;
};

/** P5: Per-student assignment summary in a class. */
export type MemberAssignmentRow = {
  assignmentId: string;
  title: string;
  dueAt: string;
  status: AssignmentProgressStatus;
  done: number;
  total: number;
  percent: number;
  startedAt: string | null;
  completedAt: string | null;
  activeSeconds: number;
  accuracy: number | null;
  late: boolean;
};

export type StudentAssignmentProgress = {
  done: number;
  total: number;
  percent: number;
  status: AssignmentProgressStatus;
  needsReview: number;
  startedAt: string | null;
  completedAt: string | null;
  activeSeconds: number;
};

export type StudentAssignmentItem = {
  kind: 'WORD' | 'SENTENCE';
  refId: string;
  contentVersion?: number;
  title: string;
  state: AssignmentItemState;
};

export type StudentAssignmentSummary = {
  id: string;
  classId?: string;
  className?: string;
  kind: AssignmentKind;
  title: string;
  instructions: string;
  openAt: string;
  dueAt: string;
  status: AssignmentStatus;
  itemCount: number;
  requirements: AssignmentRequirements;
  teacherName?: string;
  source?: AssignmentSource;
  my: StudentAssignmentProgress;
};

export type StudentAssignmentDetail = StudentAssignmentSummary & {
  items: StudentAssignmentItem[];
};

export type AssignmentCreateInput = {
  kind: 'TOPIC' | 'COLLECTION';
  source: { topicId: string; offset?: number; limit?: number } | { collectionId: string };
  title: string;
  instructions?: string;
  openAt?: string;
  dueAt: string;
  requirements: { cameraRequired: false };
  notifyStudents: boolean;
  acknowledgeUnreviewed?: boolean;
};

export type AssignmentUpdateInput = {
  title?: string;
  instructions?: string;
  dueAt?: string;
};

type ApiRequest = ReturnType<typeof createAppSession>['request'];

const PROGRESS_STATUSES: readonly AssignmentProgressStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'LATE', 'DONE_LATE'];
const ITEM_STATES: readonly AssignmentItemState[] = ['DONE', 'NEEDS_REVIEW', 'TODO', 'UNAVAILABLE'];
const KINDS: readonly AssignmentKind[] = ['TOPIC', 'COLLECTION', 'SENTENCES'];

function safeNonNegativeInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

function safeNullableIso(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
  return undefined;
}

function safeAccuracy(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) return Math.round(value);
  return undefined;
}

function decodeSource(value: unknown): AssignmentSource | undefined {
  const row = record(value);
  if (!row) return undefined;
  const source: AssignmentSource = {};
  if (typeof row.topicId === 'string' && objectId.test(row.topicId)) source.topicId = row.topicId;
  if (typeof row.collectionId === 'string' && objectId.test(row.collectionId)) source.collectionId = row.collectionId;
  const offset = safeNonNegativeInt(row.offset);
  if (offset !== undefined) source.offset = offset;
  const limit = safeNonNegativeInt(row.limit);
  if (limit !== undefined && limit > 0) source.limit = limit;
  if (Array.isArray(row.unitIds)) {
    source.unitIds = row.unitIds.filter((item): item is string => typeof item === 'string' && objectId.test(item));
  }
  return Object.keys(source).length ? source : undefined;
}

function decodeRequirements(value: unknown): AssignmentRequirements {
  const row = record(value);
  return { cameraRequired: row?.cameraRequired === true };
}

function decodeCounts(value: unknown): AssignmentCounts | undefined {
  const row = record(value);
  const notStarted = safeNonNegativeInt(row?.notStarted);
  const inProgress = safeNonNegativeInt(row?.inProgress);
  const done = safeNonNegativeInt(row?.done);
  const late = safeNonNegativeInt(row?.late);
  if (notStarted === undefined || inProgress === undefined || done === undefined || late === undefined) return undefined;
  const doneLate = safeNonNegativeInt(row?.doneLate) ?? 0;
  return { notStarted, inProgress, done, late, doneLate };
}

function decodeList<T>(value: unknown, decode: (item: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.map(decode);
  if (items.some(item => item === undefined)) return undefined;
  return items as T[];
}

export function decodeTeacherAssignment(value: unknown): TeacherAssignment | undefined {
  const row = record(value);
  const counts = decodeCounts(row?.counts);
  const itemCount = safeNonNegativeInt(row?.itemCount);
  if (
    typeof row?.id !== 'string' ||
    !objectId.test(row.id) ||
    !KINDS.includes(row.kind as AssignmentKind) ||
    typeof row.title !== 'string' ||
    !row.title.trim() ||
    typeof row.openAt !== 'string' ||
    !Number.isFinite(Date.parse(row.openAt)) ||
    typeof row.dueAt !== 'string' ||
    !Number.isFinite(Date.parse(row.dueAt)) ||
    !['ACTIVE', 'CANCELLED'].includes(String(row.status)) ||
    itemCount === undefined ||
    !counts
  ) {
    return undefined;
  }
  const source = decodeSource(row.source);
  return {
    id: row.id,
    kind: row.kind as AssignmentKind,
    title: row.title,
    instructions: typeof row.instructions === 'string' ? row.instructions : '',
    openAt: row.openAt,
    dueAt: row.dueAt,
    status: row.status as AssignmentStatus,
    itemCount,
    requirements: decodeRequirements(row.requirements),
    counts,
    ...(source ? { source } : {}),
  };
}

export function decodeTeacherAssignmentList(value: unknown): { items: TeacherAssignment[]; nextCursor: string | null } | undefined {
  const row = record(value);
  const items = decodeList(row?.items, decodeTeacherAssignment);
  if (!items) return undefined;
  return {
    items,
    nextCursor: typeof row?.nextCursor === 'string' && objectId.test(row.nextCursor) ? row.nextCursor : null,
  };
}

export function decodeCreatedAssignment(value: unknown): { assignment: TeacherAssignment; skipped?: string[] } | undefined {
  const row = record(value);
  const assignment = decodeTeacherAssignment(row?.assignment ?? row);
  if (!assignment) return undefined;
  const skipped = Array.isArray(row?.skipped) ? row.skipped.filter((id): id is string => typeof id === 'string') : undefined;
  return { assignment, ...(skipped?.length ? { skipped } : {}) };
}

export function decodeProgressRow(value: unknown): AssignmentProgressRow | undefined {
  const row = record(value);
  const done = safeNonNegativeInt(row?.done);
  const total = safeNonNegativeInt(row?.total);
  const percent = safeNonNegativeInt(row?.percent);
  const signsMemorised = safeNonNegativeInt(row?.signsMemorised);
  const startedAt = safeNullableIso(row?.startedAt);
  const completedAt = safeNullableIso(row?.completedAt);
  const activeSeconds = safeNonNegativeInt(row?.activeSeconds ?? 0);
  const accuracy = safeAccuracy(row?.accuracy);
  if (
    typeof row?.memberId !== 'string' ||
    !objectId.test(row.memberId) ||
    typeof row.displayName !== 'string' ||
    done === undefined ||
    total === undefined ||
    percent === undefined ||
    percent > 100 ||
    signsMemorised === undefined ||
    !PROGRESS_STATUSES.includes(row.status as AssignmentProgressStatus) ||
    startedAt === undefined ||
    completedAt === undefined ||
    activeSeconds === undefined ||
    accuracy === undefined
  ) {
    return undefined;
  }
  return {
    memberId: row.memberId,
    displayName: row.displayName,
    done,
    total,
    percent,
    signsMemorised,
    status: row.status as AssignmentProgressStatus,
    cameraNotApplicable: row.cameraNotApplicable === true,
    startedAt,
    completedAt,
    activeSeconds,
    accuracy,
    late: row.late === true || row.status === 'LATE' || row.status === 'DONE_LATE',
  };
}

export function decodeAssignmentProgressBoard(value: unknown): AssignmentProgressBoard | undefined {
  const row = record(value);
  const total = safeNonNegativeInt(row?.total);
  const summaryRow = record(row?.summary);
  const hardWordsRow = record(row?.hardWords);
  const students = decodeList(row?.students, decodeProgressRow);
  const notStarted = safeNonNegativeInt(summaryRow?.notStarted);
  const inProgress = safeNonNegativeInt(summaryRow?.inProgress);
  const done = safeNonNegativeInt(summaryRow?.done);
  const late = safeNonNegativeInt(summaryRow?.late);
  const cameraNotApplicable = safeNonNegativeInt(summaryRow?.cameraNotApplicable ?? 0);
  const avgActiveSeconds = safeNonNegativeInt(summaryRow?.avgActiveSeconds ?? 0);
  const pendingConsent = safeNonNegativeInt(summaryRow?.pendingConsent ?? 0);
  const hardWordItems = decodeList(hardWordsRow?.items ?? [], (raw): AssignmentHardWord | undefined => {
    const item = record(raw);
    if (typeof item?.refId !== 'string' || !objectId.test(item.refId) || typeof item.title !== 'string' || !['WORD', 'SENTENCE'].includes(String(item.kind))) {
      return undefined;
    }
    return { refId: item.refId, title: item.title, kind: item.kind as AssignmentHardWord['kind'] };
  });
  if (
    typeof row?.assignmentId !== 'string' ||
    !objectId.test(row.assignmentId) ||
    total === undefined ||
    !students ||
    notStarted === undefined ||
    inProgress === undefined ||
    done === undefined ||
    late === undefined ||
    cameraNotApplicable === undefined ||
    avgActiveSeconds === undefined ||
    pendingConsent === undefined ||
    !hardWordItems
  ) {
    return undefined;
  }
  const doneLate = safeNonNegativeInt(summaryRow?.doneLate) ?? students.filter(student => student.status === 'DONE_LATE').length;
  return {
    assignmentId: row.assignmentId,
    total,
    summary: {
      notStarted,
      inProgress,
      done,
      late,
      doneLate,
      cameraNotApplicable,
      avgActiveSeconds,
      pendingConsent,
    },
    students,
    hardWords: {
      visible: hardWordsRow?.visible === true,
      items: hardWordItems,
    },
    nextCursor: typeof row.nextCursor === 'string' && row.nextCursor.trim() ? row.nextCursor : null,
  };
}

export function decodeMemberAssignments(value: unknown): { items: MemberAssignmentRow[] } | undefined {
  const row = record(value);
  const rawItems = Array.isArray(value) ? value : row?.items;
  const items = decodeList(rawItems, (raw): MemberAssignmentRow | undefined => {
    const item = record(raw);
    const done = safeNonNegativeInt(item?.done);
    const total = safeNonNegativeInt(item?.total);
    const percent = safeNonNegativeInt(item?.percent);
    const startedAt = safeNullableIso(item?.startedAt);
    const completedAt = safeNullableIso(item?.completedAt);
    const activeSeconds = safeNonNegativeInt(item?.activeSeconds ?? 0);
    const accuracy = safeAccuracy(item?.accuracy);
    if (
      typeof item?.assignmentId !== 'string' ||
      !objectId.test(item.assignmentId) ||
      typeof item.title !== 'string' ||
      typeof item.dueAt !== 'string' ||
      !Number.isFinite(Date.parse(item.dueAt)) ||
      !PROGRESS_STATUSES.includes(item.status as AssignmentProgressStatus) ||
      done === undefined ||
      total === undefined ||
      percent === undefined ||
      percent > 100 ||
      startedAt === undefined ||
      completedAt === undefined ||
      activeSeconds === undefined ||
      accuracy === undefined
    ) {
      return undefined;
    }
    return {
      assignmentId: item.assignmentId,
      title: item.title,
      dueAt: item.dueAt,
      status: item.status as AssignmentProgressStatus,
      done,
      total,
      percent,
      startedAt,
      completedAt,
      activeSeconds,
      accuracy,
      late: item.late === true || item.status === 'LATE' || item.status === 'DONE_LATE',
    };
  });
  return items ? { items } : undefined;
}

function decodeMyProgress(value: unknown): StudentAssignmentProgress | undefined {
  const row = record(value);
  const done = safeNonNegativeInt(row?.done);
  const total = safeNonNegativeInt(row?.total);
  const percent = safeNonNegativeInt(row?.percent);
  const needsReview = safeNonNegativeInt(row?.needsReview ?? 0);
  const startedAt = safeNullableIso(row?.startedAt);
  const completedAt = safeNullableIso(row?.completedAt);
  const activeSeconds = safeNonNegativeInt(row?.activeSeconds ?? 0);
  if (
    done === undefined ||
    total === undefined ||
    percent === undefined ||
    percent > 100 ||
    needsReview === undefined ||
    !PROGRESS_STATUSES.includes(row?.status as AssignmentProgressStatus) ||
    startedAt === undefined ||
    completedAt === undefined ||
    activeSeconds === undefined
  ) {
    return undefined;
  }
  return {
    done,
    total,
    percent,
    status: row?.status as AssignmentProgressStatus,
    needsReview,
    startedAt,
    completedAt,
    activeSeconds,
  };
}

export function decodeStudentAssignmentSummary(value: unknown): StudentAssignmentSummary | undefined {
  const row = record(value);
  const my = decodeMyProgress(row?.my);
  const itemCount = safeNonNegativeInt(row?.itemCount ?? my?.total);
  if (
    typeof row?.id !== 'string' ||
    !objectId.test(row.id) ||
    !KINDS.includes(row.kind as AssignmentKind) ||
    typeof row.title !== 'string' ||
    !row.title.trim() ||
    typeof row.openAt !== 'string' ||
    !Number.isFinite(Date.parse(row.openAt)) ||
    typeof row.dueAt !== 'string' ||
    !Number.isFinite(Date.parse(row.dueAt)) ||
    !['ACTIVE', 'CANCELLED'].includes(String(row.status)) ||
    itemCount === undefined ||
    !my
  ) {
    return undefined;
  }
  const source = decodeSource(row.source);
  return {
    id: row.id,
    ...(typeof row.classId === 'string' && objectId.test(row.classId) ? { classId: row.classId } : {}),
    ...(typeof row.className === 'string' ? { className: row.className } : {}),
    kind: row.kind as AssignmentKind,
    title: row.title,
    instructions: typeof row.instructions === 'string' ? row.instructions : '',
    openAt: row.openAt,
    dueAt: row.dueAt,
    status: row.status as AssignmentStatus,
    itemCount,
    requirements: decodeRequirements(row.requirements),
    ...(typeof row.teacherName === 'string' ? { teacherName: row.teacherName } : {}),
    ...(source ? { source } : {}),
    my,
  };
}

export function decodeMyAssignments(value: unknown): { items: StudentAssignmentSummary[]; nextCursor: string | null } | undefined {
  const row = record(value);
  const items = decodeList(row?.items, decodeStudentAssignmentSummary);
  if (!items) return undefined;
  return {
    items,
    nextCursor: typeof row?.nextCursor === 'string' && objectId.test(row.nextCursor) ? row.nextCursor : null,
  };
}

export function decodeStudentAssignmentDetail(value: unknown): StudentAssignmentDetail | undefined {
  const row = record(value);
  const base = decodeStudentAssignmentSummary(row);
  const items = decodeList(row?.items, (raw): StudentAssignmentItem | undefined => {
    const item = record(raw);
    if (
      !['WORD', 'SENTENCE'].includes(String(item?.kind)) ||
      typeof item?.refId !== 'string' ||
      !objectId.test(item.refId) ||
      typeof item.title !== 'string' ||
      !ITEM_STATES.includes(item.state as AssignmentItemState)
    ) {
      return undefined;
    }
    const contentVersion = typeof item.contentVersion === 'number' && Number.isInteger(item.contentVersion) && item.contentVersion >= 1 ? item.contentVersion : undefined;
    return {
      kind: item.kind as StudentAssignmentItem['kind'],
      refId: item.refId,
      ...(contentVersion !== undefined ? { contentVersion } : {}),
      title: item.title,
      state: item.state as AssignmentItemState,
    };
  });
  if (!base || !items) return undefined;
  return { ...base, items };
}

/**
 * Pure status derivation matching PLAN-HOMEWORK-2026-12-16 §3.1 and CLASSROOM_API.md §7.2.
 */
export function deriveStudentAssignmentStatus(input: {
  done: number;
  total: number;
  hasActivity?: boolean;
  dueAt: string;
  completedAt?: string | null;
  now?: number;
}): AssignmentProgressStatus {
  const now = input.now ?? Date.now();
  const dueMs = Date.parse(input.dueAt);
  if (input.total <= 0 || input.done >= input.total) {
    if (input.completedAt && Number.isFinite(Date.parse(input.completedAt)) && Number.isFinite(dueMs) && Date.parse(input.completedAt) > dueMs) {
      return 'DONE_LATE';
    }
    return 'DONE';
  }
  if (Number.isFinite(dueMs) && dueMs < now) return 'LATE';
  if (input.done > 0 || input.hasActivity) return 'IN_PROGRESS';
  return 'NOT_STARTED';
}

export function computeCompletionPercent(done: number, total: number): number {
  if (total <= 0) return 100;
  return Math.max(0, Math.min(100, Math.floor((100 * done) / total)));
}

export function isAssignmentOverdue(assignment: Pick<TeacherAssignment, 'status' | 'dueAt'>, now = Date.now()): boolean {
  return assignment.status === 'ACTIVE' && Date.parse(assignment.dueAt) < now;
}

export function filterTeacherAssignments(
  items: readonly TeacherAssignment[],
  filter: TeacherAssignmentFilter,
  now = Date.now(),
): TeacherAssignment[] {
  return items.filter(item => {
    if (filter === 'ALL') return true;
    if (filter === 'CANCELLED') return item.status === 'CANCELLED';
    if (filter === 'OVERDUE') return isAssignmentOverdue(item, now);
    return item.status === 'ACTIVE' && Date.parse(item.dueAt) >= now;
  });
}

export function countDueSoonAssignments(items: readonly TeacherAssignment[], now = Date.now(), windowHours = 48): number {
  const horizon = now + windowHours * 3600 * 1000;
  return items.filter(item => {
    if (item.status !== 'ACTIVE') return false;
    const due = Date.parse(item.dueAt);
    const hasUnfinished = item.counts.notStarted + item.counts.inProgress + item.counts.late > 0;
    return Number.isFinite(due) && due >= now && due <= horizon && (hasUnfinished || item.counts.done === 0);
  }).length;
}

export function studentAssignmentBucket(status: AssignmentProgressStatus): Exclude<StudentAssignmentBucket, 'ALL'> {
  if (status === 'DONE' || status === 'DONE_LATE') return 'DONE';
  if (status === 'LATE') return 'OVERDUE';
  return 'TODO';
}

export function filterStudentAssignments(
  items: readonly StudentAssignmentSummary[],
  bucket: StudentAssignmentBucket,
): StudentAssignmentSummary[] {
  const filtered = bucket === 'ALL' ? [...items] : items.filter(item => studentAssignmentBucket(item.my.status) === bucket);
  return filtered.sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

const STATUS_ORDER: Record<AssignmentProgressStatus, number> = {
  LATE: 0,
  NOT_STARTED: 1,
  IN_PROGRESS: 2,
  DONE_LATE: 3,
  DONE: 4,
};

export function sortProgressRows(
  rows: readonly AssignmentProgressRow[],
  key: BoardSortKey,
  direction: SortDirection,
): AssignmentProgressRow[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let diff = 0;
    if (key === 'displayName') diff = a.displayName.localeCompare(b.displayName, 'vi');
    else if (key === 'status') diff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    else if (key === 'percent') diff = a.percent - b.percent;
    else if (key === 'activeSeconds') diff = a.activeSeconds - b.activeSeconds;
    else if (key === 'accuracy') diff = (a.accuracy ?? -1) - (b.accuracy ?? -1);
    else if (key === 'late') diff = Number(a.late) - Number(b.late);
    else if (key === 'startedAt') diff = (a.startedAt ? Date.parse(a.startedAt) : -1) - (b.startedAt ? Date.parse(b.startedAt) : -1);
    else if (key === 'completedAt') diff = (a.completedAt ? Date.parse(a.completedAt) : -1) - (b.completedAt ? Date.parse(b.completedAt) : -1);
    if (diff !== 0) return diff * factor;
    const byName = a.displayName.localeCompare(b.displayName, 'vi');
    return byName !== 0 ? byName : a.memberId.localeCompare(b.memberId);
  });
}

export function formatActiveDuration(seconds: number, units: { minutes: string; seconds: string }): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}${units.seconds}`;
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return rem > 0 ? `${mins}${units.minutes} ${rem}${units.seconds}` : `${mins}${units.minutes}`;
}

export function formatAccuracy(accuracy: number | null): string {
  return accuracy === null || !Number.isFinite(accuracy) ? '—' : `${Math.round(accuracy)}%`;
}

export function formatVietnamDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '—';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

export function needsConsent20261216(membership: { consentCurrent: boolean; consentVersion: string }): boolean {
  return !membership.consentCurrent || membership.consentVersion !== CURRENT_CONSENT_VERSION;
}

/**
 * Builds an existing learning/practice route carrying `?assignmentId=...` (CLASSROOM_API.md §6.1).
 */
export function assignmentPracticeHref(
  assignment: Pick<StudentAssignmentSummary, 'id' | 'kind' | 'source'>,
  item?: Pick<StudentAssignmentItem, 'kind' | 'refId' | 'state'>,
): string {
  if (!objectId.test(assignment.id)) return '/app/tu-dien';
  const params = new URLSearchParams({ assignmentId: assignment.id });
  if (item && item.state !== 'UNAVAILABLE' && objectId.test(item.refId)) {
    if (item.kind === 'WORD') {
      if (assignment.kind === 'TOPIC' && assignment.source?.topicId && objectId.test(assignment.source.topicId)) {
        params.set('study', '1');
        params.set('entryId', item.refId);
        return `/app/tu-dien/chu-de/${assignment.source.topicId}?${params}`;
      }
      return `/app/tu-dien/${item.refId}?${params}`;
    }
    if (item.kind === 'SENTENCE' && assignment.source?.topicId && objectId.test(assignment.source.topicId)) {
      return `/app/tu-dien/chu-de/${assignment.source.topicId}/cau?${params}`;
    }
  }
  if (assignment.kind === 'TOPIC' && assignment.source?.topicId && objectId.test(assignment.source.topicId)) {
    params.set('study', '1');
    return `/app/tu-dien/chu-de/${assignment.source.topicId}?${params}`;
  }
  if (assignment.kind === 'COLLECTION' && assignment.source?.collectionId && objectId.test(assignment.source.collectionId)) {
    return `/app/tu-dien/bo-suu-tap/${assignment.source.collectionId}?${params}`;
  }
  return `/app/tu-dien/on-tap?${params}`;
}

export function isRouteUnimplemented(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 501 || (error.status === 404 && error.code === 'ROUTE_NOT_FOUND'));
}

// Thin API client layer — trivial to keep as-is when HWBE1 lands.

export async function listClassAssignments(
  request: ApiRequest,
  classId: string,
  options?: { status?: AssignmentStatus; signal?: AbortSignal },
) {
  const qs = options?.status ? `?status=${options.status}` : '';
  try {
    return await request(`/api/v1/classes/${classId}/assignments${qs}`, decodeTeacherAssignmentList, { signal: options?.signal });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.listClassAssignments(classId);
    throw error;
  }
}

export async function createClassAssignment(
  request: ApiRequest,
  classId: string,
  input: AssignmentCreateInput,
) {
  try {
    return await request(`/api/v1/classes/${classId}/assignments`, decodeCreatedAssignment, {
      method: 'POST',
      body: input,
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.createClassAssignment(classId, input);
    throw error;
  }
}

export async function updateClassAssignment(
  request: ApiRequest,
  classId: string,
  assignmentId: string,
  input: AssignmentUpdateInput,
) {
  try {
    return await request(`/api/v1/classes/${classId}/assignments/${assignmentId}`, decodeTeacherAssignment, {
      method: 'PATCH',
      body: input,
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.updateClassAssignment(classId, assignmentId, input);
    throw error;
  }
}

export async function cancelClassAssignment(
  request: ApiRequest,
  classId: string,
  assignmentId: string,
) {
  try {
    return await request(`/api/v1/classes/${classId}/assignments/${assignmentId}`, value => record(value) ?? { status: 'CANCELLED' }, {
      method: 'DELETE',
      body: {},
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.cancelClassAssignment(classId, assignmentId);
    throw error;
  }
}

export async function getAssignmentProgress(
  request: ApiRequest,
  classId: string,
  assignmentId: string,
  options?: { signal?: AbortSignal },
) {
  try {
    return await request(`/api/v1/classes/${classId}/assignments/${assignmentId}/progress`, decodeAssignmentProgressBoard, {
      signal: options?.signal,
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.getAssignmentProgress(classId, assignmentId);
    throw error;
  }
}

export async function getMemberAssignments(
  request: ApiRequest,
  classId: string,
  memberId: string,
  options?: { signal?: AbortSignal },
) {
  try {
    return await request(`/api/v1/classes/${classId}/members/${memberId}/assignments`, decodeMemberAssignments, {
      signal: options?.signal,
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.getMemberAssignments(classId, memberId);
    throw error;
  }
}

export async function listMyAssignments(
  request: ApiRequest,
  options?: { classId?: string; signal?: AbortSignal },
) {
  const qs = options?.classId ? `?classId=${options.classId}` : '';
  try {
    return await request(`/api/v1/me/assignments${qs}`, decodeMyAssignments, { signal: options?.signal });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.listMyAssignments(options?.classId);
    throw error;
  }
}

export async function getStudentAssignmentDetail(
  request: ApiRequest,
  classId: string,
  assignmentId: string,
  options?: { signal?: AbortSignal },
) {
  try {
    return await request(`/api/v1/classes/${classId}/assignments/${assignmentId}`, decodeStudentAssignmentDetail, {
      signal: options?.signal,
    });
  } catch (error) {
    if (isRouteUnimplemented(error)) return homeworkFixtureFallback.getStudentAssignmentDetail(classId, assignmentId);
    throw error;
  }
}
