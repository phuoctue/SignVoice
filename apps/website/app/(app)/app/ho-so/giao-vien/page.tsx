"use client";

import {useEffect, useRef, useState} from 'react';
import {BookOpen, GraduationCap, ShieldCheck, ArrowLeft, Send, Clock3, CircleCheck, CircleX, ShieldX, ArrowRight} from 'lucide-react';
import {useLocale} from 'next-intl';
import {useT} from '../../../../../lib/i18n/client';
import {localePath} from '../../../../../lib/i18n/types';
import {useAppAccount} from '../../../../../components/app-session-guard';
import {AppLink} from '../../../../../components/app-link';
import {Button} from '../../../../../components/ui-app/button';
import {ApiError} from '../../../../../lib/app-session';
import {decodeTeacherApplication, teacherApplicationErrorKey, teacherWorkspaceHref, teacherServerReason, teacherFieldErrors, teacherRetryAt, type TeacherApplication, type TeacherRole} from '../../../../../lib/teacher-application';
import '../../../../../components/teacher-application.css';
import {useRealtime} from '../../../../../lib/realtime';

export default function TeacherApplicationPage() {
  const t = useT('teacher');
  const locale = useLocale();
  const {request, displayName: accountName, permissions} = useAppAccount();
  const workspaceHref = teacherWorkspaceHref(permissions);
  const [application, setApplication] = useState<TeacherApplication | null>();
  const [displayName, setDisplayName] = useState(accountName);
  const [organisation, setOrganisation] = useState('');
  const [role, setRole] = useState<TeacherRole>('TEACHER');
  const [isDeaf, setIsDeaf] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useRealtime(event => {
    if (event === 'teacher-review' || event === 'notification') return;
    setReload(value => value + 1);
  });
  const hydrated = useRef(false);
  const [touched, setTouched] = useState({displayName: false, organisation: false});
  const [validation, setValidation] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const fieldErrors = teacherFieldErrors(displayName, organisation);
  const [now, setNow] = useState(() => Date.now());
  const retryAt = application ? teacherRetryAt(application) : null;
  const cooling = retryAt !== null && now < retryAt;
  useEffect(() => {const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer);}, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Reload explicitly retries the same authenticated read.
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request('/api/v1/teachers/me', decodeTeacherApplication, {signal: controller.signal}).then(row => {
      if (controller.signal.aborted) return;
      setApplication(row);
      if (row && !hydrated.current) {hydrated.current = true; setDisplayName(row.displayName); setOrganisation(row.organisation); setRole(row.role); setIsDeaf(row.isDeaf === undefined ? '' : String(row.isDeaf)); setMessage(row.message);}
    }, err => {if (!controller.signal.aborted) setError(err instanceof ApiError ? teacherServerReason(err, t('loadError')) : t('loadError'));});
    return () => controller.abort();
  }, [request, reload, t]);
  const editable = application === null || application?.status === 'REJECTED' || application?.status === 'REVOKED';
  const StatusIcon = application?.status === 'APPROVED' ? CircleCheck : application?.status === 'REJECTED' ? CircleX : application?.status === 'REVOKED' ? ShieldX : Clock3;
  const formatDate = (date: string) => new Date(date).toLocaleString(locale, {timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short'});
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setTouched({displayName: true, organisation: true});
    if (fieldErrors.displayName || fieldErrors.organisation) {setValidation(true); requestAnimationFrame(() => summary.current?.focus()); return;}
    setValidation(false);
    setBusy(true); setError('');
    try {
      const row = await request('/api/v1/teachers/apply', decodeTeacherApplication, {method: 'POST', body: {
        displayName: displayName.trim(), organisation: organisation.trim(), role, message: message.trim(),
        ...(isDeaf ? {isDeaf: isDeaf === 'true'} : {}),
      }});
      setApplication(row);
      requestAnimationFrame(() => statusHeading.current?.focus());
    } catch (err) {
      setError(err instanceof ApiError ? teacherServerReason(err, t(teacherApplicationErrorKey(err))) : t('saveError'));
    } finally {setBusy(false);}
  }
  return <div className="teacher-page teacher-application-page" data-testid="teacher-application">
    <AppLink href="/app/ho-so" className="teacher-back"><ArrowLeft size={18} aria-hidden="true" />{t('back')}</AppLink>
    <header className="teacher-hero"><h1>{t('applyTitle')}</h1><p>{t(application ? 'statusSubtitle' : 'intro')}</p></header>
    {!application && <div className="teacher-steps">{[[GraduationCap, 'whyTitle', 'whyText'], [BookOpen, 'benefitsTitle', 'benefitsText'], [ShieldCheck, 'reviewTitle', 'reviewText']].map(([Icon, title, text]) => {
      const StepIcon = Icon as typeof GraduationCap;
      return <section key={String(title)}><StepIcon size={22} aria-hidden="true" /><h2>{t(title as 'whyTitle')}</h2><p>{t(text as 'whyText')}</p></section>;
    })}</div>}
    {error && <div role="alert" className="teacher-error"><p>{error}</p><Button variant="secondary" onClick={() => setReload(value => value + 1)}>{t('refresh')}</Button></div>}
    {application === undefined && !error && <p role="status">{t('loading')}</p>}
    {application && <section className="teacher-card teacher-status-hero" data-state={application.status} aria-live="polite">
      <div className="teacher-status-top"><span className="teacher-status-icon"><StatusIcon size={28} aria-hidden="true" /></span><span className="teacher-status" data-status={application.status}>{t(application.status)}</span></div>
      <h2 ref={statusHeading} tabIndex={-1}>{t(({PENDING: 'pendingTitle', APPROVED: 'approvedTitle', REJECTED: 'rejectedTitle', REVOKED: 'revokedTitle'} as const)[application.status])}</h2>
      <p>{t(application.cooldownResetAt && ['REJECTED', 'REVOKED'].includes(application.status) ? 'readyToReapply' : ({PENDING: 'pendingHint', APPROVED: 'approvedHint', REJECTED: 'rejectedHint', REVOKED: 'revokedHint'} as const)[application.status])}</p>
      {application.reviewReason && <div className="teacher-review-reason"><h3>{t('reviewReasonTitle')}</h3><p>{application.reviewReason}</p></div>}
      <dl className="teacher-status-dates"><div><dt>{t('createdAt')}</dt><dd>{formatDate(application.createdAt)}</dd></div>{application.reviewedAt && <div><dt>{t('reviewedAt')}</dt><dd>{formatDate(application.reviewedAt)}</dd></div>}</dl>
      {retryAt !== null && <p className="teacher-muted">{t('retryAt', {date: new Date(retryAt).toLocaleString(locale, {timeZone: 'Asia/Ho_Chi_Minh'})})}</p>}
      {application.status === 'APPROVED' && workspaceHref && <Button asChild><a href={localePath(workspaceHref, locale)}>{t('openTeacher')}<ArrowRight size={18} aria-hidden="true" /></a></Button>}
      {editable && !cooling && <Button type="button" onClick={() => document.getElementById('teacher-name')?.focus()}>{t('reapply')}<ArrowRight size={18} aria-hidden="true" /></Button>}
    </section>}
    {application && !editable && <details className="teacher-card teacher-submitted"><summary>{t('viewedApplication')}</summary><dl>
      <div><dt>{t('displayName')}</dt><dd>{application.displayName}</dd></div><div><dt>{t('organisation')}</dt><dd>{application.organisation}</dd></div>
      <div><dt>{t('role')}</dt><dd>{t(application.role)}</dd></div><div><dt>{t('isDeaf')}</dt><dd>{t(application.isDeaf === undefined ? 'unspecified' : application.isDeaf ? 'yes' : 'no')}</dd></div>
      <div><dt>{t('message')}</dt><dd className="teacher-message">{application.message || t('messageEmpty')}</dd></div>
    </dl></details>}
    {editable && <form onSubmit={submit} noValidate className="teacher-card teacher-form" aria-busy={busy}>
      <h2>{t('formTitle')}</h2><p className="teacher-muted">{t('requiredHint')}</p>
      {validation && <div ref={summary} tabIndex={-1} role="alert" className="teacher-error"><p>{t('validationSummary')}</p>{fieldErrors.displayName && <a href="#teacher-name">{t('nameRequired')}</a>}{fieldErrors.organisation && <a href="#teacher-organisation">{t('organisationRequired')}</a>}</div>}
      <fieldset disabled={busy}><legend>{t('identityGroup')}</legend><div className="teacher-field-grid">
      <div className="teacher-field"><label htmlFor="teacher-name">{t('displayName')} *</label>
      <input id="teacher-name" name="displayName" value={displayName} onChange={event => setDisplayName(event.target.value)} onBlur={() => setTouched(value => ({...value, displayName: true}))} aria-invalid={touched.displayName && fieldErrors.displayName} aria-describedby={touched.displayName && fieldErrors.displayName ? 'teacher-name-error' : undefined} required maxLength={80} autoComplete="name" />
      {touched.displayName && fieldErrors.displayName && <small id="teacher-name-error" className="teacher-error">{t('nameRequired')}</small>}</div>
      <div className="teacher-field"><label htmlFor="teacher-organisation">{t('organisation')} *</label>
      <input id="teacher-organisation" name="organisation" value={organisation} onChange={event => setOrganisation(event.target.value)} onBlur={() => setTouched(value => ({...value, organisation: true}))} aria-invalid={touched.organisation && fieldErrors.organisation} aria-describedby={touched.organisation && fieldErrors.organisation ? 'teacher-organisation-error' : undefined} required maxLength={120} autoComplete="organization" />
      {touched.organisation && fieldErrors.organisation && <small id="teacher-organisation-error" className="teacher-error">{t('organisationRequired')}</small>}</div>
      <div className="teacher-field"><label htmlFor="teacher-role">{t('role')} *</label>
      <select id="teacher-role" value={role} onChange={event => setRole(event.target.value as TeacherRole)} disabled={busy}>
        {(['TEACHER', 'ASSISTANT', 'INTERPRETER'] as const).map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select></div>
      <div className="teacher-field"><label htmlFor="teacher-deaf">{t('isDeaf')}</label>
      <select id="teacher-deaf" value={isDeaf} onChange={event => setIsDeaf(event.target.value)} disabled={busy}>
        <option value="">{t('unspecified')}</option><option value="true">{t('yes')}</option><option value="false">{t('no')}</option>
      </select></div></div></fieldset>
      <fieldset disabled={busy}><legend>{t('messageGroup')}</legend>
      <label htmlFor="teacher-message">{t('message')}</label>
      <textarea id="teacher-message" value={message} onChange={event => setMessage(event.target.value)} maxLength={500} rows={4} aria-describedby="teacher-message-hint" disabled={busy} />
      <small id="teacher-message-hint" className="teacher-muted">{t('messageHint')}</small>
      <small className="teacher-counter">{t('counter', {count: message.length})}</small></fieldset>
      <p className="teacher-privacy"><ShieldCheck size={20} aria-hidden="true" />{t('privacy')}</p>
      <Button type="submit" disabled={busy || cooling}><Send size={18} aria-hidden="true" />{t(busy ? 'sending' : application ? 'resubmit' : 'submit')}</Button>
    </form>}
  </div>;
}
