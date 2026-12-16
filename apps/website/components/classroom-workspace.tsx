'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useLocale} from 'next-intl';
import {useSearchParams} from 'next/navigation';
import {AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Copy, Plus, QrCode, Settings, ShieldCheck, Users} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {useRouter} from '../lib/i18n/app-navigation';
import {decodeClasses, decodeClassSummary, decodeCreatedClass, decodeMembers, decodeClassMutation, decodeRotatedCode, classJoinHref, type ClassSummary, type ClassMember} from '../lib/classroom';
import {
  countDueSoonAssignments,
  createPaginatedGuard,
  getAssignmentProgress,
  isRouteUnimplemented,
  listClassAssignments,
  pickMostRecentActiveAssignment,
  type TeacherAssignment,
  type TeacherAssignmentFilter,
  type TeacherAssignmentListSummary,
} from '../lib/homework';
import {useRealtime} from '../lib/realtime';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {useAppAccount} from './app-session-guard';
import {TeacherNavigation} from './teacher-workspace';
import {ClassFeedback, ClassDate, ClassPages, ClassroomQr, useClassAction} from './classroom-controls';
import {ConfirmDialog} from './confirm-dialog';
import {HomeworkTeacherTab} from './homework-teacher';
import {StudentProgressDrawer} from './homework-student-drawer';
import './classroom.css';

type Confirmation = {title: string; help: string; run: () => Promise<void>};
type DetailTab = 'ASSIGNMENTS' | 'ACTIVE' | 'PENDING' | 'INVITE';

function parseRequestedTab(value: string | null): DetailTab | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'students' || normalized === 'active' || normalized === 'hoc-sinh') return 'ACTIVE';
  if (normalized === 'requests' || normalized === 'pending' || normalized === 'yeu-cau') return 'PENDING';
  if (normalized === 'invite' || normalized === 'moi') return 'INVITE';
  if (normalized === 'assignments' || normalized === 'bai-tap') return 'ASSIGNMENTS';
  return undefined;
}

