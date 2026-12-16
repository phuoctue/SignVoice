'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { ArrowRight, BookOpen, CalendarClock, CheckCircle2, Clock3, Play, RefreshCw, X } from 'lucide-react';
import { useT } from '../lib/i18n/client';
import { useAppAccount } from './app-session-guard';
import { AppLink } from './app-link';
import { ModalDialog } from '../app/(app)/app/tu-dien/library-controls';
import { LearningError } from '../app/(app)/app/tu-dien/learn-controls';
import {
  assignmentPracticeHref,
  filterStudentAssignments,
  formatActiveDuration,
  formatVietnamDateTime,
  getStudentAssignmentDetail,
  listMyAssignments,
  studentAssignmentBucket,
  type AssignmentItemState,
  type AssignmentProgressStatus,
  type StudentAssignmentBucket,
  type StudentAssignmentDetail,
  type StudentAssignmentSummary,
} from '../lib/homework';

function statusKey(status: AssignmentProgressStatus) {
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

function itemStateKey(state: AssignmentItemState) {
  switch (state) {
    case 'DONE':
      return 'hwStudentItemDone' as const;
    case 'NEEDS_REVIEW':
      return 'hwStudentItemReview' as const;
    case 'UNAVAILABLE':
      return 'hwStudentItemUnavailable' as const;
    default:
      return 'hwStudentItemTodo' as const;
  }
}

export function StudentClassHomework({ classId }: { classId: string }) {
  const t = useT('classroom');
  const locale = useLocale();
  const { request } = useAppAccount();
  const [items, setItems] = useState<StudentAssignmentSummary[]>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [bucket, setBucket] = useState<StudentAssignmentBucket>('ALL');
  const [selectedId, setSelectedId] = useState<string>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly refreshes class assignments.
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    void listMyAssignments(request, { classId, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setItems(result.items.filter(item => !item.classId || item.classId === classId));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [request, classId, revision]);

  const counts = useMemo(() => {
    const list = items ?? [];
    return {
      ALL: list.length,
      TODO: list.filter(item => studentAssignmentBucket(item.my.status) === 'TODO').length,
      OVERDUE: list.filter(item => studentAssignmentBucket(item.my.status) === 'OVERDUE').length,
      DONE: list.filter(item => studentAssignmentBucket(item.my.status) === 'DONE').length,
    };
  }, [items]);

  const visible = useMemo(() => (items ? filterStudentAssignments(items, bucket) : []), [items, bucket]);
  const timeUnits = { minutes: t('hwMinShort'), seconds: t('hwSecShort') };

  return (
    <section className="hw-student-section" aria-label={t('hwStudentSection')} data-testid={`student-homework-${classId}`}>
      <div className="hw-student-head">
        <h3>
          <BookOpen size={17} aria-hidden="true" />
          <span>{t('hwStudentSection')}</span>
        </h3>
        <fieldset className="hw-filter-group hw-student-filters">
          <legend className="sr-only">{t('hwStudentSection')}</legend>
          {(
            [
              ['ALL', 'hwFilterAll'],
              ['TODO', 'hwStudentTodo'],
              ['OVERDUE', 'hwStudentOverdue'],
              ['DONE', 'hwStudentDone'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              className="hw-filter-chip"
              aria-pressed={bucket === key}
              onClick={() => setBucket(key)}
            >
              <span>{t(labelKey)}</span>
              <span className="hw-chip-count">{counts[key]}</span>
            </button>
          ))}
        </fieldset>
      </div>

      {busy && !items && <p role="status">{t('hwLoading')}</p>}
      {failed && <LearningError message={t('hwLoadFailed')} retry={() => setRevision(v => v + 1)} />}

      {!busy && !failed && items && !visible.length && <p className="class-muted">{t('hwStudentEmpty')}</p>}

      {visible.length > 0 && (
        <ul className="hw-student-list">
          {visible.map(item => (
            <li key={item.id} className="hw-student-card" data-status={item.my.status}>
              <div className="hw-student-card-body">
                <div className="hw-assignment-meta">
                  <span className="hw-status-badge" data-status={item.my.status}>
                    {t(statusKey(item.my.status))}
                  </span>
                  <span className="hw-meta-pill">{t('hwWordCount', { count: item.my.total })}</span>
                  {item.my.activeSeconds > 0 && (
                    <span className="hw-meta-pill">
                      <Clock3 size={12} aria-hidden="true" />
                      {formatActiveDuration(item.my.activeSeconds, timeUnits)}
                    </span>
                  )}
                </div>
                <h4>{item.title}</h4>
                <p className="hw-assignment-due">
                  <CalendarClock size={14} aria-hidden="true" />
                  <span>{t('hwDueAt', { date: formatVietnamDateTime(item.dueAt, locale) })}</span>
                </p>
                <div className="hw-progress-inline">
                  <div
                    className="hw-progress-bar"
                    role="progressbar"
                    aria-valuenow={item.my.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${item.title}: ${item.my.percent}%`}
                  >
                    <span style={{ width: `${item.my.percent}%` }} data-status={item.my.status} />
                  </div>
                  <strong className="hw-progress-num">{item.my.percent}%</strong>
                  <span className="class-muted">
                    ({item.my.done}/{item.my.total})
                  </span>
                </div>
              </div>
              <div className="hw-student-card-actions">
                <AppLink
                  className="teacher-primary"
                  href={assignmentPracticeHref(item)}
                  data-testid={`student-hw-practice-${item.id}`}
                >
                  <Play size={15} aria-hidden="true" />
                  {t('hwStudentDoHomework')}
                </AppLink>
                <button
                  type="button"
                  className="teacher-secondary"
                  data-testid={`student-hw-detail-${item.id}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  {t('hwStudentViewDetail')}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {selectedId && (
        <StudentAssignmentDetailModal
          classId={classId}
          assignmentId={selectedId}
          onClose={() => setSelectedId(undefined)}
        />
      )}
    </section>
  );
}

function StudentAssignmentDetailModal({
  classId,
  assignmentId,
  onClose,
}: {
  classId: string;
  assignmentId: string;
  onClose: () => void;
}) {
  const t = useT('classroom');
  const locale = useLocale();
  const { request } = useAppAccount();
  const [detail, setDetail] = useState<StudentAssignmentDetail>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision reloads detail on retry.
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    void getStudentAssignmentDetail(request, classId, assignmentId, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setDetail(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [request, classId, assignmentId, revision]);

  const timeUnits = { minutes: t('hwMinShort'), seconds: t('hwSecShort') };

  return (
    <ModalDialog
      open
      onClose={onClose}
      ariaLabel={detail?.title ?? t('hwStudentViewDetail')}
      panelClassName="hw-drawer-panel"
      testId="student-assignment-detail"
    >
      <div className="hw-drawer">
        <header className="hw-drawer-head">
          <div>
            <h2>{detail?.title ?? t('hwStudentViewDetail')}</h2>
            {detail && (
              <p className="class-muted">
                {t('hwDueAt', { date: formatVietnamDateTime(detail.dueAt, locale) })}
                {detail.my.activeSeconds > 0
                  ? ` · ${t('hwColActiveTime')}: ${formatActiveDuration(detail.my.activeSeconds, timeUnits)}`
                  : ''}
              </p>
            )}
          </div>
          <button type="button" className="teacher-secondary hw-icon-btn" onClick={onClose} aria-label={t('hwCloseDetail')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="hw-drawer-body">
          {busy && <p role="status">{t('hwLoading')}</p>}
          {failed && <LearningError message={t('hwLoadFailed')} retry={() => setRevision(v => v + 1)} />}
          {detail && (
            <>
              {detail.instructions && <p className="hw-assignment-desc">{detail.instructions}</p>}
              <div className="hw-student-detail-summary">
                <div className="hw-progress-inline">
                  <span className="hw-status-badge" data-status={detail.my.status}>
                    {t(statusKey(detail.my.status))}
                  </span>
                  <div
                    className="hw-progress-bar"
                    role="progressbar"
                    aria-valuenow={detail.my.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${detail.title}: ${detail.my.percent}%`}
                  >
                    <span style={{ width: `${detail.my.percent}%` }} data-status={detail.my.status} />
                  </div>
                  <strong className="hw-progress-num">{detail.my.percent}%</strong>
                  <span className="class-muted">
                    ({detail.my.done}/{detail.my.total})
                  </span>
                </div>
                <AppLink
                  className="teacher-primary"
                  href={assignmentPracticeHref(detail)}
                  data-testid="student-detail-practice-btn"
                >
                  <Play size={16} aria-hidden="true" />
                  {t('hwStudentDoHomework')}
                </AppLink>
              </div>

              <h3 className="hw-items-heading">{t('hwStudentItemsTitle')}</h3>
              <ul className="hw-item-list">
                {detail.items.map(item => (
                  <li key={`${item.kind}:${item.refId}`} className="hw-item-row" data-state={item.state}>
                    <div className="hw-item-title">
                      {item.state === 'DONE' ? (
                        <CheckCircle2 size={16} className="hw-item-icon-done" aria-hidden="true" />
                      ) : item.state === 'NEEDS_REVIEW' ? (
                        <RefreshCw size={15} className="hw-item-icon-review" aria-hidden="true" />
                      ) : (
                        <BookOpen size={15} aria-hidden="true" />
                      )}
                      <strong>{item.title}</strong>
                    </div>
                    <div className="hw-item-end">
                      <span className="hw-item-state" data-state={item.state}>
                        {t(itemStateKey(item.state))}
                      </span>
                      {item.state !== 'UNAVAILABLE' && (
                        <AppLink className="teacher-secondary hw-item-link" href={assignmentPracticeHref(detail, item)}>
                          {t('hwStudentLearnItem')}
                          <ArrowRight size={14} aria-hidden="true" />
                        </AppLink>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
