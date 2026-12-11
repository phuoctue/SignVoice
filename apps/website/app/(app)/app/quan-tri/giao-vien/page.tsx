"use client";

import {useEffect, useState} from 'react';
import {useLocale} from 'next-intl';
import {useT} from '../../../../../lib/i18n/client';
import {useAppAccount} from '../../../../../components/app-session-guard';
import {Button} from '../../../../../components/ui-app/button';
import {ApiError} from '../../../../../lib/app-session';
import {decodeTeacherApplication, decodeTeacherPage, teacherReviewActions, type TeacherApplication, type TeacherReviewAction, type TeacherStatus} from '../../../../../lib/teacher-application';
import {ModalDialog} from '../admin-ui';
import '../../../../../components/teacher-application.css';

export default function TeacherReviewPage() {
  const t = useT('teacher');
  const locale = useLocale();
  const {request, permissions} = useAppAccount();
  const allowed = permissions.includes('admin:access') && permissions.includes('users:write');
  const [status, setStatus] = useState<TeacherStatus | ''>('PENDING');
  const [cursor, setCursor] = useState('');
  const [page, setPage] = useState<ReturnType<typeof decodeTeacherPage>>();
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [review, setReview] = useState<{row: TeacherApplication; action: TeacherReviewAction} | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');
  // biome-ignore lint/correctness/useExhaustiveDependencies: Reload explicitly retries the same authenticated read.
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setPage(undefined); setError('');
    const query = new URLSearchParams({limit: '30', ...(status ? {status} : {}), ...(cursor ? {cursor} : {})});
    request(`/api/v1/admin/teachers?${query}`, decodeTeacherPage, {signal: controller.signal}).then(data => {
      if (!controller.signal.aborted) setPage(data);
    }, () => {if (!controller.signal.aborted) setError(t('loadError'));});
    return () => controller.abort();
  }, [allowed, request, status, cursor, reload, t]);
  async function confirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || busy) return;
    if (review.action !== 'approve' && !reason.trim()) {setReviewError(t('reasonRequired')); return;}
    setBusy(true); setReviewError('');
    try {
      await request(`/api/v1/admin/teachers/${review.row.id}/${review.action}`, decodeTeacherApplication, {method: 'POST', body: {version: review.row.version, ...(reason.trim() ? {reason: reason.trim()} : {})}});
      setReview(null); setSaved(true); setReload(value => value + 1);
    } catch (err) {
      setReviewError(t(err instanceof ApiError && err.code === 'TEACHER_SELF_APPROVAL_FORBIDDEN' ? 'selfApproval' : err instanceof ApiError && err.status === 409 ? 'conflict' : err instanceof ApiError && err.status === 429 ? 'rateLimited' : 'saveError'));
    } finally {setBusy(false);}
  }
  if (!allowed) return <p role="status">{t('denied')}</p>;
  return <div className="teacher-page teacher-admin" data-testid="teacher-review">
    <header><h1>{t('adminTitle')}</h1><p>{t('reviewIntro')}</p></header>
    <div className="teacher-toolbar">
      <label htmlFor="teacher-filter">{t('status')}</label>
      <select id="teacher-filter" value={status} onChange={event => {setStatus(event.target.value as TeacherStatus | ''); setCursor(''); setSaved(false);}}>
        <option value="">{t('all')}</option>{(['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const).map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select>
      <Button variant="secondary" onClick={() => setReload(value => value + 1)}>{t('refresh')}</Button>
    </div>
    {error && <p role="alert" className="teacher-error">{error}</p>}
    {saved && <p role="status">{t('saved')}</p>}
    {!page && !error && <p role="status">{t('loading')}</p>}
    {page?.items.length === 0 && <p className="teacher-card">{t('empty')}</p>}
    <div className="teacher-list">{page?.items.map(row => <article className="teacher-card" key={row.id}>
      <div className="teacher-card-head"><h2>{row.displayName}</h2><span className="teacher-status" data-status={row.status}>{t(row.status)}</span></div>
      <dl><div><dt>{t('organisation')}</dt><dd>{row.organisation}</dd></div>
        <div><dt>{t('role')}</dt><dd>{t(row.role)}</dd></div>
        {row.isDeaf !== undefined && <div><dt>{t('isDeaf')}</dt><dd>{t(row.isDeaf ? 'yes' : 'no')}</dd></div>}
        <div><dt>{t('createdAt')}</dt><dd>{new Date(row.createdAt).toLocaleDateString(locale)}</dd></div>
      </dl>
      {row.message && <p className="teacher-message">{row.message}</p>}
      {row.reviewReason && <p><strong>{t('reason')}: </strong>{row.reviewReason}</p>}
      <div className="teacher-actions">{teacherReviewActions(row.status).map(action => <Button key={action} variant={action === 'approve' ? 'default' : 'secondary'} onClick={() => {setReview({row, action}); setReason(''); setReviewError(''); setSaved(false);}}>{t(action)}</Button>)}</div>
    </article>)}</div>
    <div className="teacher-actions">
      {cursor && <Button variant="secondary" onClick={() => setCursor('')}>{t('first')}</Button>}
      {page?.nextCursor && <Button variant="secondary" onClick={() => setCursor(page.nextCursor ?? '')}>{t('next')}</Button>}
    </div>
    {review && <ModalDialog open onClose={() => {if (!busy) setReview(null);}} ariaLabel={`${t(review.action)}: ${review.row.displayName}`}>
      <form className="teacher-form" onSubmit={confirm} aria-busy={busy}>
        <h2>{t(review.action)}: {review.row.displayName}</h2><p>{t('reviewHelp')}</p>
        <label htmlFor="teacher-reason">{t('reason')}</label>
        <textarea id="teacher-reason" maxLength={300} rows={3} required={review.action !== 'approve'} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} aria-invalid={Boolean(reviewError)} aria-describedby={reviewError ? 'teacher-review-error' : undefined} />
        {reviewError && <p id="teacher-review-error" role="alert" className="teacher-error">{reviewError}</p>}
        <div className="teacher-actions"><Button type="submit" disabled={busy}>{t(busy ? 'saving' : 'confirm')}</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setReview(null)}>{t('cancel')}</Button></div>
      </form>
    </ModalDialog>}
  </div>;
}
