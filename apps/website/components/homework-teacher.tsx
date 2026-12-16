'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  Clock3,
  Download,
  Edit3,
  FolderOpen,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useT } from '../lib/i18n/client';
import { useAppAccount } from './app-session-guard';
import { ConfirmDialog } from './confirm-dialog';
import { ModalDialog } from '../app/(app)/app/tu-dien/library-controls';
import { LearningError } from '../app/(app)/app/tu-dien/learn-controls';
import { ClassFeedback, useClassAction } from './classroom-controls';
import {
  buildCategoryTree,
  decodeTopicPage,
  groupTopicsByParent,
  loadCategoryTreeCached,
  topicInitials,
  type TopicGroup,
} from '../app/(app)/app/tu-dien/learning-hub';
import { decodeCollections } from '../app/(app)/app/tu-dien/bo-suu-tap/collection-data';
import {
  MAX_ASSIGNMENT_ITEMS,
  boardSummaryCounts,
  cancelClassAssignment,
  createClassAssignment,
  createPaginatedGuard,
  filterTeacherAssignments,
  formatAccuracy,
  formatActiveDuration,
  formatVietnamDateTime,
  getAssignmentProgress,
  nudgeClassAssignment,
  exportAssignmentCsv,
  isAssignmentOverdue,
  isRouteUnimplemented,
  sortProgressRows,
  updateClassAssignment,
  type AssignmentCreateInput,
  type AssignmentProgressBoard,
  type AssignmentProgressRow,
  type AssignmentProgressStatus,
  type BoardSortKey,
  type SortDirection,
  type TeacherAssignment,
  type TeacherAssignmentFilter,
  type TeacherAssignmentListSummary,
} from '../lib/homework';

function statusLabelKey(status: AssignmentProgressStatus) {
  switch (status) {
    case 'DONE':
      return 'hwStatusDone' as const;
    case 'DONE_LATE':
      return 'hwStatusDoneLate' as const;
    case 'IN_PROGRESS':
      return 'hwStatusInProgress' as const;
    case 'LATE':
      return 'hwStatusLate' as const;
    default:
      return 'hwStatusNotStarted' as const;
  }
}

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultOpenLocal(): string {
  return toDatetimeLocalValue(new Date().toISOString());
}

function defaultDueLocal(): string {
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  tomorrow.setHours(23, 59, 0, 0);
  return toDatetimeLocalValue(tomorrow.toISOString());
}

function mergeUniqueStudents(
  existing: readonly AssignmentProgressRow[],
  incoming: readonly AssignmentProgressRow[],
): AssignmentProgressRow[] {
  const seen = new Set(existing.map(row => row.memberId));
  const merged = [...existing];
  for (const row of incoming) {
    if (!seen.has(row.memberId)) {
      seen.add(row.memberId);
      merged.push(row);
    }
  }
  return merged;
}

