"use client";

import {useRef, useState, useEffect} from 'react';
import {GraduationCap, Send, ShieldCheck} from 'lucide-react';
import {useT} from '../lib/i18n/client';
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
  return permissions.includes('teacher:use') ? <RequestTeaching code={code} /> : null;
}
function RequestTeaching({code}: {code: string}) {
  const t = useT('teacher');
  const {request} = useAppAccount();
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/collection-teaching/shared/${code}`, decodeTeachingStatus);
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  if (data?.own) return null;
  return <div className="collection-teaching-request" data-testid="collection-teaching-request">
    {failed ? <LearningError message={t('grantLoadFailed')} retry={reload} /> : <>
      {data?.grant && <p className="collection-grant-status" role="status"><ShieldCheck size={18} aria-hidden="true" />{t(`grant${data.grant.status}`)}</p>}
      <Button variant="outline" disabled={busy || !data || pending || data.grant?.status === 'PENDING' || data.grant?.status === 'APPROVED'} onClick={() => {setOpen(true); setError('');}}><GraduationCap size={18} aria-hidden="true" />{t('grantRequest')}</Button>
    </>}
    {open && <ConfirmDialog title={t('grantRequest')} subject={data?.ownerName} description={t('grantRequestHelp')} confirmLabel={t('grantSend')} cancelLabel={t('cancel')} closeLabel={t('closeDialog')} busyLabel={t('saving')} busy={pending} error={error} close={() => setOpen(false)} icon={<Send size={24} aria-hidden="true" />}
      reason={{label: t('grantMessage'), value: message, change: setMessage, max: 500, counter: `${message.length}/500`}} confirm={event => {
        event.preventDefault(); if (action.current) return;
        const controller = new AbortController(); action.current = controller; setPending(true); setError('');
        void request(`/api/v1/collection-teaching/shared/${code}/request`, decodeTeachingGrant, {method: 'POST', body: {message: message.trim()}, signal: controller.signal})
          .then(() => {if (!controller.signal.aborted) {setOpen(false); reload(); notify.success(t('grantSent'));}})
          .catch(err => {if (!controller.signal.aborted) setError(err instanceof ApiError && err.code === 'COLLECTION_TEACHING_REAPPLY_COOLDOWN' ? t('grantCooldown') : err instanceof ApiError && err.status === 409 ? t('grantConflict') : t('grantSaveFailed'));})
          .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
      }} />}
  </div>;
}

export function CollectionTeachingRequests({id}: {id: string}) {
  const t = useT('teacher');
  const {request} = useAppAccount();
  const [page, setPage] = useState(1);
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/collection-teaching/${id}/requests?page=${page}`, decodeTeachingRequests);
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});
  const [review, setReview] = useState<{row: TeachingGrant; action: 'approve' | 'reject' | 'revoke'}>();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  return <section className="collection-grant-management" aria-labelledby="collection-grants-title" data-testid="collection-teaching-requests">
    <div className="collection-manage-heading"><ShieldCheck size={24} aria-hidden="true" /><div><h2 id="collection-grants-title">{t('grantManage')}</h2><p>{t('grantManageHelp')}</p></div></div>
    {busy && <p role="status">{t('loading')}</p>}
    {failed && <LearningError message={t('grantLoadFailed')} retry={reload} />}
    {data && !data.items.length && <p className="collection-grant-empty">{t('grantEmpty')}</p>}
    {data?.items.map(row => <article key={row.id} className="collection-grant-row"><div><strong>{row.teacherName}</strong><span className="collection-grant-status">{t(`grant${row.status}`)}</span>{row.message && <p>{row.message}</p>}</div><div className="collection-grant-actions">{(row.status === 'PENDING' ? ['approve', 'reject'] as const : row.status === 'APPROVED' ? ['revoke'] as const : []).map(value => <Button key={value} variant={value === 'approve' ? 'default' : 'outline'} disabled={pending} onClick={() => {setReview({row, action: value}); setError('');}}>{t(`grant${value}`)}</Button>)}</div></article>)}
    {data && <LearningPager page={page} pages={data.pages} busy={busy || pending} change={setPage} />}
    {review && <ConfirmDialog title={t(`grant${review.action}`)} subject={review.row.teacherName} description={t(review.action === 'revoke' ? 'grantRevokeHelp' : review.action === 'reject' ? 'grantRejectHelp' : 'grantApproveHelp')} tone={review.action === 'approve' ? 'default' : 'destructive'} confirmLabel={t('confirm')} cancelLabel={t('cancel')} closeLabel={t('closeDialog')} busyLabel={t('saving')} busy={pending} error={error} close={() => setReview(undefined)} testId="collection-grant-confirm" confirm={event => {
      event.preventDefault(); if (action.current) return;
      const controller = new AbortController(); action.current = controller; setPending(true); setError('');
      void request(`/api/v1/collection-teaching/requests/${review.row.id}/${review.action}`, decodeTeachingGrant, {method: 'POST', body: {version: review.row.version}, signal: controller.signal})
        .then(() => {if (!controller.signal.aborted) {setReview(undefined); reload(); notify.success(t('grantSaved'));}})
        .catch(err => {if (!controller.signal.aborted) setError(err instanceof ApiError && err.status === 409 ? t('grantConflict') : t('grantSaveFailed'));})
        .finally(() => {if (!controller.signal.aborted) {action.current = null; setPending(false);}});
    }} />}
  </section>;
}