function mergeUniqueAssignments(existing: readonly TeacherAssignment[], incoming: readonly TeacherAssignment[]): TeacherAssignment[] {
  const seen = new Set(existing.map(item => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export function ClassroomWorkspace() {
  const t = useT('classroom'), {request} = useAppAccount(), router = useRouter();
  const query = useSearchParams(), selected = query.get('class'), requestedTab = parseRequestedTab(query.get('tab'));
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
    {selected && /^[a-f\d]{24}$/i.test(selected) ? <SelectedClass key={selected} id={selected} initialCode={createdCode?.id === selected ? createdCode.code : undefined} initialTab={requestedTab} consumeCode={() => setCreatedCode(undefined)} changed={reload} /> : <>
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
function SelectedClass({id, initialCode, initialTab, consumeCode, changed}: {id: string; initialCode?: string; initialTab?: DetailTab; consumeCode: () => void; changed: () => void}) {
  const t = useT('classroom'), router = useRouter();
  const {data, failed, reload} = useLearningPage(`/api/v1/classes/${id}`, decodeClassSummary);
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  useEffect(() => {if (data && initialCode) consumeCode();}, [data, initialCode, consumeCode]);
  return data ? <ClassDetails classroom={data} initialCode={initialCode} initialTab={initialTab} changed={() => {reload(); changed();}} /> : <><button className="teacher-secondary" type="button" onClick={() => router.push('/app/giao-vien/hoc-sinh')}>{t('back')}</button>{failed ? <LearningError message={t('loadFailed')} retry={reload} /> : <p role="status">{t('loading')}</p>}</>;
}
function ModeField({value = 'APPROVE'}: {value?: string}) {
  const t = useT('classroom');
  return <label>{t('mode')}<select name="joinMode" defaultValue={value}><option value="APPROVE">{t('APPROVE')}</option><option value="OPEN">{t('OPEN')}</option></select></label>;
}
function ClassDetails({classroom, initialCode, initialTab, changed}: {classroom: ClassSummary; initialCode?: string; initialTab?: DetailTab; changed: () => void}) {
  const t = useT('classroom'), locale = useLocale(), {request} = useAppAccount(), router = useRouter();
  const [code, setCode] = useState(initialCode);
  const resolvedInitialTab: DetailTab = initialCode
    ? 'INVITE'
    : initialTab && (initialTab !== 'INVITE' || classroom.status === 'ACTIVE')
      ? initialTab
      : 'ASSIGNMENTS';
  const [tab, updateTab] = useState<DetailTab>(resolvedInitialTab);
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<'ACTIVE' | 'PENDING'>(resolvedInitialTab === 'PENDING' ? 'PENDING' : 'ACTIVE');
  const [drawerMember, setDrawerMember] = useState<ClassMember>();
  const [memberSummaries, setMemberSummaries] = useState<Record<string, {done: number; total: number}>>({});
  const [pendingConsent, setPendingConsent] = useState<{revision: number; count: number | null}>({revision: -1, count: null});

  const setTab = (value: DetailTab) => {
    updateTab(value);
    if (value === 'ACTIVE' || value === 'PENDING') setState(value);
  };
  const tabs: readonly DetailTab[] = classroom.status === 'ACTIVE' ? ['ASSIGNMENTS', 'ACTIVE', 'PENDING', 'INVITE'] : ['ASSIGNMENTS', 'ACTIVE', 'PENDING'];
  const [confirm, setConfirm] = useState<Confirmation>(), [removed, setRemoved] = useState<string>();
  const action = useClassAction(), base = `/api/v1/classes/${classroom.id}` as const;

  const {data, busy, failed, reload} = useLearningPage(`${base}/members?state=${state}`, decodeMembers);
  const [hwFilter, setHwFilter] = useState<TeacherAssignmentFilter>('ALL');
  const [assignments, setAssignments] = useState<TeacherAssignment[]>();
  const [hwNextCursor, setHwNextCursor] = useState<string | null>(null);
  const [hwSummary, setHwSummary] = useState<TeacherAssignmentListSummary>();
  const [hwBusy, setHwBusy] = useState(true);
  const [hwLoadingMore, setHwLoadingMore] = useState(false);
  const [hwError, setHwError] = useState<'not_ready' | 'failed' | null>(null);
  const [hwLoadMoreFailed, setHwLoadMoreFailed] = useState(false);
  const [hwRevision, setHwRevision] = useState(0);
  const [hwLoadedRevision, setHwLoadedRevision] = useState(-1);
  const [hwGuard] = useState(createPaginatedGuard);
  const hwRevisionRef = useRef(0);
  useEffect(() => {
    hwRevisionRef.current = hwRevision;
  }, [hwRevision]);

  const boardPendingConsent = pendingConsent.revision === hwRevision ? pendingConsent.count : null;
  const handlePendingConsent = useCallback((count: number) => {
    setPendingConsent({revision: hwRevisionRef.current, count});
  }, []);

  const reloadAssignments = useCallback(() => {
    setMemberSummaries({});
    setPendingConsent({revision: -1, count: null});
    setHwRevision(v => v + 1);
  }, []);

  const serverStatus = hwFilter === 'ALL' ? undefined : hwFilter;

  useEffect(() => {
    const {gen, signal} = hwGuard.reset();
    setHwBusy(true);
    setHwLoadingMore(false);
    setHwError(null);
    setHwLoadMoreFailed(false);
    setHwNextCursor(null);
    void listClassAssignments(request, classroom.id, {status: serverStatus, signal})
      .then(result => {
        if (hwGuard.isCurrent(gen, signal)) {
          setAssignments(result.items);
          setHwNextCursor(result.nextCursor);
          setHwSummary(result.summary);
          setHwLoadedRevision(hwRevision);
        }
      })
      .catch(error => {
        if (hwGuard.isCurrent(gen, signal)) {
          setHwError(isRouteUnimplemented(error) ? 'not_ready' : 'failed');
        }
      })
      .finally(() => {if (hwGuard.isCurrent(gen, signal)) setHwBusy(false);});
    return () => hwGuard.invalidate();
  }, [hwGuard, request, classroom.id, serverStatus, hwRevision]);

  const loadMoreAssignments = useCallback(async () => {
    if (hwBusy || !hwNextCursor || hwLoadingMore) return;
    const cursor = hwNextCursor;
    const {gen, signal} = hwGuard.beginLoadMore();
    setHwLoadingMore(true);
    setHwLoadMoreFailed(false);
    try {
      const result = await listClassAssignments(request, classroom.id, {status: serverStatus, cursor, signal});
      if (!hwGuard.isCurrent(gen, signal)) return;
      setAssignments(prev => mergeUniqueAssignments(prev ?? [], result.items));
      setHwNextCursor(result.nextCursor);
      if (result.summary) setHwSummary(result.summary);
    } catch {
      if (!hwGuard.isCurrent(gen, signal)) return;
      setHwLoadMoreFailed(true);
    } finally {
      if (hwGuard.isCurrent(gen, signal)) setHwLoadingMore(false);
    }
  }, [hwBusy, hwNextCursor, hwLoadingMore, hwGuard, request, classroom.id, serverStatus]);

  const activeAssignmentForConsent = useMemo(
    () => (hwFilter === 'ALL' || hwFilter === 'ACTIVE' ? pickMostRecentActiveAssignment(assignments) : undefined),
    [assignments, hwFilter],
  );
  const canQueryActiveAssignment =
    hwError === null &&
    (activeAssignmentForConsent !== undefined ||
      (classroom.assignmentCount !== 0 &&
        (hwFilter === 'OVERDUE' || hwFilter === 'CANCELLED' || hwNextCursor !== null)));

  useEffect(() => {
    if (tab !== 'ACTIVE' || hwBusy || hwLoadedRevision !== hwRevision || pendingConsent.revision === hwRevision) return;
    if (!canQueryActiveAssignment) return;
    const controller = new AbortController();
    void (async () => {
      const targetId =
        activeAssignmentForConsent?.id ??
        pickMostRecentActiveAssignment(
          (await listClassAssignments(request, classroom.id, {status: 'ACTIVE', limit: 1, signal: controller.signal})).items,
        )?.id;
      if (controller.signal.aborted) return;
      if (!targetId) {
        setPendingConsent({revision: hwRevision, count: null});
        return;
      }
      const board = await getAssignmentProgress(request, classroom.id, targetId, {limit: 1, signal: controller.signal});
      if (!controller.signal.aborted) {
        setPendingConsent({revision: hwRevision, count: board.summary.pendingConsent});
      }
    })().catch(() => {
      if (!controller.signal.aborted) {
        setPendingConsent({revision: hwRevision, count: null});
      }
    });
    return () => controller.abort();
  }, [
    tab,
    hwBusy,
    hwLoadedRevision,
    hwRevision,
    pendingConsent.revision,
    canQueryActiveAssignment,
    activeAssignmentForConsent?.id,
    request,
    classroom.id,
  ]);

  useRealtime(event => {if (event === 'classroom' || event === 'refetch') {reload(); reloadAssignments();}});
  const refresh = () => {reload(); reloadAssignments(); changed();};
  const href = code ? classJoinHref(code, locale) : undefined;
  const fullHref = href && typeof window !== 'undefined' ? new URL(href, window.location.origin).href : undefined;
  const active = classroom.status === 'ACTIVE';

  const activeAssignmentsCount = useMemo(() => {
    if (classroom.assignmentCount !== undefined) return classroom.assignmentCount;
    if (hwSummary?.active !== undefined) return hwSummary.active;
    if (hwFilter === 'ALL' && hwNextCursor === null && assignments) {
      return assignments.filter(item => item.status === 'ACTIVE').length;
    }
    return undefined;
  }, [classroom.assignmentCount, hwSummary?.active, hwFilter, hwNextCursor, assignments]);

  const dueSoonCount = useMemo(() => {
    if (classroom.dueSoonCount !== undefined) return classroom.dueSoonCount;
    if (hwFilter === 'ALL' && hwNextCursor === null && assignments) {
      return countDueSoonAssignments(assignments);
    }
    return undefined;
  }, [classroom.dueSoonCount, hwFilter, hwNextCursor, assignments]);

  const handleMemberSummaryLoaded = useCallback((memberId: string, summary: {done: number; total: number}) => {
    setMemberSummaries(prev => {
      const existing = prev[memberId];
      if (existing && existing.done === summary.done && existing.total === summary.total) return prev;
      return {...prev, [memberId]: summary};
    });
  }, []);

  const panelIdFor = (value: DetailTab) => (value === 'ASSIGNMENTS' ? 'class-panel-ASSIGNMENTS' : value === 'INVITE' ? 'class-panel-INVITE' : 'class-panel-members');

  return <><header className="class-detail-header class-detail-compact">
      <div className="class-detail-top-bar">
        <button className="teacher-back-link class-back" type="button" onClick={() => router.push('/app/giao-vien/hoc-sinh')}><ArrowLeft size={16} aria-hidden="true" />{t('back')}</button>
        {active && <div className="class-header-actions">
          <button className="teacher-secondary" type="button" onClick={() => setTab('INVITE')}><QrCode size={15} aria-hidden="true" />{t('joinCodeAction')}</button>
          <button className="teacher-secondary" type="button" aria-expanded={editing} onClick={() => setEditing(value => !value)}><Settings size={15} aria-hidden="true" />{t('settings')}</button>
        </div>}
      </div>
      <div className="class-detail-identity">
        <div>
          <h1>{classroom.name}</h1>
          <p>{classroom.description || t(classroom.joinMode)}</p>
        </div>
        <div className="class-badges">
          <span>{t('studentCount', {count: classroom.studentCount})}</span>
          <span className={classroom.pendingCount > 0 ? 'class-pending' : undefined}>{t('pendingCount', {count: classroom.pendingCount})}</span>
          {dueSoonCount !== undefined && <span className={dueSoonCount > 0 ? 'class-due-soon' : undefined}>{t('dueSoonCount', {count: dueSoonCount})}</span>}
          {!active && <span>{t('ARCHIVED')}</span>}
        </div>
      </div>
    </header>
    <ClassFeedback action={action} />
    {removed && <div className="class-notice"><p>{t('removed')}</p><button type="button" className="teacher-secondary" disabled={action.busy} onClick={() => {void action.run(async () => {await request(`${base}/members/${removed}/restore`, decodeClassMutation, {method: 'POST', body: {}}); setRemoved(undefined); action.setNotice(t('restored')); refresh();});}}>{t('restore')}</button></div>}
    {editing && <form className="class-form class-panel" onSubmit={event => {event.preventDefault(); const form = new FormData(event.currentTarget); void action.run(async () => {
      await request(base, decodeClassMutation, {method: 'PATCH', body: {name: String(form.get('name')).trim(), description: String(form.get('description')).trim(), joinMode: form.get('joinMode')}}); setEditing(false); refresh(); action.setNotice(t('saved'));
    });}}><h2>{t('settings')}</h2><label>{t('name')}<input name="name" required maxLength={80} defaultValue={classroom.name} /></label><label>{t('description')}<textarea name="description" maxLength={300} defaultValue={classroom.description} /></label><ModeField value={classroom.joinMode} /><div className="class-actions"><button className="teacher-primary" type="submit" disabled={action.busy}>{t('save')}</button><button className="teacher-secondary" type="button" onClick={() => setEditing(false)}>{t('cancel')}</button><button className="class-danger" type="button" onClick={() => setConfirm({title: t('archive'), help: t('archiveConfirm'), run: async () => {await request(`${base}/archive`, decodeClassMutation, {method: 'POST', body: {}}); setCode(undefined); setTab('ASSIGNMENTS'); setEditing(false); refresh();}})}>{t('archive')}</button></div></form>}
    <div className="class-detail-tabs" role="tablist" aria-label={t('manage')}>{tabs.map(value => <button type="button" role="tab" key={value} id={`class-tab-${value}`} aria-selected={tab === value} aria-controls={panelIdFor(value)} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
      const index = tabs.indexOf(value);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : undefined;
      if (next === undefined) return;
      event.preventDefault(); setTab(tabs[next]); document.getElementById(`class-tab-${tabs[next]}`)?.focus();
    }}>{t(value === 'ASSIGNMENTS' ? 'assignmentsTab' : value === 'ACTIVE' ? 'studentsTab' : value === 'PENDING' ? 'requestsTab' : 'inviteTab')}{value !== 'INVITE' && (value !== 'ASSIGNMENTS' || activeAssignmentsCount !== undefined) && <span className="class-tab-count">{value === 'ASSIGNMENTS' ? activeAssignmentsCount : value === 'ACTIVE' ? classroom.studentCount : classroom.pendingCount}</span>}</button>)}</div>

    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Tab panels must be reachable when their content has no focusable controls. */}
    <section className="class-assignments-panel" role="tabpanel" id="class-panel-ASSIGNMENTS" aria-labelledby="class-tab-ASSIGNMENTS" tabIndex={0} hidden={tab !== 'ASSIGNMENTS'}>
      <HomeworkTeacherTab
        classId={classroom.id}
        active={active}
        assignments={assignments}
        filter={hwFilter}
        onFilterChange={setHwFilter}
        summary={hwSummary}
        classAssignmentCount={classroom.assignmentCount}
        nextCursor={hwNextCursor}
        busy={hwBusy}
        loadingMore={hwLoadingMore}
        loadMoreFailed={hwLoadMoreFailed}
        errorKind={hwError}
        reload={reloadAssignments}
        onLoadMore={() => {void loadMoreAssignments();}}
        onPendingConsent={handlePendingConsent}
      />
    </section>

    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Tab panels must be reachable when their content has no focusable controls. */}
    <section className="class-panel class-members" role="tabpanel" id="class-panel-members" aria-labelledby={`class-tab-${state}`} tabIndex={0} hidden={tab !== 'ACTIVE' && tab !== 'PENDING'}>
      <p className="class-muted class-privacy-note class-privacy-compact"><ShieldCheck size={15} aria-hidden="true" /><span>{t('privacyNoteShort')}</span></p>
      {state === 'ACTIVE' && boardPendingConsent !== null && boardPendingConsent > 0 && <div className="class-notice hw-consent-notice" role="status" data-testid="members-pending-consent"><AlertTriangle size={15} aria-hidden="true" /><span>{t('pendingConsentNotice', {count: boardPendingConsent})}</span></div>}
      {busy && <p role="status">{t('loading')}</p>}{failed && <LearningError message={t('loadFailed')} retry={() => {reload(); reloadAssignments();}} />}
      {data && !data.items.length && <div className="class-empty class-empty-small"><Users size={36} aria-hidden="true" /><p>{t(state === 'ACTIVE' ? 'noMembers' : 'noPending')}</p></div>}
      <ul className="class-member-list">{data?.items.map(member => <MemberRow key={member.memberId} member={member} active={active} busy={action.busy} summary={memberSummaries[member.memberId]}
        onInspect={member.state === 'ACTIVE' ? () => setDrawerMember(member) : undefined}
        save={(displayName, note) => action.run(async () => {
        await request(`${base}/members/${member.memberId}`, decodeClassMutation, {method: 'PATCH', body: {displayName: displayName.trim() || null, note: note.trim()}}); refresh(); return true;
      })} approve={() => {void action.run(async () => {await request(`${base}/members/${member.memberId}/approve`, decodeClassMutation, {method: 'POST', body: {}}); refresh();});}}
      remove={(reject = false) => setConfirm({title: t(reject ? 'reject' : 'remove'), help: t(reject ? 'reject' : 'removeConfirm'), run: async () => {
        await request(`${base}/members/${member.memberId}${reject ? '/reject' : ''}`, decodeClassMutation, {method: reject ? 'POST' : 'DELETE', body: {}}); if (!reject) setRemoved(member.memberId); refresh();
      }})} />)}</ul></section>

      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keep the invitation tab panel in the same keyboard sequence as the member panel. */}
      {active && <div className="class-invite-grid" role="tabpanel" id="class-panel-INVITE" aria-labelledby="class-tab-INVITE" tabIndex={0} hidden={tab !== 'INVITE'}><section className="class-panel class-code"><h2>{t('codeTitle')}</h2><p>{t('codeHelp')}</p>{code && fullHref && <><strong className="class-code-value">{code}</strong><ClassroomQr href={fullHref} /><p>{t('codePrivate')}</p><input className="class-copy-url" aria-label={t('copy')} readOnly value={fullHref} onFocus={event => event.currentTarget.select()} /><button className="teacher-secondary" type="button" onClick={() => {void navigator.clipboard.writeText(fullHref).then(() => action.setNotice(t('copied')), () => action.setNotice(t('copyFailed')));}}><Copy size={16} aria-hidden="true" />{t('copy')}</button></>}
        {!classroom.joinCodeActive && <p>{t('codeDisabled')}</p>}<p className="class-muted">{t('codeExpiry')}</p><div className="class-actions"><button className="teacher-primary" type="button" disabled={action.busy} onClick={() => {void action.run(async () => {setCode(await request(`${base}/join-code`, decodeRotatedCode, {method: 'POST', body: {}})); changed();});}}>{t('rotate')}</button>{classroom.joinCodeActive && <button className="teacher-secondary" type="button" disabled={action.busy} onClick={() => {void action.run(async () => {await request(`${base}/join-code`, decodeClassMutation, {method: 'DELETE', body: {}}); setCode(undefined); changed();});}}>{t('disable')}</button>}</div></section>
        <form className="class-panel class-form" onSubmit={event => {event.preventDefault(); const form = event.currentTarget, identifier = new FormData(form).get('identifier'); void action.run(async () => {await request(`${base}/invitations`, decodeClassMutation, {method: 'POST', body: {identifier}}); form.reset(); action.setNotice(t('invited'));});}}><h2>{t('inviteTitle')}</h2><p>{t('inviteHelp')}</p><label>{t('email')}<input name="identifier" type="email" required maxLength={254} autoComplete="off" /></label><button type="submit" className="teacher-primary" disabled={action.busy}>{t('invite')}</button></form></div>}
    {drawerMember && <StudentProgressDrawer classId={classroom.id} member={drawerMember} onSummaryLoaded={handleMemberSummaryLoaded} onClose={() => setDrawerMember(undefined)} />}
    {confirm && <ConfirmDialog title={confirm.title} description={confirm.help} confirmLabel={confirm.title} cancelLabel={t('cancel')} closeLabel={t('cancel')} busyLabel={t('saving')} busy={action.busy} error={action.error} tone="destructive" close={() => setConfirm(undefined)} confirm={event => {event.preventDefault(); void action.run(async () => {await confirm.run(); setConfirm(undefined);});}} />}
  </>;
}
function MemberRow({member, active, busy, summary, onInspect, save, approve, remove}: {
  member: ClassMember; active: boolean; busy: boolean; summary?: {done: number; total: number};
  onInspect?: () => void;
  save: (name: string, note: string) => Promise<unknown>; approve: () => void; remove: (reject?: boolean) => void;
}) {
  const t = useT('classroom'), [editing, setEditing] = useState(false);
  return <li className="class-member">
    <div className="class-member-row">
      {onInspect ? (
        <button type="button" className="class-member-summary class-member-trigger" onClick={onInspect} aria-label={t('hwViewStudentWork', {name: member.displayName})}>
          <span className="class-avatar" aria-hidden="true">{member.displayName.slice(0, 1).toUpperCase()}</span>
          <span className="class-member-info">
            <span className="class-member-title-row">
              <strong>{member.displayName}</strong>
              {member.state === 'ACTIVE' && (
                summary ? (
                  <span className="hw-member-summary-pill" data-testid={`member-summary-${member.memberId}`}>
                    {t('hwMemberProgress', {done: summary.done, total: summary.total})}
                  </span>
                ) : (
                  <span
                    className="hw-member-summary-pill hw-member-summary-unknown"
                    data-testid={`member-summary-${member.memberId}`}
                    title={t('hwMemberProgressUnknown')}
                  >
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t('hwMemberProgressUnknown')}</span>
                  </span>
                )
              )}
            </span>
            <ClassDate value={member.joinedAt} />
            {member.note && <span className="class-muted class-member-note">{member.note}</span>}
          </span>
          <ChevronRight size={16} className="class-member-chevron" aria-hidden="true" />
        </button>
      ) : (
        <div className="class-member-summary">
          <span className="class-avatar" aria-hidden="true">{member.displayName.slice(0, 1).toUpperCase()}</span>
          <div className="class-member-info"><h3>{member.displayName}</h3><ClassDate value={member.joinedAt} />{member.note && <p className="class-muted class-member-note">{member.note}</p>}</div>
        </div>
      )}
      <div className="class-member-end">
        <span className="class-state" data-state={member.state}>{t(member.state)}</span>
        {active && <div className="class-actions class-member-actions">{member.state === 'PENDING' ? <><button className="teacher-primary" type="button" disabled={busy} onClick={approve}><Check size={16} aria-hidden="true" />{t('approve')}</button><button className="teacher-secondary" type="button" disabled={busy} onClick={() => remove(true)}>{t('reject')}</button></> : <button className="teacher-secondary" type="button" onClick={() => setEditing(value => !value)}>{t('edit')}</button>}<button className="class-danger" type="button" disabled={busy} onClick={() => remove()}>{t('remove')}</button></div>}
      </div>
    </div>
    {editing && <form className="class-form class-member-edit" onSubmit={event => {event.preventDefault(); const form = new FormData(event.currentTarget); void save(String(form.get('displayName')), String(form.get('note'))).then(result => {if (result) setEditing(false);});}}><label>{t('label')}<input name="displayName" maxLength={40} defaultValue={member.displayName} pattern="[^@]*" /></label><small>{t('labelHelp')}</small><label>{t('note')}<textarea name="note" maxLength={300} defaultValue={member.note} /></label><div className="class-actions"><button className="teacher-primary" type="submit" disabled={busy}>{t('save')}</button><button className="teacher-secondary" type="button" onClick={() => setEditing(false)}>{t('cancel')}</button></div></form>}
  </li>;
}
