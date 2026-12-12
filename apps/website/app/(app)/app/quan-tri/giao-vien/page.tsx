"use client";

import {useEffect, useState} from 'react';
import {useLocale} from 'next-intl';
import {GraduationCap, Search, Inbox, ChevronRight, X, ShieldCheck, ShieldX, RotateCcw, LoaderCircle} from 'lucide-react';
import {useT} from '../../../../../lib/i18n/client';
import {useAppAccount} from '../../../../../components/app-session-guard';
import {Button} from '../../../../../components/ui-app/button';
import {ApiError} from '../../../../../lib/app-session';
import {decodeTeacherApplication, decodeTeacherPage, teacherReviewActions, teacherServerReason, filterTeacherApplications, type TeacherApplication, type TeacherReviewAction, type TeacherStatus} from '../../../../../lib/teacher-application';
import {ModalDialog} from '../admin-ui';
import '../../../../../components/teacher-application.css';
import {useRealtime} from '../../../../../lib/realtime';

export default function TeacherReviewPage() {
  const t = useT('teacher');
  const locale = useLocale();
  const {request, permissions} = useAppAccount();
  const allowed = permissions.includes('teachers:review');
  const [status, setStatus] = useState<TeacherStatus>('PENDING');
  const [rows, setRows] = useState<TeacherApplication[]>();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [reload, setReload] = useState(0);
  useRealtime(event => {if (allowed && (event === 'teacher-review' || event === 'refetch')) setReload(value => value + 1);});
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
    setError('');
    async function load() {
      const applications: TeacherApplication[] = [];
      let cursor: string | null = null;
      do {
        const query = new URLSearchParams({limit: '50', ...(cursor ? {cursor} : {})});
        const data = await request(`/api/v1/admin/teachers?${query}`, decodeTeacherPage, {signal: controller.signal});
        applications.push(...data.items);
        cursor = data.nextCursor;
      } while (cursor && !controller.signal.aborted);
      if (!controller.signal.aborted) setRows(applications);
    }
    void load().catch(err => {if (!controller.signal.aborted) setError(err instanceof ApiError ? teacherServerReason(err, t('loadError')) : t('loadError'));});
    return () => controller.abort();
  }, [allowed, request, reload, t]);
  const visibleRows = filterTeacherApplications(rows ?? [], status, search);
  const selected = visibleRows.find(row => row.id === selectedId) ?? visibleRows[0];
  const destructive = review?.action === 'reject' || review?.action === 'revoke';
  const ReviewIcon = review?.action === 'reset-cooldown' ? RotateCcw : destructive ? ShieldX : ShieldCheck;
  async function confirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || busy) return;
    if (['reject', 'revoke'].includes(review.action) && !reason.trim()) {setReviewError(t('reasonRequired')); return;}
    setBusy(true); setReviewError('');
    try {
      await request(`/api/v1/admin/teachers/${review.row.id}/${review.action}`, decodeTeacherApplication, {method: 'POST', body: {version: review.row.version, ...(reason.trim() ? {reason: reason.trim()} : {})}});
      setReview(null); setSaved(true); setReload(value => value + 1);
    } catch (err) {
      const fallback = t(err instanceof ApiError && err.code === 'TEACHER_SELF_APPROVAL_FORBIDDEN' ? 'selfApproval' : err instanceof ApiError && err.status === 409 ? 'conflict' : err instanceof ApiError && err.status === 429 ? 'rateLimited' : 'saveError');
      setReviewError(err instanceof ApiError ? teacherServerReason(err, fallback) : fallback);
    } finally {setBusy(false);}
  }
  if (!allowed) return <p role="status">{t('denied')}</p>;
  return <div className="teacher-page teacher-admin" data-testid="teacher-review">
    <header className="teacher-hero"><span className="teacher-eyebrow"><GraduationCap size={20} aria-hidden="true" />SignVoice</span><h1>{t('adminTitle')}</h1><p>{t('reviewIntro')}</p></header>
    <fieldset className="teacher-status-tabs" aria-label={t('status')}>{(['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const).map(value => <button type="button" key={value} aria-pressed={status === value} onClick={() => {setStatus(value); setSelectedId(''); setSaved(false);}}>{t(value)}<span>{rows ? rows.filter(row => row.status === value).length : '…'}</span></button>)}</fieldset>
    <div className="teacher-toolbar">
      <div className="teacher-search"><label htmlFor="teacher-search"><Search size={18} aria-hidden="true" />{t('search')}</label><input id="teacher-search" type="search" value={search} onChange={event => setSearch(event.target.value)} /></div>
    </div>
    {error && <div role="alert" className="teacher-error"><p>{error}</p><Button variant="secondary" onClick={() => setReload(value => value + 1)}>{t('loadRetry')}</Button></div>}
    {saved && <p role="status">{t('saved')}</p>}
    {!rows && !error && <p role="status">{t('loading')}</p>}
    {rows && visibleRows.length === 0 && <section className="teacher-card teacher-empty"><Inbox size={36} aria-hidden="true" /><h2>{t(search.trim() ? 'noSearch' : 'empty')}</h2><p>{t('emptyHint')}</p></section>}
    <div className="teacher-review-layout"><section className="teacher-list" aria-label={t('details')}>{visibleRows.map(row => <button type="button" className="teacher-list-card" key={row.id} aria-pressed={selected?.id === row.id} onClick={() => setSelectedId(row.id)}>
      <strong>{row.displayName}</strong><span>{row.organisation}</span><span>{t(row.role)}</span><small>{new Date(row.createdAt).toLocaleString(locale)}</small><ChevronRight size={18} aria-hidden="true" />
    </button>)}</section>
    {selected && <article className="teacher-card teacher-detail" aria-label={t('reviewDetail')} key={selected.id}>
      <p className="teacher-muted">{t('reviewDetail')}</p>
      <div className="teacher-card-head"><h2>{selected.displayName}</h2><span className="teacher-status" data-status={selected.status}>{t(selected.status)}</span></div>
      <dl><div><dt>{t('organisation')}</dt><dd>{selected.organisation}</dd></div>
        <div><dt>{t('role')}</dt><dd>{t(selected.role)}</dd></div>
        {selected.isDeaf !== undefined && <div><dt>{t('isDeaf')}</dt><dd>{t(selected.isDeaf ? 'yes' : 'no')}</dd></div>}
        <div><dt>{t('createdAt')}</dt><dd>{new Date(selected.createdAt).toLocaleString(locale)}</dd></div>
      </dl>
      <h3>{t('message')}</h3><p className="teacher-message">{selected.message || t('messageEmpty')}</p>
      {selected.reviewReason && <p><strong>{t('reason')}: </strong>{selected.reviewReason}</p>}
      <div className="teacher-actions">{teacherReviewActions(selected.status).map(action => <Button key={action} variant={action === 'approve' ? 'default' : 'secondary'} onClick={() => {setReview({row: selected, action}); setReason(''); setReviewError(''); setSaved(false);}}>{t(action)}</Button>)}</div>
    </article>}</div>
    {review && <ModalDialog open canClose={!busy} onClose={() => setReview(null)} ariaLabel={`${t(review.action)}: ${review.row.displayName}`} panelClassName="teacher-confirm-dialog" testId="teacher-confirm-dialog">
      <form className="teacher-dialog-form" onSubmit={confirm} aria-busy={busy} data-destructive={destructive}>
        <div className="teacher-dialog-head"><span className="teacher-dialog-icon"><ReviewIcon size={24} aria-hidden="true" /></span><Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={t('closeDialog')} onClick={() => setReview(null)}><X size={20} aria-hidden="true" /></Button></div>
        <h2>{t(review.action)}</h2><p className="teacher-dialog-name">{review.row.displayName}</p>
        <p id="teacher-review-help" className="teacher-dialog-help">{t(({approve: 'approveHelp', reject: 'rejectHelp', revoke: 'revokeHelp', 'reset-cooldown': 'resetHelp'} as const)[review.action])}</p>
        {review.action !== 'reset-cooldown' && <div className="teacher-dialog-field">
        <label htmlFor="teacher-reason">{t(destructive ? 'requiredReason' : 'optionalNote')}</label>
        <textarea id="teacher-reason" maxLength={300} rows={3} required={destructive} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} aria-invalid={Boolean(reviewError)} aria-describedby={`teacher-reason-count teacher-review-help${reviewError ? ' teacher-review-error' : ''}`} />
        <small id="teacher-reason-count" className="teacher-counter">{t('reasonCounter', {count: reason.length})}</small></div>}
        {reviewError && <p id="teacher-review-error" role="alert" className="teacher-error">{reviewError}</p>}
        {busy && <p role="status" className="teacher-dialog-progress"><LoaderCircle size={18} aria-hidden="true" />{t('saving')}</p>}
        <div className="teacher-dialog-actions"><Button type="button" variant="secondary" disabled={busy} onClick={() => setReview(null)}>{t('cancel')}</Button><Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={busy || (destructive && !reason.trim())}>{t(busy ? 'saving' : 'confirm')}</Button></div>
      </form>
    </ModalDialog>}
  </div>;
}
