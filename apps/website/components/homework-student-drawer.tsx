'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { BookOpen, Clock3, Target, X } from 'lucide-react';
import { useT } from '../lib/i18n/client';
import { useAppAccount } from './app-session-guard';
import { ModalDialog } from '../app/(app)/app/tu-dien/library-controls';
import { LearningError } from '../app/(app)/app/tu-dien/learn-controls';
import {
  formatAccuracy,
  formatActiveDuration,
  formatVietnamDateTime,
  getMemberAssignments,
  isRouteUnimplemented,
  type AssignmentProgressStatus,
  type MemberAssignmentRow,
} from '../lib/homework';
import type { ClassMember } from '../lib/classroom';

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

export function StudentProgressDrawer({
  classId,
  member,
  onSummaryLoaded,
  onClose,
}: {
  classId: string;
  member: ClassMember;
  onSummaryLoaded?: (memberId: string, summary: { done: number; total: number }) => void;
  onClose: () => void;
}) {
  const t = useT('classroom');
  const locale = useLocale();
  const { request } = useAppAccount();
  const [items, setItems] = useState<MemberAssignmentRow[]>();
  const [busy, setBusy] = useState(true);
  const [errorKind, setErrorKind] = useState<'not_ready' | 'failed' | null>(null);
  const [revision, setRevision] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision triggers an explicit retry reload.
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setErrorKind(null);
    void getMemberAssignments(request, classId, member.memberId, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setItems(result.items);
          const done = result.items.filter(item => item.status === 'DONE' || item.status === 'DONE_LATE').length;
          onSummaryLoaded?.(member.memberId, { done, total: result.items.length });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setErrorKind(isRouteUnimplemented(error) ? 'not_ready' : 'failed');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [request, classId, member.memberId, revision, onSummaryLoaded]);

  const timeUnits = { minutes: t('hwMinShort'), seconds: t('hwSecShort') };
  const doneCount = items?.filter(item => item.status === 'DONE' || item.status === 'DONE_LATE').length ?? 0;
  const totalCount = items?.length ?? 0;
  const latestCompletion = items
    ?.map(item => item.completedAt)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];

  return (
    <ModalDialog
      open
      onClose={onClose}
      ariaLabel={t('hwDrawerTitle', { name: member.displayName })}
      panelClassName="hw-drawer-panel"
      testId="student-progress-drawer"
    >
      <div className="hw-drawer">
        <header className="hw-drawer-head">
          <div className="hw-drawer-identity">
            <span className="class-avatar" aria-hidden="true">
              {member.displayName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <h2>{t('hwDrawerTitle', { name: member.displayName })}</h2>
              {items && (
                <p className="class-muted">
                  {t('hwMemberProgress', { done: doneCount, total: totalCount })}
                  {latestCompletion ? ` · ${t('hwLatestComplete', { date: formatVietnamDateTime(latestCompletion, locale) })}` : ''}
                </p>
              )}
            </div>
          </div>
          <button type="button" className="teacher-secondary hw-icon-btn" onClick={onClose} aria-label={t('hwDrawerClose')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="hw-drawer-body">
          {busy && <p role="status">{t('hwLoading')}</p>}
          {errorKind && (
            <LearningError
              message={t(errorKind === 'not_ready' ? 'hwNotReady' : 'hwLoadFailed')}
              retry={() => setRevision(v => v + 1)}
            />
          )}
          {!busy && !errorKind && items && !items.length && (
            <div className="class-empty class-empty-small">
              <BookOpen size={32} aria-hidden="true" />
              <p>{t('hwDrawerEmpty')}</p>
            </div>
          )}
          {!busy && !errorKind && items && items.length > 0 && (
            <ul className="hw-drawer-list">
              {items.map(row => (
                <li key={row.assignmentId} className="hw-drawer-card">
                  <div className="hw-drawer-card-top">
                    <h3>{row.title}</h3>
                    <span className="hw-status-badge" data-status={row.status}>
                      {t(statusKey(row.status))}
                    </span>
                  </div>
                  <p className="class-muted">{t('hwDueAt', { date: formatVietnamDateTime(row.dueAt, locale) })}</p>
                  <div className="hw-progress-inline">
                    <div
                      className="hw-progress-bar"
                      role="progressbar"
                      aria-valuenow={row.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${row.title}: ${row.percent}%`}
                    >
                      <span style={{ width: `${row.percent}%` }} data-status={row.status} />
                    </div>
                    <strong className="hw-progress-num">{row.percent}%</strong>
                    <span className="class-muted">
                      ({row.done}/{row.total})
                    </span>
                  </div>
                  <dl className="hw-drawer-metrics">
                    <div>
                      <dt>
                        <Clock3 size={13} aria-hidden="true" /> {t('hwColActiveTime')}
                      </dt>
                      <dd>{formatActiveDuration(row.activeSeconds, timeUnits)}</dd>
                    </div>
                    <div>
                      <dt>
                        <Target size={13} aria-hidden="true" /> {t('hwColAccuracy')}
                      </dt>
                      <dd>{formatAccuracy(row.accuracy)}</dd>
                    </div>
                    <div>
                      <dt>{t('hwColCompleted')}</dt>
                      <dd>{formatVietnamDateTime(row.completedAt, locale)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
