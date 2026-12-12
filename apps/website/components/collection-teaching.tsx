"use client";

import {useRef, useState, useEffect} from 'react';
import {GraduationCap, Send, ShieldCheck} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {useLocale} from 'next-intl';
import {AppLink} from './app-link';
import {useRealtime} from '../lib/realtime';
import {ApiError} from '../lib/app-session';
import {decodeTeachingStatus, decodeTeachingRequests, decodeTeachingGrant, type TeachingGrant} from '../lib/collection-teaching';
import {useAppAccount} from './app-session-guard';
import {Button} from './ui-app/button';
import {ConfirmDialog} from './confirm-dialog';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError, LearningPager} from '../app/(app)/app/tu-dien/learn-controls';
import {notify} from '../lib/notify';
import './collection-teaching.css';

export function CollectionTeachingRequest({code}: {code: string}) {
  const {permissions} = useAppAccount();
  return permissions.includes('teacher:use') ? <RequestPermission code={code} kind="TEACH" /> : null;
}
export function CollectionLearningRequest({code, save, busy}: {code: string; save: () => void; busy: boolean}) {
  return <RequestPermission code={code} kind="LEARN" save={save} saving={busy} />;
}
function RequestPermission({code, kind, save, saving = false}: {code: string; kind: 'LEARN' | 'TEACH'; save?: () => void; saving?: boolean}) {
  const t = useT('teacher');
  const locale = useLocale();
  const {request} = useAppAccount();
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/collection-teaching/shared/${code}?kind=${kind}`, decodeTeachingStatus);
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer);}, []);
  const allowed = data?.allowed;
  const retryAt = data?.grant?.retryAt;
  const cooling = Boolean(retryAt && retryAt > now);
  const requestLabel = t(kind === 'LEARN' ? 'learnRequest' : 'grantRequest');
  if (data?.own) return null;
  return <div className="collection-teaching-request" data-testid="collection-teaching-request">
    {failed ? <LearningError message={t('grantLoadFailed')} retry={reload} /> : <>
      {data?.grant && (!allowed || data.grant.status === 'APPROVED') && <p className="collection-grant-status" role="status"><ShieldCheck size={18} aria-hidden="true" />{kind === 'LEARN' ? t(`learn${data.grant.status}`) : t(`grant${data.grant.status}`)}</p>}
      {cooling && !allowed && <p className="collection-grant-status">{t('retryAt', {date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'}).format(retryAt ?? 0)})}</p>}
      {allowed && kind === 'TEACH' ? <Button asChild><AppLink href={`/app/giao-vien/chuan-bi?collection=${data?.collectionId}`}>{t('teachUse')}</AppLink></Button> : <Button variant={kind === 'LEARN' ? 'default' : 'outline'} data-testid={kind === 'LEARN' ? 'shared-import-button' : undefined} disabled={busy || !data || pending || saving || !allowed && (cooling || data.grant?.status === 'PENDING')} onClick={() => {if (allowed && save) save(); else {setOpen(true); setError('');}}}><GraduationCap size={18} aria-hidden="true" />{saving ? t('saving') : allowed ? t('learnSave') : requestLabel}</Button>}
    </>}
    {open && <ConfirmDialog title={requestLabel} subject={data?.ownerName} description={t(kind === 'LEARN' ? 'learnRequestHelp' : 'grantRequestHelp')} confirmLabel={t('grantSend')} cancelLabel={t('cancel')} closeLabel={t('closeDialog')} busyLabel={t('saving')} busy={pending} error={error} close={() => setOpen(false)} icon={<Send size={24} aria-hidden="true" />}
      reason={{label: t('grantMessage'), value: message, change: setMessage, max: 500, counter: `${message.length}/500`}} confirm={event => {
        event.preventDefault(); if (action.current) return;
        const controller = new AbortController(); action.current = controller; setPending(true); setError('');
        void request(`/api/v1/collection-teaching/shared/${code}/request`, decodeTeachingGrant, {method: 'POST', body: {kind, message: message.trim()}, signal: controller.signal})
          .then(() => {if (!controller.signal.aborted) {setOpen(false); reload(); notify.success(t('grantSent'));}})
          .catch(err => {if (!controller.signal.aborted) setError(err instanceof ApiError && err.code === 'COLLECTION_TEACHING_REAPPLY_COOLDOWN' ? t(kind === 'LEARN' ? 'cooldown' : 'grantCooldown') : err instanceof ApiError && err.status === 409 ? t('grantConflict') : t('grantSaveFailed'));})
          .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
      }} />}
  </div>;
}

export function CollectionTeachingRequests({id}: {id: string}) {
  const t = useT('teacher');
  const {request} = useAppAccount();
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState('');
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/collection-teaching/${id}/requests?page=${page}${kind ? `&kind=${kind}` : ''}`, decodeTeachingRequests);
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});
  const [review, setReview] = useState<{row: TeachingGrant; action: 'approve' | 'reject' | 'revoke'}>();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  return <section className="collection-grant-management" aria-labelledby="collection-grants-title" data-testid="collection-teaching-requests">
    <div className="collection-manage-heading"><ShieldCheck size={24} aria-hidden="true" /><div><h2 id="collection-grants-title">{t('requestManage')}</h2><p>{t('requestManageHelp')}</p></div></div>
    <label className="collection-request-filter">{t('requestKind')}<select value={kind} onChange={event => {setKind(event.currentTarget.value); setPage(1);}}><option value="">{t('allKinds')}</option><option value="LEARN">{t('kindLEARN')}</option><option value="TEACH">{t('kindTEACH')}</option></select></label>
    {busy && <p role="status">{t('loading')}</p>}
    {failed && <LearningError message={t('grantLoadFailed')} retry={reload} />}
    {data && !data.items.length && <p className="collection-grant-empty">{t('requestEmpty')}</p>}
    {data?.items.map(row => <article key={row.id} className="collection-grant-row"><div><strong>{row.teacherName}</strong><span className="collection-visibility">{t(`kind${row.kind}`)}</span><span className="collection-grant-status">{row.kind === 'LEARN' ? t(`learn${row.status}`) : t(`grant${row.status}`)}</span>{row.message && <p>{row.message}</p>}</div><div className="collection-grant-actions">{(row.status === 'PENDING' ? ['approve', 'reject'] as const : row.status === 'APPROVED' ? ['revoke'] as const : []).map(value => <Button key={value} variant={value === 'approve' ? 'default' : 'outline'} disabled={pending || busy} onClick={() => {setReview({row, action: value}); setError('');}}>{t(`grant${value}`)}</Button>)}</div></article>)}
    {data && <LearningPager page={page} pages={data.pages} busy={busy || pending} change={setPage} />}
    {review && <ConfirmDialog title={t(`grant${review.action}`)} subject={`${review.row.teacherName} · ${t(`kind${review.row.kind}`)}`} description={t(review.row.kind === 'LEARN' ? 'learnReviewHelp' : review.action === 'revoke' ? 'grantRevokeHelp' : review.action === 'reject' ? 'grantRejectHelp' : 'grantApproveHelp')} tone={review.action === 'approve' ? 'default' : 'destructive'} confirmLabel={t('confirm')} cancelLabel={t('cancel')} closeLabel={t('closeDialog')} busyLabel={t('saving')} busy={pending} error={error} close={() => setReview(undefined)} testId="collection-grant-confirm" confirm={event => {
      event.preventDefault(); if (action.current) return;
      const controller = new AbortController(); action.current = controller; setPending(true); setError('');
      void request(`/api/v1/collection-teaching/requests/${review.row.id}/${review.action}`, decodeTeachingGrant, {method: 'POST', body: {version: review.row.version}, signal: controller.signal})
        .then(() => {if (!controller.signal.aborted) {setReview(undefined); reload(); notify.success(t('grantSaved'));}})
        .catch(err => {if (!controller.signal.aborted) setError(err instanceof ApiError && err.status === 409 ? t('grantConflict') : t('grantSaveFailed'));})
        .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
    }} />}
  </section>;
}