export function HomeworkTeacherTab({
  classId,
  active,
  assignments,
  filter,
  onFilterChange,
  summary,
  classAssignmentCount,
  nextCursor,
  busy,
  loadingMore,
  loadMoreFailed,
  errorKind,
  reload,
  onLoadMore,
  onPendingConsent,
}: {
  classId: string;
  active: boolean;
  assignments: TeacherAssignment[] | undefined;
  filter: TeacherAssignmentFilter;
  onFilterChange: (next: TeacherAssignmentFilter) => void;
  summary?: TeacherAssignmentListSummary;
  classAssignmentCount?: number;
  nextCursor: string | null;
  busy: boolean;
  loadingMore: boolean;
  loadMoreFailed: boolean;
  errorKind: 'not_ready' | 'failed' | null;
  reload: () => void;
  onLoadMore: () => void;
  onPendingConsent?: (count: number) => void;
}) {
  const t = useT('classroom');
  const locale = useLocale();
  const [selectedId, setSelectedId] = useState<string>();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [bannerNotice, setBannerNotice] = useState('');

  const selectedAssignment = useMemo(
    () => assignments?.find(item => item.id === selectedId),
    [assignments, selectedId],
  );

  const visibleAssignments = useMemo(
    () => (assignments ? filterTeacherAssignments(assignments, filter) : []),
    [assignments, filter],
  );

  const filterCounts = useMemo<Record<TeacherAssignmentFilter, number | undefined>>(() => {
    const completeAllLoaded = filter === 'ALL' && nextCursor === null && assignments !== undefined;
    return {
      ALL: summary?.all ?? (completeAllLoaded ? assignments.length : undefined),
      ACTIVE:
        summary?.active ??
        (completeAllLoaded
          ? filterTeacherAssignments(assignments, 'ACTIVE').length
          : classAssignmentCount),
      OVERDUE: summary?.overdue ?? (completeAllLoaded ? filterTeacherAssignments(assignments, 'OVERDUE').length : undefined),
      CANCELLED: summary?.cancelled ?? (completeAllLoaded ? filterTeacherAssignments(assignments, 'CANCELLED').length : undefined),
    };
  }, [assignments, filter, nextCursor, summary, classAssignmentCount]);

  if (selectedAssignment) {
    return (
      <AssignmentProgressBoardView
        classId={classId}
        active={active}
        assignment={selectedAssignment}
        onBack={() => setSelectedId(undefined)}
        onChanged={(notice?: string) => {
          if (notice) setBannerNotice(notice);
          reload();
        }}
        onPendingConsent={onPendingConsent}
      />
    );
  }

  return (
    <div className="hw-tab-stack" data-testid="teacher-homework-tab">
      {bannerNotice && (
        <p className="class-notice" role="status">
          {bannerNotice}
        </p>
      )}
      <div className="hw-toolbar">
        <fieldset className="hw-filter-group">
          <legend className="sr-only">{t('assignmentsTab')}</legend>
          {(
            [
              ['ALL', 'hwFilterAll'],
              ['ACTIVE', 'hwFilterActive'],
              ['OVERDUE', 'hwFilterOverdue'],
              ['CANCELLED', 'hwFilterCancelled'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              className="hw-filter-chip"
              aria-pressed={filter === key}
              onClick={() => onFilterChange(key)}
            >
              <span>{t(labelKey)}</span>
              {filterCounts[key] !== undefined && <span className="hw-chip-count">{filterCounts[key]}</span>}
            </button>
          ))}
        </fieldset>
        {active && (
          <button
            type="button"
            className="teacher-primary"
            data-testid="hw-create-btn"
            onClick={() => {
              setBannerNotice('');
              setWizardOpen(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            {t('hwCreate')}
          </button>
        )}
      </div>

      {busy && !assignments && <p role="status">{t('hwLoading')}</p>}
      {errorKind && (
        <LearningError
          message={t(errorKind === 'not_ready' ? 'hwNotReady' : 'hwLoadFailed')}
          retry={reload}
        />
      )}

      {!errorKind && assignments && !visibleAssignments.length && !nextCursor && (
        <div className="class-empty">
          <span className="class-illustration" aria-hidden="true">
            <BookOpen size={40} />
          </span>
          <h2>{t('hwEmptyTitle')}</h2>
          <p>{t('hwEmpty')}</p>
          {active && filter === 'ALL' && (
            <button type="button" className="teacher-primary" onClick={() => setWizardOpen(true)}>
              <Plus size={16} aria-hidden="true" />
              {t('hwCreate')}
            </button>
          )}
        </div>
      )}

      {visibleAssignments.length > 0 && (
        <ul className="hw-assignment-list">
          {visibleAssignments.map(item => {
            const overdue = isAssignmentOverdue(item);
            const totalStudents =
              item.counts.notStarted + item.counts.inProgress + item.counts.done + item.counts.late;
            const donePct = totalStudents > 0 ? Math.min(100, Math.round((item.counts.done / totalStudents) * 100)) : 0;
            return (
              <li key={item.id} className="hw-assignment-card" data-cancelled={item.status === 'CANCELLED' ? 'true' : undefined}>
                <div className="hw-assignment-main">
                  <div className="hw-assignment-meta">
                    <span className="hw-kind-chip">
                      {item.kind === 'COLLECTION' ? <FolderOpen size={13} aria-hidden="true" /> : <Layers size={13} aria-hidden="true" />}
                      {t(item.kind === 'COLLECTION' ? 'hwKindCollection' : item.kind === 'SENTENCES' ? 'hwKindSentences' : 'hwKindTopic')}
                    </span>
                    <span className="hw-meta-pill">{t('hwWordCount', { count: item.itemCount })}</span>
                    {item.status === 'CANCELLED' && (
                      <span className="hw-status-badge" data-status="CANCELLED">
                        {t('hwStatusCancelled')}
                      </span>
                    )}
                    {overdue && (
                      <span className="hw-status-badge" data-status="LATE">
                        {t('hwFilterOverdue')}
                      </span>
                    )}
                  </div>
                  <h3>{item.title}</h3>
                  {item.instructions && <p className="hw-assignment-desc">{item.instructions}</p>}
                  <p className="hw-assignment-due">
                    <CalendarClock size={14} aria-hidden="true" />
                    <span>{t('hwDueAt', { date: formatVietnamDateTime(item.dueAt, locale) })}</span>
                  </p>
                  <div className="hw-counts-strip">
                    <span className="hw-count-pill" data-status="NOT_STARTED">
                      {t('hwStatusNotStarted')}: <strong>{item.counts.notStarted}</strong>
                    </span>
                    <span className="hw-count-pill" data-status="IN_PROGRESS">
                      {t('hwStatusInProgress')}: <strong>{item.counts.inProgress}</strong>
                    </span>
                    <span className="hw-count-pill" data-status="DONE">
                      {t('hwStatusDone')}: <strong>{item.counts.done}</strong>
                    </span>
                    <span className="hw-count-pill" data-status="LATE">
                      {t('hwStatusLate')}: <strong>{item.counts.late}</strong>
                    </span>
                  </div>
                </div>
                <div className="hw-assignment-aside">
                  <div className="hw-assignment-completion" aria-hidden="true">
                    <span>{donePct}%</span>
                    <div className="hw-progress-bar">
                      <span style={{ width: `${donePct}%` }} data-status="DONE" />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="teacher-secondary"
                    data-testid={`hw-open-board-${item.id}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {t('hwOpenBoard')}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!errorKind && nextCursor && (
        <div className="class-actions hw-load-more-row">
          <button
            type="button"
            className="teacher-secondary"
            data-testid="hw-assignments-load-more"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {t(loadingMore ? 'hwLoadingMore' : 'hwLoadMore')}
          </button>
          {loadMoreFailed && <span className="class-error" role="alert">{t('hwLoadFailed')}</span>}
        </div>
      )}

      {wizardOpen && (
        <CreateAssignmentWizard
          classId={classId}
          onClose={() => setWizardOpen(false)}
          onCreated={created => {
            setWizardOpen(false);
            setBannerNotice(t('hwCreated'));
            reload();
            setSelectedId(created.id);
          }}
        />
      )}
    </div>
  );
}

function AssignmentProgressBoardView({
  classId,
  active,
  assignment,
  onBack,
  onChanged,
  onPendingConsent,
}: {
  classId: string;
  active: boolean;
  assignment: TeacherAssignment;
  onBack: () => void;
  onChanged: (notice?: string) => void;
  onPendingConsent?: (count: number) => void;
}) {
  const t = useT('classroom');
  const locale = useLocale();
  const { request, requestText } = useAppAccount();
  const action = useClassAction();
  const [board, setBoard] = useState<AssignmentProgressBoard>();
  const [busy, setBusy] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [errorKind, setErrorKind] = useState<'not_ready' | 'failed' | null>(null);
  const [revision, setRevision] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | AssignmentProgressStatus>('ALL');
  const [sortKey, setSortKey] = useState<BoardSortKey>('displayName');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState({
    title: assignment.title,
    instructions: assignment.instructions,
    dueAt: toDatetimeLocalValue(assignment.dueAt),
  });
  const [confirmEdit, setConfirmEdit] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const [boardGuard] = useState(createPaginatedGuard);

  const serverStatusFilter = statusFilter === 'ALL' ? undefined : statusFilter;

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision forces an explicit refresh.
  useEffect(() => {
    const { gen, signal } = boardGuard.reset();
    setBusy(true);
    setLoadingMore(false);
    setErrorKind(null);
    setLoadMoreFailed(false);
    void getAssignmentProgress(request, classId, assignment.id, {
      status: serverStatusFilter,
      signal,
    })
      .then(data => {
        if (boardGuard.isCurrent(gen, signal)) {
          setBoard(data);
          onPendingConsent?.(data.summary.pendingConsent);
        }
      })
      .catch(error => {
        if (boardGuard.isCurrent(gen, signal)) {
          setErrorKind(isRouteUnimplemented(error) ? 'not_ready' : 'failed');
        }
      })
      .finally(() => {
        if (boardGuard.isCurrent(gen, signal)) setBusy(false);
      });
    return () => boardGuard.invalidate();
  }, [boardGuard, request, classId, assignment.id, serverStatusFilter, revision, onPendingConsent]);

  const loadMoreStudents = useCallback(async () => {
    if (busy || !board?.nextCursor || loadingMore) return;
    const cursor = board.nextCursor;
    const { gen, signal } = boardGuard.beginLoadMore();
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const nextPage = await getAssignmentProgress(request, classId, assignment.id, {
        status: serverStatusFilter,
        cursor,
        signal,
      });
      if (!boardGuard.isCurrent(gen, signal)) return;
      setBoard(prev => {
        if (!prev) return nextPage;
        return {
          ...nextPage,
          students: mergeUniqueStudents(prev.students, nextPage.students),
        };
      });
      onPendingConsent?.(nextPage.summary.pendingConsent);
    } catch {
      if (!boardGuard.isCurrent(gen, signal)) return;
      setLoadMoreFailed(true);
    } finally {
      if (boardGuard.isCurrent(gen, signal)) setLoadingMore(false);
    }
  }, [busy, board?.nextCursor, loadingMore, boardGuard, request, classId, assignment.id, serverStatusFilter, onPendingConsent]);

  useEffect(() => {
    setEditDraft({
      title: assignment.title,
      instructions: assignment.instructions,
      dueAt: toDatetimeLocalValue(assignment.dueAt),
    });
  }, [assignment.title, assignment.instructions, assignment.dueAt]);

  const timeUnits = { minutes: t('hwMinShort'), seconds: t('hwSecShort') };

  const toggleSort = useCallback(
    (key: BoardSortKey) => {
      if (sortKey === key) setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
      else {
        setSortKey(key);
        setSortDir(key === 'displayName' ? 'asc' : 'desc');
      }
    },
    [sortKey],
  );

  const filteredRows = useMemo(() => {
    const list = board?.students ?? [];
    const subset = statusFilter === 'ALL' ? list : list.filter(row => row.status === statusFilter);
    return sortProgressRows(subset, sortKey, sortDir);
  }, [board, statusFilter, sortKey, sortDir]);

  const statusCounts = useMemo(() => {
    if (!board) {
      return {
        ALL: undefined,
        NOT_STARTED: undefined,
        IN_PROGRESS: undefined,
        DONE: undefined,
        DONE_LATE: undefined,
        LATE: undefined,
      };
    }
    return boardSummaryCounts(board.summary, {
      loadedCount: board.students.length,
      allRowsLoaded: statusFilter === 'ALL' && board.nextCursor === null,
    });
  }, [board, statusFilter]);

  const sortIcon = (key: BoardSortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={13} aria-hidden="true" />;
    return sortDir === 'asc' ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />;
  };

  const ariaSort = (key: BoardSortKey) => (sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');

  return (
    <section className="hw-board" data-testid="assignment-progress-board" aria-label={t('hwBoardTitle')}>
      <div className="hw-board-head class-panel">
        <div className="hw-board-head-top">
          <button type="button" className="teacher-back-link class-back" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            {t('hwBackToList')}
          </button>
          <div className="hw-board-actions">
              <button
                type="button"
                className="teacher-secondary hw-soon-btn"
                disabled={!active || assignment.status !== 'ACTIVE' || action.busy}
                onClick={() => {void action.run(async () => {
                  await nudgeClassAssignment(request, classId, assignment.id);
                  action.setNotice(t('hwNudgeAccepted'));
                });}}
              >
                <Bell size={15} aria-hidden="true" />
                <span>{t('hwNudge')}</span>
              </button>
              <button
                type="button"
                className="teacher-secondary hw-soon-btn"
                disabled={!active || action.busy}
                onClick={() => {void action.run(async () => {
                  const csv = await exportAssignmentCsv(requestText, classId, assignment.id);
                  const url = URL.createObjectURL(new Blob([csv.text], {type: 'text/csv;charset=utf-8'}));
                  const link = document.createElement('a');
                  link.href = url; link.download = csv.filename;
                  document.body.append(link); link.click(); link.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  action.setNotice(t('hwExported'));
                });}}
              >
                <Download size={15} aria-hidden="true" />
                <span>{t('hwExportCsv')}</span>
              </button>
            {active && assignment.status === 'ACTIVE' && (
              <>
                <button
                  type="button"
                  className="teacher-secondary"
                  onClick={() => setEditing(prev => !prev)}
                >
                  <Edit3 size={15} aria-hidden="true" />
                  {t('hwEditAssignment')}
                </button>
                <button
                  type="button"
                  className="class-danger"
                  onClick={() => setConfirmCancel(true)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {t('hwCancelAssignment')}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="hw-board-title-row">
          <div>
            <h2>{assignment.title}</h2>
            {assignment.instructions && <p className="hw-assignment-desc">{assignment.instructions}</p>}
            <div className="hw-assignment-meta">
              <span className="hw-meta-pill">{t('hwWordCount', { count: assignment.itemCount })}</span>
              <span className="hw-meta-pill">
                <CalendarClock size={13} aria-hidden="true" />
                {t('hwDueAt', { date: formatVietnamDateTime(assignment.dueAt, locale) })}
              </span>
              {board && board.summary.avgActiveSeconds > 0 && (
                <span className="hw-meta-pill">
                  <Clock3 size={13} aria-hidden="true" />
                  {t('hwAvgActiveTime')}: {formatActiveDuration(board.summary.avgActiveSeconds, timeUnits)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <ClassFeedback action={action} />

      {editing && (
        <form
          className="class-panel class-form"
          aria-label={t('hwEditAssignment')}
          onSubmit={event => {
            event.preventDefault();
            setConfirmEdit(true);
          }}
        >
          <h3>{t('hwEditAssignment')}</h3>
          <label>
            {t('hwTitleLabel')}
            <input
              name="title"
              required
              maxLength={120}
              value={editDraft.title}
              onChange={event => setEditDraft(prev => ({ ...prev, title: event.target.value }))}
            />
          </label>
          <label>
            {t('hwInstructionsLabel')}
            <textarea
              name="instructions"
              maxLength={500}
              rows={2}
              value={editDraft.instructions}
              onChange={event => setEditDraft(prev => ({ ...prev, instructions: event.target.value }))}
            />
          </label>
          <label>
            {t('hwDueAtLabel')}
            <input
              name="dueAt"
              type="datetime-local"
              required
              value={editDraft.dueAt}
              onChange={event => setEditDraft(prev => ({ ...prev, dueAt: event.target.value }))}
            />
          </label>
          <div className="class-actions">
            <button type="submit" className="teacher-primary" disabled={action.busy || !editDraft.title.trim() || !editDraft.dueAt}>
              {t('save')}
            </button>
            <button type="button" className="teacher-secondary" onClick={() => setEditing(false)}>
              {t('cancel')}
            </button>
          </div>
        </form>
      )}

      {board && board.summary.pendingConsent > 0 && (
        <div className="class-notice hw-consent-notice" role="status" data-testid="pending-consent-notice">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{t('pendingConsentNotice', { count: board.summary.pendingConsent })}</span>
        </div>
      )}

      {busy && !board && <p role="status">{t('hwLoading')}</p>}
      {errorKind && (
        <LearningError
          message={t(errorKind === 'not_ready' ? 'hwNotReady' : 'hwLoadFailed')}
          retry={() => setRevision(v => v + 1)}
        />
      )}

      {board && (
        <div className="hw-board-layout">
          <div className="hw-board-main class-panel">
            <div className="hw-board-filters">
              <fieldset className="hw-filter-group">
                <legend className="sr-only">{t('hwColStatus')}</legend>
                {(
                  [
                    ['ALL', 'hwFilterAll'],
                    ['NOT_STARTED', 'hwStatusNotStarted'],
                    ['IN_PROGRESS', 'hwStatusInProgress'],
                    ['DONE', 'hwStatusDone'],
                    ['DONE_LATE', 'hwStatusDoneLate'],
                    ['LATE', 'hwStatusLate'],
                  ] as const
                ).map(([key, labelKey]) => (
                  <button
                    key={key}
                    type="button"
                    className="hw-filter-chip"
                    aria-pressed={statusFilter === key}
                    onClick={() => setStatusFilter(key)}
                  >
                    <span>{t(labelKey)}</span>
                    {statusCounts[key] !== undefined && <span className="hw-chip-count">{statusCounts[key]}</span>}
                  </button>
                ))}
              </fieldset>
              <p className="class-muted hw-time-note">{t('hwTimeEstimateNote')}</p>
            </div>

            {!filteredRows.length ? (
              <p className="class-muted hw-empty-filter">{t('hwNoStudentsInFilter')}</p>
            ) : (
              <>
                <div className="hw-table-wrap">
                  <table className="hw-board-table">
                    <thead>
                      <tr>
                        <th scope="col" aria-sort={ariaSort('displayName')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('displayName')}>
                            {t('hwColAlias')} {sortIcon('displayName')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('status')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('status')}>
                            {t('hwColStatus')} {sortIcon('status')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('percent')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('percent')}>
                            {t('hwColPercent')} {sortIcon('percent')}
                          </button>
                        </th>
                        <th scope="col">{t('hwColDoneTotal')}</th>
                        <th scope="col" aria-sort={ariaSort('startedAt')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('startedAt')}>
                            {t('hwColStarted')} {sortIcon('startedAt')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('completedAt')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('completedAt')}>
                            {t('hwColCompleted')} {sortIcon('completedAt')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('activeSeconds')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('activeSeconds')}>
                            {t('hwColActiveTime')} {sortIcon('activeSeconds')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('accuracy')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('accuracy')}>
                            {t('hwColAccuracy')} {sortIcon('accuracy')}
                          </button>
                        </th>
                        <th scope="col" aria-sort={ariaSort('late')}>
                          <button type="button" className="hw-sort-btn" onClick={() => toggleSort('late')}>
                            {t('hwColLate')} {sortIcon('late')}
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map(row => (
                        <tr key={row.memberId}>
                          <td className="hw-cell-alias">
                            <span className="hw-mini-avatar" aria-hidden="true">
                              {row.displayName.slice(0, 1).toUpperCase()}
                            </span>
                            <span>{row.displayName}</span>
                          </td>
                          <td>
                            <span className="hw-status-badge" data-status={row.status}>
                              {t(statusLabelKey(row.status))}
                            </span>
                          </td>
                          <td>
                            <div className="hw-progress-inline">
                              <div
                                className="hw-progress-bar"
                                role="progressbar"
                                aria-valuenow={row.percent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`${row.displayName}: ${row.percent}%`}
                              >
                                <span style={{ width: `${row.percent}%` }} data-status={row.status} />
                              </div>
                              <span className="hw-progress-num">{row.percent}%</span>
                            </div>
                          </td>
                          <td>
                            {row.done}/{row.total}
                          </td>
                          <td>{formatVietnamDateTime(row.startedAt, locale)}</td>
                          <td>{formatVietnamDateTime(row.completedAt, locale)}</td>
                          <td>{formatActiveDuration(row.activeSeconds, timeUnits)}</td>
                          <td>{formatAccuracy(row.accuracy)}</td>
                          <td>
                            <span className="hw-late-pill" data-late={row.late ? 'true' : 'false'}>
                              {t(row.late ? 'hwLateYes' : 'hwLateNo')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="hw-board-cards" aria-label={t('hwBoardTitle')}>
                  {filteredRows.map(row => (
                    <li key={row.memberId} className="hw-board-card">
                      <div className="hw-board-card-head">
                        <div className="hw-cell-alias">
                          <span className="hw-mini-avatar" aria-hidden="true">
                            {row.displayName.slice(0, 1).toUpperCase()}
                          </span>
                          <strong>{row.displayName}</strong>
                        </div>
                        <span className="hw-status-badge" data-status={row.status}>
                          {t(statusLabelKey(row.status))}
                        </span>
                      </div>
                      <div className="hw-progress-inline">
                        <div
                          className="hw-progress-bar"
                          role="progressbar"
                          aria-valuenow={row.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${row.displayName}: ${row.percent}%`}
                        >
                          <span style={{ width: `${row.percent}%` }} data-status={row.status} />
                        </div>
                        <strong className="hw-progress-num">{row.percent}%</strong>
                        <span className="class-muted">
                          ({row.done}/{row.total})
                        </span>
                      </div>
                      <dl className="hw-card-metrics">
                        <div>
                          <dt>{t('hwColStarted')}</dt>
                          <dd>{formatVietnamDateTime(row.startedAt, locale)}</dd>
                        </div>
                        <div>
                          <dt>{t('hwColCompleted')}</dt>
                          <dd>{formatVietnamDateTime(row.completedAt, locale)}</dd>
                        </div>
                        <div>
                          <dt>{t('hwColActiveTime')}</dt>
                          <dd>{formatActiveDuration(row.activeSeconds, timeUnits)}</dd>
                        </div>
                        <div>
                          <dt>{t('hwColAccuracy')}</dt>
                          <dd>{formatAccuracy(row.accuracy)}</dd>
                        </div>
                        <div>
                          <dt>{t('hwColLate')}</dt>
                          <dd>
                            <span className="hw-late-pill" data-late={row.late ? 'true' : 'false'}>
                              {t(row.late ? 'hwLateYes' : 'hwLateNo')}
                            </span>
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {!busy && board.nextCursor && (
              <div className="class-actions hw-load-more-row">
                <button
                  type="button"
                  className="teacher-secondary"
                  data-testid="hw-board-load-more"
                  disabled={loadingMore}
                  onClick={() => {
                    void loadMoreStudents();
                  }}
                >
                  {t(loadingMore ? 'hwLoadingMore' : 'hwLoadMore')}
                </button>
                {loadMoreFailed && <span className="class-error" role="alert">{t('hwLoadFailed')}</span>}
              </div>
            )}
          </div>

          <aside className="hw-hard-words class-panel" aria-labelledby="hw-hard-words-title">
            <h3 id="hw-hard-words-title">{t('hwHardWordsTitle')}</h3>
            {board.hardWords.visible && board.hardWords.items.length > 0 ? (
              <ul className="hw-hard-word-list">
                {board.hardWords.items.map(word => (
                  <li key={word.refId} className="hw-hard-word-chip">
                    <strong>{word.title}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="class-muted">{t('hwHardWordsEmpty')}</p>
            )}
          </aside>
        </div>
      )}

      {confirmEdit && (
        <ConfirmDialog
          title={t('hwEditAssignment')}
          subject={editDraft.title}
          description={t('hwEditConfirm')}
          confirmLabel={t('save')}
          cancelLabel={t('cancel')}
          closeLabel={t('cancel')}
          busyLabel={t('saving')}
          busy={action.busy}
          error={action.error}
          close={() => setConfirmEdit(false)}
          confirm={event => {
            event.preventDefault();
            void action.run(async () => {
              await updateClassAssignment(request, classId, assignment.id, {
                title: editDraft.title.trim(),
                instructions: editDraft.instructions.trim(),
                dueAt: new Date(editDraft.dueAt).toISOString(),
              });
              setConfirmEdit(false);
              setEditing(false);
              action.setNotice(t('hwUpdatedNotice'));
              onChanged(t('hwUpdatedNotice'));
            });
          }}
        />
      )}

      {confirmCancel && (
        <ConfirmDialog
          title={t('hwCancelAssignment')}
          subject={assignment.title}
          description={t('hwCancelConfirm')}
          confirmLabel={t('hwCancelAssignment')}
          cancelLabel={t('cancel')}
          closeLabel={t('cancel')}
          busyLabel={t('saving')}
          busy={action.busy}
          error={action.error}
          tone="destructive"
          close={() => setConfirmCancel(false)}
          confirm={event => {
            event.preventDefault();
            void action.run(async () => {
              await cancelClassAssignment(request, classId, assignment.id);
              setConfirmCancel(false);
              onChanged(t('hwCancelledNotice'));
              onBack();
            });
          }}
        />
      )}
    </section>
  );
}

type OwnedCollectionOption = { id: string; name: string; total: number; avatar?: string; thumbnail?: string };

function CreateAssignmentWizard({
  classId,
  onClose,
  onCreated,
}: {
  classId: string;
  onClose: () => void;
  onCreated: (assignment: TeacherAssignment) => void;
}) {
  const t = useT('classroom');
  const locale = useLocale();
  const { request } = useAppAccount();
  const action = useClassAction();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [kind, setKind] = useState<'TOPIC' | 'COLLECTION'>('TOPIC');
  const [topicGroups, setTopicGroups] = useState<TopicGroup[]>([]);
  const [collections, setCollections] = useState<OwnedCollectionOption[]>([]);
  const [sourcesBusy, setSourcesBusy] = useState(true);

  const [selectedParentKey, setSelectedParentKey] = useState<string>('');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('');
  const [useRange, setUseRange] = useState(false);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeCount, setRangeCount] = useState(10);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('');

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [openAt, setOpenAt] = useState(defaultOpenLocal);
  const [dueAt, setDueAt] = useState(defaultDueLocal);
  const [notifyStudents, setNotifyStudents] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setSourcesBusy(true);
    void Promise.all([
      loadCategoryTreeCached(request, { signal: controller.signal }).catch(() => undefined),
      request('/api/v1/learning/topics?page=1&search=', decodeTopicPage, { signal: controller.signal }).catch(() => undefined),
      request('/api/v1/collection-teaching/owned?page=1', decodeCollections, { signal: controller.signal }).catch(() => undefined),
    ])
      .then(([categoryNodes, topicPage, owned]) => {
        if (controller.signal.aborted) return;
        const topicMeta = new Map<string, { imagePath: string | undefined; learnerCount: number; enrolled: boolean }>();
        for (const item of topicPage?.items ?? []) {
          topicMeta.set(item.id, { imagePath: item.imagePath, learnerCount: item.learnerCount, enrolled: item.enrolled });
        }
        const groups = categoryNodes?.some(node => Boolean(node.parentId))
          ? buildCategoryTree(categoryNodes, undefined, topicMeta)
          : topicPage?.items.length
            ? groupTopicsByParent(topicPage.items)
            : [];
        setTopicGroups(groups);
        if (groups.length) {
          setSelectedParentKey(groups[0].key);
          const first = groups[0].items[0]?.topic;
          if (first) {
            setSelectedTopicId(first.id);
            setRangeCount(Math.min(MAX_ASSIGNMENT_ITEMS, Math.max(1, first.wordCount || 8)));
          }
        }
        const ownedList = (owned?.items ?? []).map(item => ({
          id: item.id,
          name: item.name,
          total: item.total,
          avatar: item.avatar,
          thumbnail: item.thumbnail,
        }));
        setCollections(ownedList);
        if (ownedList.length) setSelectedCollectionId(ownedList[0].id);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourcesBusy(false);
      });
    return () => controller.abort();
  }, [request]);

  const activeGroup = useMemo(
    () => topicGroups.find(group => group.key === selectedParentKey) ?? topicGroups[0],
    [topicGroups, selectedParentKey],
  );

  const selectedTopic = useMemo(
    () => topicGroups.flatMap(group => group.items).find(card => card.topic.id === selectedTopicId)?.topic,
    [topicGroups, selectedTopicId],
  );

  const selectedCollection = useMemo(
    () => collections.find(item => item.id === selectedCollectionId),
    [collections, selectedCollectionId],
  );

  const snapshotCount = useMemo(() => {
    if (kind === 'COLLECTION') return selectedCollection?.total ?? 0;
    const total = selectedTopic?.wordCount ?? 0;
    if (!useRange) return total;
    const offset = Math.max(0, rangeStart - 1);
    const available = Math.max(0, total - offset);
    return Math.min(available, Math.max(1, rangeCount));
  }, [kind, selectedCollection, selectedTopic, useRange, rangeStart, rangeCount]);

  const snapshotTooLarge = snapshotCount > MAX_ASSIGNMENT_ITEMS;

  const datesValid = useMemo(() => {
    const openMs = Date.parse(openAt);
    const dueMs = Date.parse(dueAt);
    if (!Number.isFinite(openMs) || !Number.isFinite(dueMs)) return false;
    const oneYearAhead = Date.now() + 366 * 24 * 3600 * 1000;
    return openMs <= dueMs && dueMs <= oneYearAhead;
  }, [openAt, dueAt]);

  const step1Valid =
    (kind === 'TOPIC' ? Boolean(selectedTopic) : Boolean(selectedCollection)) &&
    snapshotCount > 0 &&
    !snapshotTooLarge;

  const step2Valid = title.trim().length > 0 && title.trim().length <= 120 && datesValid;

  const goToStep2 = () => {
    if (!title.trim()) {
      setTitle(kind === 'TOPIC' ? (selectedTopic?.name ?? '') : (selectedCollection?.name ?? ''));
    }
    setStep(2);
  };

  const submitAssignment = () => {
    if (!step1Valid || !step2Valid) return;
    const payload: AssignmentCreateInput =
      kind === 'TOPIC' && selectedTopic
        ? {
            kind: 'TOPIC',
            source: useRange
              ? { topicId: selectedTopic.id, offset: Math.max(0, rangeStart - 1), limit: Math.min(MAX_ASSIGNMENT_ITEMS, Math.max(1, rangeCount)) }
              : { topicId: selectedTopic.id, offset: 0, limit: Math.min(MAX_ASSIGNMENT_ITEMS, Math.max(1, selectedTopic.wordCount)) },
            title: title.trim(),
            ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
            openAt: new Date(openAt).toISOString(),
            dueAt: new Date(dueAt).toISOString(),
            requirements: { cameraRequired: false },
            notifyStudents,
          }
        : {
            kind: 'COLLECTION',
            source: { collectionId: selectedCollectionId },
            title: title.trim(),
            ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
            openAt: new Date(openAt).toISOString(),
            dueAt: new Date(dueAt).toISOString(),
            requirements: { cameraRequired: false },
            notifyStudents,
          };

    void action.run(async () => {
      const result = await createClassAssignment(request, classId, payload);
      onCreated(result.assignment);
    });
  };

  return (
    <ModalDialog
      open
      canClose={!action.busy}
      onClose={onClose}
      ariaLabel={t('hwWizardTitle')}
      panelClassName="hw-wizard-panel"
      testId="hw-create-wizard"
    >
      <div className="hw-wizard">
        <header className="hw-wizard-head">
          <div>
            <h2>{t('hwWizardTitle')}</h2>
            <ol className="hw-wizard-steps" aria-label={t('hwWizardTitle')}>
              <li aria-current={step === 1 ? 'step' : undefined} data-done={step > 1 ? 'true' : undefined}>
                <span>{step > 1 ? <Check size={12} aria-hidden="true" /> : '1'}</span>
                {t('hwStep1')}
              </li>
              <li aria-current={step === 2 ? 'step' : undefined} data-done={step > 2 ? 'true' : undefined}>
                <span>{step > 2 ? <Check size={12} aria-hidden="true" /> : '2'}</span>
                {t('hwStep2')}
              </li>
              <li aria-current={step === 3 ? 'step' : undefined}>
                <span>3</span>
                {t('hwStep3')}
              </li>
            </ol>
          </div>
          <button type="button" className="teacher-secondary hw-icon-btn" onClick={onClose} disabled={action.busy} aria-label={t('cancel')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <ClassFeedback action={action} />

        {step === 1 && (
          <div className="hw-wizard-body" data-testid="hw-wizard-step-1">
            <fieldset className="hw-source-toggle">
              <legend className="sr-only">{t('hwStep1')}</legend>
              <button
                type="button"
                className="hw-source-btn"
                aria-pressed={kind === 'TOPIC'}
                onClick={() => setKind('TOPIC')}
              >
                <Layers size={16} aria-hidden="true" />
                {t('hwSourceTopic')}
              </button>
              <button
                type="button"
                className="hw-source-btn"
                aria-pressed={kind === 'COLLECTION'}
                onClick={() => setKind('COLLECTION')}
              >
                <FolderOpen size={16} aria-hidden="true" />
                {t('hwSourceCollection')}
              </button>
            </fieldset>

            {sourcesBusy && <p role="status">{t('hwLoading')}</p>}

            {!sourcesBusy && kind === 'TOPIC' && (
              !topicGroups.length ? (
                <p className="class-muted">{t('hwNoTopics')}</p>
              ) : (
                <div className="hw-topic-picker">
                  <fieldset className="hw-parent-strip">
                    <legend className="sr-only">{t('hwParentTopic')}</legend>
                    {topicGroups.map(group => (
                      <button
                        key={group.key}
                        type="button"
                        className="hw-filter-chip"
                        aria-pressed={activeGroup?.key === group.key}
                        onClick={() => {
                          setSelectedParentKey(group.key);
                          const first = group.items[0]?.topic;
                          if (first) {
                            setSelectedTopicId(first.id);
                            setTitle(first.name);
                            setRangeStart(1);
                            setRangeCount(Math.min(MAX_ASSIGNMENT_ITEMS, Math.max(1, first.wordCount)));
                          }
                        }}
                      >
                        <span>{group.label}</span>
                        <span className="hw-chip-count">{group.items.length}</span>
                      </button>
                    ))}
                  </fieldset>

                  <fieldset className="hw-subtopic-grid">
                    <legend className="sr-only">{t('hwSubtopicPick')}</legend>
                    {(activeGroup?.items ?? []).map(card => {
                      const checked = selectedTopicId === card.topic.id;
                      return (
                        <button
                          key={card.topic.id}
                          type="button"
                          aria-pressed={checked}
                          className="hw-subtopic-card"
                          onClick={() => {
                            setSelectedTopicId(card.topic.id);
                            setTitle(card.topic.name);
                            setRangeStart(1);
                            setRangeCount(Math.min(MAX_ASSIGNMENT_ITEMS, Math.max(1, card.topic.wordCount)));
                          }}
                        >
                          <span className="hw-subtopic-avatar" aria-hidden="true">
                            {card.topic.imagePath ? (
                              // biome-ignore lint/performance/noImgElement: Managed media avatar decoded by learning-hub.
                              <img src={card.topic.imagePath} alt="" loading="lazy" />
                            ) : (
                              topicInitials(card.topic.name)
                            )}
                          </span>
                          <span className="hw-subtopic-info">
                            <strong>{card.topic.name}</strong>
                            <small>{t('hwWordCount', { count: card.topic.wordCount })}</small>
                          </span>
                        </button>
                      );
                    })}
                  </fieldset>

                  {selectedTopic && (
                    <fieldset className="hw-range-box">
                      <legend>{t('hwWordRange')}</legend>
                      <div className="hw-range-radios">
                        <label>
                          <input type="radio" name="hw-range-mode" checked={!useRange} onChange={() => setUseRange(false)} />
                          <span>{t('hwRangeAll', { count: selectedTopic.wordCount })}</span>
                        </label>
                        <label>
                          <input type="radio" name="hw-range-mode" checked={useRange} onChange={() => setUseRange(true)} />
                          <span>{t('hwRangeCustom')}</span>
                        </label>
                      </div>
                      {useRange && (
                        <div className="hw-range-inputs">
                          <label>
                            {t('hwRangeStart')}
                            <input
                              type="number"
                              className="hw-range-field"
                              min={1}
                              max={Math.max(1, selectedTopic.wordCount)}
                              value={rangeStart}
                              onChange={event => setRangeStart(Math.max(1, Number(event.target.value) || 1))}
                            />
                          </label>
                          <label>
                            {t('hwRangeCount')}
                            <input
                              type="number"
                              className="hw-range-field"
                              min={1}
                              max={MAX_ASSIGNMENT_ITEMS}
                              value={rangeCount}
                              onChange={event => setRangeCount(Math.max(1, Number(event.target.value) || 1))}
                            />
                          </label>
                        </div>
                      )}
                    </fieldset>
                  )}
                </div>
              )
            )}

            {!sourcesBusy && kind === 'COLLECTION' && (
              !collections.length ? (
                <p className="class-muted">{t('hwNoCollections')}</p>
              ) : (
                <fieldset className="hw-subtopic-grid">
                  <legend className="sr-only">{t('hwSourceCollection')}</legend>
                  {collections.map(col => {
                    const checked = selectedCollectionId === col.id;
                    const img = col.thumbnail || col.avatar;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        aria-pressed={checked}
                        className="hw-subtopic-card"
                        onClick={() => {
                          setSelectedCollectionId(col.id);
                          setTitle(col.name);
                        }}
                      >
                        <span className="hw-subtopic-avatar" aria-hidden="true">
                          {img ? (
                            // biome-ignore lint/performance/noImgElement: Managed collection thumbnail validated by decoder.
                            <img src={img} alt="" loading="lazy" />
                          ) : (
                            topicInitials(col.name)
                          )}
                        </span>
                        <span className="hw-subtopic-info">
                          <strong>{col.name}</strong>
                          <small>{t('hwWordCount', { count: col.total })}</small>
                        </span>
                      </button>
                    );
                  })}
                </fieldset>
              )
            )}

            {snapshotTooLarge && (
              <p className="class-error" role="alert">
                {t('hwTooManyItems')}
              </p>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="hw-wizard-body class-form" data-testid="hw-wizard-step-2">
            <label>
              {t('hwTitleLabel')}
              <input
                name="hwTitle"
                required
                maxLength={120}
                value={title}
                onChange={event => setTitle(event.target.value)}
              />
            </label>
            <label>
              {t('hwInstructionsLabel')}
              <textarea
                name="hwInstructions"
                maxLength={500}
                rows={3}
                value={instructions}
                onChange={event => setInstructions(event.target.value)}
              />
            </label>
            <div className="hw-date-grid">
              <label>
                {t('hwOpenAtLabel')}
                <input
                  name="hwOpenAt"
                  type="datetime-local"
                  required
                  value={openAt}
                  onChange={event => setOpenAt(event.target.value)}
                />
              </label>
              <label>
                {t('hwDueAtLabel')}
                <input
                  name="hwDueAt"
                  type="datetime-local"
                  required
                  value={dueAt}
                  onChange={event => setDueAt(event.target.value)}
                />
              </label>
            </div>
            {!datesValid && (
              <p className="class-error" role="alert">
                {t('hwInvalidDates')}
              </p>
            )}
            <label className="class-checkbox">
              <input
                type="checkbox"
                checked={notifyStudents}
                onChange={event => setNotifyStudents(event.target.checked)}
              />
              <span>{t('hwNotifyLabel')}</span>
            </label>
            <p className="class-muted">{t('hwCameraOffNote')}</p>
          </div>
        )}

        {step === 3 && (
          <div className="hw-wizard-body" data-testid="hw-wizard-step-3">
            <dl className="hw-review-summary">
              <div>
                <dt>{t('hwStep1')}</dt>
                <dd>
                  {t(kind === 'TOPIC' ? 'hwSourceTopic' : 'hwSourceCollection')}:{' '}
                  <strong>{kind === 'TOPIC' ? selectedTopic?.name : selectedCollection?.name}</strong>
                </dd>
              </div>
              <div>
                <dt>{t('hwSnapshotLabel')}</dt>
                <dd>
                  <strong>{t('hwSnapshotValue', { count: snapshotCount })}</strong>
                </dd>
              </div>
              <div>
                <dt>{t('hwTitleLabel')}</dt>
                <dd>{title.trim()}</dd>
              </div>
              {instructions.trim() && (
                <div>
                  <dt>{t('hwInstructionsLabel')}</dt>
                  <dd>{instructions.trim()}</dd>
                </div>
              )}
              <div>
                <dt>{t('hwOpenAtLabel')}</dt>
                <dd>{formatVietnamDateTime(new Date(openAt).toISOString(), locale)}</dd>
              </div>
              <div>
                <dt>{t('hwDueAtLabel')}</dt>
                <dd>{formatVietnamDateTime(new Date(dueAt).toISOString(), locale)}</dd>
              </div>
              <div>
                <dt>{t('hwNotifyLabel')}</dt>
                <dd>{t(notifyStudents ? 'hwLateYes' : 'hwLateNo')}</dd>
              </div>
            </dl>
            <p className="class-muted">{t('hwCameraOffNote')}</p>
          </div>
        )}

        <footer className="hw-wizard-foot">
          {step > 1 ? (
            <button type="button" className="teacher-secondary" disabled={action.busy} onClick={() => setStep(prev => (prev === 3 ? 2 : 1))}>
              <ArrowLeft size={15} aria-hidden="true" />
              {t('hwPrevStep')}
            </button>
          ) : (
            <button type="button" className="teacher-secondary" disabled={action.busy} onClick={onClose}>
              {t('cancel')}
            </button>
          )}
          {step === 1 && (
            <button type="button" className="teacher-primary" disabled={!step1Valid} onClick={goToStep2}>
              {t('hwNextStep')}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          {step === 2 && (
            <button type="button" className="teacher-primary" disabled={!step2Valid} onClick={() => setStep(3)}>
              {t('hwNextStep')}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              className="teacher-primary"
              data-testid="hw-confirm-create"
              disabled={action.busy || !step1Valid || !step2Valid}
              onClick={submitAssignment}
            >
              {t(action.busy ? 'saving' : 'hwConfirmAssign')}
            </button>
          )}
        </footer>
      </div>
    </ModalDialog>
  );
}
