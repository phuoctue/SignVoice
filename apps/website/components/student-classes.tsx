'use client';
import {useEffect, useRef, useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {AlertTriangle, ArrowRight, LogOut, RefreshCw, ShieldCheck, Users} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {decodeClassMutation, decodeClassPreview, decodeMyClasses, type ClassPreview, type MyClass} from '../lib/classroom';
import {CURRENT_CONSENT_VERSION, needsConsent20261216} from '../lib/homework';
import {useRealtime} from '../lib/realtime';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {useAppAccount} from './app-session-guard';
import {AppLink} from './app-link';
import {ClassFeedback, ClassPages, useClassAction} from './classroom-controls';
import {ConfirmDialog} from './confirm-dialog';
import {StudentClassPresentation} from './student-class-presentation';
import {StudentClassHomework} from './homework-student';
import './teacher-workspace.css';
import './classroom.css';

type ConsentTarget = Omit<ClassPreview, 'joinMode'> & {joinMode?: ClassPreview['joinMode']; code?: string; invitationId?: string; classId?: string};
export function StudentClasses() {
  const t = useT('classroom'), {request, isGuest} = useAppAccount(), query = useSearchParams();
  const suppliedCode = query.get('code') ?? '';
  const [code, setCode] = useState(suppliedCode), [preview, setPreview] = useState<ConsentTarget>(), [leaving, setLeaving] = useState<MyClass>();
  const previewSequence = useRef(0);
  const [cursors, setCursors] = useState<string[]>([]), cursor = cursors.at(-1);
  const action = useClassAction(), {data, busy, failed, reload} = useLearningPage(`/api/v1/me/classes${cursor ? `?cursor=${cursor}` : ''}`, decodeMyClasses);
  const nextCursor = data?.nextCursor;
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  useEffect(() => {previewSequence.current++; setCode(suppliedCode); setPreview(undefined);}, [suppliedCode]);
  // QR navigation previews only: it never grants consent or creates a membership.
  useEffect(() => {
    if (!suppliedCode || isGuest) return;
    const controller = new AbortController();
    const sequence = ++previewSequence.current;
    request('/api/v1/classes/join/preview', decodeClassPreview, {method: 'POST', body: {code: suppliedCode}, signal: controller.signal})
      .then(value => {if (!controller.signal.aborted && sequence === previewSequence.current) setPreview({...value, code: suppliedCode});}, () => { /* The editable code form remains available for retry. */ });
    return () => controller.abort();
  }, [request, suppliedCode, isGuest]);
  return <div className="teacher-workspace class-workspace"><header className="class-page-heading class-student-heading"><h1>{t('myTitle')}</h1><button type="button" className="teacher-secondary class-refresh-btn" disabled={busy} onClick={reload} aria-label={t('refreshClasses')}><RefreshCw size={16} aria-hidden="true" /><span>{t('refreshClasses')}</span></button></header>
    <ClassFeedback action={action} />
    <div className="class-student-grid"><section className="class-main-stack">
      {preview && <ClassConsent key={`${preview.invitationId ?? preview.classId ?? preview.code}:${preview.consentVersion}`} preview={preview} busy={action.busy} cancel={() => {previewSequence.current++; setPreview(undefined);}} accept={(classAlias, eligibilityConfirmed) => {
        void action.run(async () => {
          const path = preview.classId ? `/api/v1/classes/${preview.classId}/consent` as const : preview.invitationId ? `/api/v1/class-invitations/${preview.invitationId}/accept` as const : '/api/v1/classes/join';
          await request(path, decodeClassMutation, {method: 'POST', body: {consentVersion: preview.consentVersion, eligibilityConfirmed,
            ...(!preview.classId ? {classAlias, ...(!preview.invitationId ? {code: preview.code} : {})} : {})}});
          setPreview(undefined); setCursors([]); reload(); action.setNotice(t('joined'));
        });
      }} />}
      {busy && <p role="status">{t('loading')}</p>}{failed && <LearningError message={t('loadFailed')} retry={reload} />}
      {data && data.invitations.length > 0 && <section className="class-panel"><h2>{t('invitations')}</h2><ul className="class-invitation-list">{data.invitations.map(invite => <li key={invite.id}><div><h3>{invite.className}</h3><p>{t('teacher', {name: invite.teacherName})}</p></div><div className="class-actions"><button type="button" className="teacher-primary" onClick={() => {previewSequence.current++; setPreview({...invite, invitationId: invite.id});}}>{t('review')}</button><button type="button" className="teacher-secondary" disabled={action.busy} onClick={() => {void action.run(async () => {await request(`/api/v1/class-invitations/${invite.id}/decline`, decodeClassMutation, {method: 'POST', body: {}}); reload();});}}>{t('decline')}</button></div></li>)}</ul></section>}
      {data && !data.items.length && !preview && <div className="class-empty"><Users size={44} aria-hidden="true" /><h2>{t('myTitle')}</h2><p>{t('myEmpty')}</p></div>}
      {data?.items.map(item => {
        const needsReconsent = item.role === 'STUDENT' && needsConsent20261216(item);
        const targetConsentVersion = item.consentVersion === CURRENT_CONSENT_VERSION ? item.consentVersion : CURRENT_CONSENT_VERSION;
        return <section className="class-panel class-student-card" key={item.classId}><div className="class-page-heading"><div><h2>{item.name}</h2><p>{t('teacher', {name: item.teacherName})}</p></div><span className="class-state" data-state={item.archived ? 'ARCHIVED' : item.state}>{t(item.archived ? 'ARCHIVED' : item.state)}</span></div>
          {item.suspended && <p>{t('suspended')}</p>}{item.archived && <p>{t('archivedHelp')}</p>}{item.state === 'PENDING' && <p>{t('waiting')}</p>}
          {item.role === 'STUDENT' ? <>{needsReconsent && <section className="class-notice hw-reconsent-banner" aria-label={t('renew')} data-testid={`reconsent-banner-${item.classId}`}>
              <div className="hw-reconsent-copy"><AlertTriangle size={18} aria-hidden="true" /><p>{t('hwConsent2026Banner')}</p></div>
              <button type="button" className="teacher-primary" onClick={() => {previewSequence.current++; setPreview({className: item.name, teacherName: item.teacherName, teacherVerified: item.teacherVerified, consentVersion: targetConsentVersion, classId: item.classId});}}>{t('renew')}</button>
            </section>}
            {item.state === 'ACTIVE' && !item.archived && !item.suspended && <StudentClassHomework classId={item.classId} />}
            {item.state === 'ACTIVE' && item.consentCurrent && !item.archived && !item.suspended && <StudentClassPresentation studentPath={item.studentPath} />}
            <StudentAlias item={item} saved={reload} /><button className="class-danger" type="button" onClick={() => setLeaving(item)}><LogOut size={16} aria-hidden="true" />{t('leave')}</button></> : <AppLink className="teacher-secondary" href={`/app/giao-vien/hoc-sinh?class=${item.classId}`}>{t('manage')}<ArrowRight size={18} aria-hidden="true" /></AppLink>}
        </section>;
      })}
      <ClassPages busy={busy} previous={cursors.length ? () => setCursors(rows => rows.slice(0, -1)) : undefined} next={nextCursor ? () => setCursors(rows => [...rows, nextCursor]) : undefined} />
    </section><aside className="class-side-stack"><form className="class-panel class-form class-join-card" onSubmit={event => {event.preventDefault(); const requestedCode = code, sequence = ++previewSequence.current; setPreview(undefined); void action.run(async () => {
      const value = await request('/api/v1/classes/join/preview', decodeClassPreview, {method: 'POST', body: {code: requestedCode}});
      if (sequence === previewSequence.current) setPreview({...value, code: requestedCode});
    });}}>
      <h2>{t('joinTitle')}</h2>
      <div className="class-join-row">
        <label className="sr-only" htmlFor="student-class-code">{t('code')}</label>
        <input id="student-class-code" name="code" required maxLength={24} placeholder={t('code')} value={code} onChange={event => {previewSequence.current++; setCode(event.target.value); setPreview(undefined);}} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <button className="teacher-primary class-join-submit" type="submit" disabled={action.busy || isGuest}>{t(action.busy ? 'loading' : 'preview')}<ArrowRight size={16} aria-hidden="true" /></button>
      </div>
    </form></aside></div>
    {leaving && <ConfirmDialog title={t('leave')} subject={leaving.name} description={t('leaveConfirm')} confirmLabel={t('leave')} cancelLabel={t('cancel')} closeLabel={t('cancel')} busyLabel={t('saving')} busy={action.busy} error={action.error} tone="destructive" close={() => setLeaving(undefined)} confirm={event => {event.preventDefault(); void action.run(async () => {await request(`/api/v1/classes/${leaving.classId}/membership`, decodeClassMutation, {method: 'DELETE', body: {}}); setLeaving(undefined); reload();});}} />}
  </div>;
}
function ClassConsent({preview, busy, cancel, accept}: {preview: ConsentTarget; busy: boolean; cancel: () => void; accept: (alias: string, eligible: boolean) => void}) {
  const t = useT('classroom'), {displayName} = useAppAccount();
  const [alias, setAlias] = useState(displayName.trim()), [eligible, setEligible] = useState(false);
  const trimmedAlias = alias.trim(), aliasInvalid = !trimmedAlias || trimmedAlias.length > 40 || /@|http|\p{Cc}/iu.test(trimmedAlias);
  const isV2026 = preview.consentVersion === CURRENT_CONSENT_VERSION;
  return <form className="class-panel class-consent class-form" aria-label={t('consentTitle')} aria-busy={busy} onSubmit={event => {event.preventDefault(); if (!eligible || (!preview.classId && aliasInvalid)) return; accept(trimmedAlias, eligible);}}><div className="class-consent-heading"><ShieldCheck size={30} aria-hidden="true" /><p>{t('consentTitle')}</p></div><h2>{preview.className}</h2><p>{t('teacher', {name: preview.teacherName})}</p>{!preview.teacherVerified && <p className="class-notice">{t('unverified')}</p>}
    <p className="class-muted">{isV2026 ? t('hwConsent2026Detail') : t('consentSummary')}</p>{!isV2026 && <p className="class-muted">{t('consentPhase')}</p>}
    {!preview.classId && <div className="class-field"><label>{t('alias')}<input name="classAlias" required maxLength={40} minLength={1} value={alias} aria-invalid={aliasInvalid} aria-describedby={aliasInvalid ? 'class-alias-help class-alias-error' : 'class-alias-help'} onChange={event => setAlias(event.target.value)} autoComplete="off" /></label><small id="class-alias-help">{t('aliasHelp')}</small>{aliasInvalid && <p id="class-alias-error" role="alert">{t('aliasInvalid')}</p>}</div>}
    <label className="class-checkbox"><input type="checkbox" required checked={eligible} onChange={event => setEligible(event.target.checked)} />{t('eligibility')}</label>{!preview.classId && preview.joinMode && <p>{t(preview.joinMode)}</p>}<div className="class-actions"><button className="teacher-primary" type="submit" disabled={busy || !eligible || (!preview.classId && aliasInvalid)}>{t(busy ? 'saving' : preview.classId ? 'renew' : 'accept')}</button><button className="teacher-secondary" type="button" disabled={busy} onClick={cancel}>{t('cancel')}</button></div>
  </form>;
}
function StudentAlias({item, saved}: {item: MyClass; saved: () => void}) {
  const t = useT('classroom'), {request} = useAppAccount(), action = useClassAction(), [editing, setEditing] = useState(false);
  const save = (classAlias: string | null) => {void action.run(async () => {await request(`/api/v1/classes/${item.classId}/membership`, decodeClassMutation, {method: 'PATCH', body: {classAlias}}); setEditing(false); saved();});};
  return <div className="class-alias"><p><strong>{t('alias')}: </strong>{item.classAlias}</p><button type="button" className="teacher-secondary" onClick={() => setEditing(value => !value)}>{t('aliasEdit')}</button>
    {editing && <form className="class-form" onSubmit={event => {event.preventDefault(); save(String(new FormData(event.currentTarget).get('classAlias')).trim());}}><label>{t('alias')}<input name="classAlias" required maxLength={40} defaultValue={item.classAlias} /></label><small>{t('aliasHelp')}</small><div className="class-actions"><button type="submit" className="teacher-primary" disabled={action.busy}>{t('save')}</button><button type="button" className="teacher-secondary" disabled={action.busy} onClick={() => save(null)}>{t('aliasClear')}</button></div></form>}<ClassFeedback action={action} /></div>;
}
