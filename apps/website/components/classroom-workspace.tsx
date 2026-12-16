'use client';
import {useEffect, useRef, useState} from 'react';
import {useLocale} from 'next-intl';
import {useSearchParams} from 'next/navigation';
import {ArrowLeft, ArrowRight, BookOpen, Check, Copy, Plus, ShieldCheck, Users} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {useRouter} from '../lib/i18n/app-navigation';
import {decodeClasses, decodeClassSummary, decodeCreatedClass, decodeMembers, decodeClassMutation, decodeRotatedCode, classJoinHref, type ClassSummary, type ClassMember} from '../lib/classroom';
import {useRealtime} from '../lib/realtime';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {useAppAccount} from './app-session-guard';
import {TeacherNavigation} from './teacher-workspace';
import {ClassFeedback, ClassDate, ClassPages, ClassroomQr, useClassAction} from './classroom-controls';
import {ConfirmDialog} from './confirm-dialog';
import './classroom.css';

type Confirmation = {title: string; help: string; run: () => Promise<void>};
export function ClassroomWorkspace() {
  const t = useT('classroom'), {request} = useAppAccount(), router = useRouter();
  const query = useSearchParams(), selected = query.get('class');
  const [creating, setCreating] = useState(false), [createdCode, setCreatedCode] = useState<{id: string; code: string}>();
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const {data, busy, failed, reload} = useLearningPage(`/api/v1/classes${cursor ? `?cursor=${cursor}` : ''}`, decodeClasses);
  const action = useClassAction();
  const nextCursor = data?.nextCursor;
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  const createForm = useRef<HTMLFormElement>(null);
  useEffect(() => {if (creating) createForm.current?.querySelector('input')?.focus();}, [creating]);
  return <div className="teacher-workspace class-workspace"><TeacherNavigation />
    {selected && /^[a-f\d]{24}$/i.test(selected) ? <SelectedClass key={selected} id={selected} initialCode={createdCode?.id === selected ? createdCode.code : undefined} consumeCode={() => setCreatedCode(undefined)} changed={reload} /> : <>
      <header className="class-page-heading class-header-card"><div><h1>{t('title')}</h1><p>{t('intro')}</p></div>
        <button className="teacher-primary" type="button" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />{t('create')}</button></header>
      {busy && <p role="status">{t('loading')}</p>}{failed && <LearningError message={t('loadFailed')} retry={reload} />}
      <div className="class-overview-grid"><section className="class-list" aria-label={t('title')}>
        {data && !data.items.length && <div className="class-empty"><span className="class-illustration"><BookOpen size={46} aria-hidden="true" /><Users size={28} aria-hidden="true" /></span><h2>{t('emptyTitle')}</h2><p>{t('empty')}</p><button className="teacher-primary" type="button" onClick={() => setCreating(true)}><Plus size={18} aria-hidden="true" />{t('create')}</button></div>}
        {data?.items.map(item => <article className="class-card" key={item.id}><div className="class-card-icon"><Users size={24} aria-hidden="true" /></div><div className="class-card-body"><h2>{item.name}</h2><p>{item.description || t(item.joinMode)}</p><div className="class-badges"><span>{t('studentCount', {count: item.studentCount})}</span>{item.pendingCount > 0 && <span className="class-pending">{t('pendingCount', {count: item.pendingCount})}</span>}{item.status === 'ARCHIVED' && <span>{t('ARCHIVED')}</span>}</div></div><button className="teacher-secondary" type="button" onClick={() => {setCreating(false); router.push(`/app/giao-vien/hoc-sinh?class=${item.id}`);}}>{t('manage')}<ArrowRight size={18} aria-hidden="true" /></button></article>)}
        <ClassPages busy={busy} previous={cursors.length ? () => setCursors(rows => rows.slice(0, -1)) : undefined} next={nextCursor ? () => setCursors(rows => [...rows, nextCursor]) : undefined} />
      </section><aside className="class-side-card"><ShieldCheck size={28} aria-hidden="true" /><h2>{t('privacy')}</h2><p>{t('privacyHelp')}</p></aside></div>
      {creating && <form ref={createForm} className="class-form class-panel" aria-label={t('create')} aria-busy={action.busy} onSubmit={event => {
        event.preventDefault(); const form = new FormData(event.currentTarget);
        void action.run(async () => {const result = await request('/api/v1/classes', decodeCreatedClass, {method: 'POST', body: {name: String(form.get('name')).trim(), description: String(form.get('description')).trim(), joinMode: form.get('joinMode')}});
          setCreatedCode({id: result.classroom.id, code: result.code}); setCreating(false); reload(); router.push(`/app/giao-vien/hoc-sinh?class=${result.classroom.id}`);
        });
      }}><h2>{t('create')}</h2><p>{t('createHelp')}</p><label>{t('name')}<input name="name" required maxLength={80} autoComplete="off" /></label><label>{t('description')}<textarea name="description" maxLength={300} rows={2} /></label><ModeField /><div className="class-actions"><button className="teacher-primary" type="submit" disabled={action.busy}>{t(action.busy ? 'saving' : 'createSubmit')}</button><button className="teacher-secondary" type="button" onClick={() => setCreating(false)}>{t('cancel')}</button></div><ClassFeedback action={action} /></form>}
    </>}
  </div>;
}
function SelectedClass({id, initialCode, consumeCode, changed}: {id: string; initialCode?: string; consumeCode: () => void; changed: () => void}) {
  const t = useT('classroom'), router = useRouter();
  const {data, failed, reload} = useLearningPage(`/api/v1/classes/${id}`, decodeClassSummary);
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  useEffect(() => {if (data && initialCode) consumeCode();}, [data, initialCode, consumeCode]);
  return data ? <ClassDetails classroom={data} initialCode={initialCode} changed={() => {reload(); changed();}} /> : <><button className="teacher-secondary" type="button" onClick={() => router.push('/app/giao-vien/hoc-sinh')}>{t('back')}</button>{failed ? <LearningError message={t('loadFailed')} retry={reload} /> : <p role="status">{t('loading')}</p>}</>;
}
function ModeField({value = 'APPROVE'}: {value?: string}) {
  const t = useT('classroom');
  return <label>{t('mode')}<select name="joinMode" defaultValue={value}><option value="APPROVE">{t('APPROVE')}</option><option value="OPEN">{t('OPEN')}</option></select></label>;
}
function ClassDetails({classroom, initialCode, changed}: {classroom: ClassSummary; initialCode?: string; changed: () => void}) {
  const t = useT('classroom'), locale = useLocale(), {request} = useAppAccount(), router = useRouter();
  const [code, setCode] = useState(initialCode), [tab, updateTab] = useState<'ACTIVE' | 'PENDING' | 'INVITE'>(initialCode ? 'INVITE' : 'ACTIVE'), [editing, setEditing] = useState(false);
  const [state, setState] = useState<'ACTIVE' | 'PENDING'>('ACTIVE');
  const setTab = (value: typeof tab) => {updateTab(value); if (value !== 'INVITE') setState(value);};
  const tabs = classroom.status === 'ACTIVE' ? ['ACTIVE', 'PENDING', 'INVITE'] as const : ['ACTIVE', 'PENDING'] as const;
  const [confirm, setConfirm] = useState<Confirmation>(), [removed, setRemoved] = useState<string>();
  const action = useClassAction(), base = `/api/v1/classes/${classroom.id}` as const;
  const {data, busy, failed, reload} = useLearningPage(`${base}/members?state=${state}`, decodeMembers);
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  const refresh = () => {reload(); changed();};
  const href = code ? classJoinHref(code, locale) : undefined;
  const fullHref = href && typeof window !== 'undefined' ? new URL(href, window.location.origin).href : undefined;
  const active = classroom.status === 'ACTIVE';
  return <><header className="class-detail-header">
      <button className="teacher-back-link class-back" type="button" onClick={() => router.push('/app/giao-vien/hoc-sinh')}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button>
      <div className="class-page-heading">
        <div>
          <h1>{classroom.name}</h1>
          <p>{classroom.description || t(classroom.joinMode)}</p>
          <div className="class-badges"><span>{t('studentCount', {count: classroom.studentCount})}</span><span className={classroom.pendingCount > 0 ? 'class-pending' : undefined}>{t('pendingCount', {count: classroom.pendingCount})}</span>{!active && <span>{t('ARCHIVED')}</span>}</div>
        </div>
        {active && <button className="teacher-secondary" type="button" onClick={() => setEditing(value => !value)}>{t('settings')}</button>}
      </div>
    </header>
    <ClassFeedback action={action} />
    {removed && <div className="class-notice"><p>{t('removed')}</p><button type="button" className="teacher-secondary" disabled={action.busy} onClick={() => {void action.run(async () => {await request(`${base}/members/${removed}/restore`, decodeClassMutation, {method: 'POST', body: {}}); setRemoved(undefined); action.setNotice(t('restored')); refresh();});}}>{t('restore')}</button></div>}
    {editing && <form className="class-form class-panel" onSubmit={event => {event.preventDefault(); const form = new FormData(event.currentTarget); void action.run(async () => {
      await request(base, decodeClassMutation, {method: 'PATCH', body: {name: String(form.get('name')).trim(), description: String(form.get('description')).trim(), joinMode: form.get('joinMode')}}); setEditing(false); refresh(); action.setNotice(t('saved'));
    });}}><h2>{t('settings')}</h2><label>{t('name')}<input name="name" required maxLength={80} defaultValue={classroom.name} /></label><label>{t('description')}<textarea name="description" maxLength={300} defaultValue={classroom.description} /></label><ModeField value={classroom.joinMode} /><div className="class-actions"><button className="teacher-primary" type="submit" disabled={action.busy}>{t('save')}</button><button className="teacher-secondary" type="button" onClick={() => setEditing(false)}>{t('cancel')}</button><button className="class-danger" type="button" onClick={() => setConfirm({title: t('archive'), help: t('archiveConfirm'), run: async () => {await request(`${base}/archive`, decodeClassMutation, {method: 'POST', body: {}}); setCode(undefined); setTab('ACTIVE'); setEditing(false); refresh();}})}>{t('archive')}</button></div></form>}
    <div className="class-detail-tabs" role="tablist" aria-label={t('manage')}>{tabs.map(value => <button type="button" role="tab" key={value} id={`class-tab-${value}`} aria-selected={tab === value} aria-controls={value === 'INVITE' ? 'class-panel-INVITE' : 'class-panel-members'} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
      const index = (tabs as readonly string[]).indexOf(value);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : undefined;
      if (next === undefined) return;
      event.preventDefault(); setTab(tabs[next]); document.getElementById(`class-tab-${tabs[next]}`)?.focus();
    }}>{t(value === 'ACTIVE' ? 'studentsTab' : value === 'PENDING' ? 'requestsTab' : 'inviteTab')}{value !== 'INVITE' && <span className="class-tab-count">{value === 'ACTIVE' ? classroom.studentCount : classroom.pendingCount}</span>}</button>)}</div>
    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Tab panels must be reachable when their content has no focusable controls. */}
    <section className="class-panel class-members" role="tabpanel" id="class-panel-members" aria-labelledby={`class-tab-${state}`} tabIndex={0} hidden={tab === 'INVITE'}>
      <p className="class-muted class-privacy-note">{t('privacyHelp')}</p>{busy && <p role="status">{t('loading')}</p>}{failed && <LearningError message={t('loadFailed')} retry={reload} />}
      {data && !data.items.length && <div className="class-empty class-empty-small"><Users size={36} aria-hidden="true" /><p>{t(state === 'ACTIVE' ? 'noMembers' : 'noPending')}</p></div>}
      <ul className="class-member-list">{data?.items.map(member => <MemberRow key={member.memberId} member={member} active={active} busy={action.busy} save={(displayName, note) => action.run(async () => {
        await request(`${base}/members/${member.memberId}`, decodeClassMutation, {method: 'PATCH', body: {displayName: displayName.trim() || null, note: note.trim()}}); refresh(); return true;
      })} approve={() => {void action.run(async () => {await request(`${base}/members/${member.memberId}/approve`, decodeClassMutation, {method: 'POST', body: {}}); refresh();});}}
      remove={(reject = false) => setConfirm({title: t(reject ? 'reject' : 'remove'), help: t(reject ? 'reject' : 'removeConfirm'), run: async () => {
        await request(`${base}/members/${member.memberId}${reject ? '/reject' : ''}`, decodeClassMutation, {method: reject ? 'POST' : 'DELETE', body: {}}); if (!reject) setRemoved(member.memberId); refresh();
      }})} />)}</ul></section>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keep the invitation tab panel in the same keyboard sequence as the member panel. */}
      {active && <div className="class-invite-grid" role="tabpanel" id="class-panel-INVITE" aria-labelledby="class-tab-INVITE" tabIndex={0} hidden={tab !== 'INVITE'}><section className="class-panel class-code"><h2>{t('codeTitle')}</h2><p>{t('codeHelp')}</p>{code && fullHref && <><strong className="class-code-value">{code}</strong><ClassroomQr href={fullHref} /><p>{t('codePrivate')}</p><input className="class-copy-url" aria-label={t('copy')} readOnly value={fullHref} onFocus={event => event.currentTarget.select()} /><button className="teacher-secondary" type="button" onClick={() => {void navigator.clipboard.writeText(fullHref).then(() => action.setNotice(t('copied')), () => action.setNotice(t('copyFailed')));}}><Copy size={16} aria-hidden="true" />{t('copy')}</button></>}
        {!classroom.joinCodeActive && <p>{t('codeDisabled')}</p>}<p className="class-muted">{t('codeExpiry')}</p><div className="class-actions"><button className="teacher-primary" type="button" disabled={action.busy} onClick={() => {void action.run(async () => {setCode(await request(`${base}/join-code`, decodeRotatedCode, {method: 'POST', body: {}})); changed();});}}>{t('rotate')}</button>{classroom.joinCodeActive && <button className="teacher-secondary" type="button" disabled={action.busy} onClick={() => {void action.run(async () => {await request(`${base}/join-code`, decodeClassMutation, {method: 'DELETE', body: {}}); setCode(undefined); changed();});}}>{t('disable')}</button>}</div></section>
        <form className="class-panel class-form" onSubmit={event => {event.preventDefault(); const form = event.currentTarget, identifier = new FormData(form).get('identifier'); void action.run(async () => {await request(`${base}/invitations`, decodeClassMutation, {method: 'POST', body: {identifier}}); form.reset(); action.setNotice(t('invited'));});}}><h2>{t('inviteTitle')}</h2><p>{t('inviteHelp')}</p><label>{t('email')}<input name="identifier" type="email" required maxLength={254} autoComplete="off" /></label><button type="submit" className="teacher-primary" disabled={action.busy}>{t('invite')}</button></form></div>}
    {confirm && <ConfirmDialog title={confirm.title} description={confirm.help} confirmLabel={confirm.title} cancelLabel={t('cancel')} closeLabel={t('cancel')} busyLabel={t('saving')} busy={action.busy} error={action.error} tone="destructive" close={() => setConfirm(undefined)} confirm={event => {event.preventDefault(); void action.run(async () => {await confirm.run(); setConfirm(undefined);});}} />}
  </>;
}
function MemberRow({member, active, busy, save, approve, remove}: {member: ClassMember; active: boolean; busy: boolean; save: (name: string, note: string) => Promise<unknown>; approve: () => void; remove: (reject?: boolean) => void}) {
  const t = useT('classroom'), [editing, setEditing] = useState(false);
  return <li className="class-member">
    <div className="class-member-row">
      <div className="class-member-summary">
        <span className="class-avatar" aria-hidden="true">{member.displayName.slice(0, 1)}</span>
        <div className="class-member-info"><h3>{member.displayName}</h3><ClassDate value={member.joinedAt} />{member.note && <p className="class-muted class-member-note">{member.note}</p>}</div>
      </div>
      <div className="class-member-end">
        <span className="class-state" data-state={member.state}>{t(member.state)}</span>
        {active && <div className="class-actions class-member-actions">{member.state === 'PENDING' ? <><button className="teacher-primary" type="button" disabled={busy} onClick={approve}><Check size={16} aria-hidden="true" />{t('approve')}</button><button className="teacher-secondary" type="button" disabled={busy} onClick={() => remove(true)}>{t('reject')}</button></> : <button className="teacher-secondary" type="button" onClick={() => setEditing(value => !value)}>{t('edit')}</button>}<button className="class-danger" type="button" disabled={busy} onClick={() => remove()}>{t('remove')}</button></div>}
      </div>
    </div>
    {editing && <form className="class-form class-member-edit" onSubmit={event => {event.preventDefault(); const form = new FormData(event.currentTarget); void save(String(form.get('displayName')), String(form.get('note'))).then(result => {if (result) setEditing(false);});}}><label>{t('label')}<input name="displayName" maxLength={40} defaultValue={member.displayName} pattern="[^@]*" /></label><small>{t('labelHelp')}</small><label>{t('note')}<textarea name="note" maxLength={300} defaultValue={member.note} /></label><div className="class-actions"><button className="teacher-primary" type="submit" disabled={busy}>{t('save')}</button><button className="teacher-secondary" type="button" onClick={() => setEditing(false)}>{t('cancel')}</button></div></form>}
  </li>;
}
