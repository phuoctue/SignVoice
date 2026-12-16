"use client";

import { ArrowRight, BookOpen, Check, Clock3, GraduationCap, Monitor, MoreHorizontal, Play, Plus, Share2, ShieldAlert } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAppAccount } from "./app-session-guard";
import { AppLink } from "./app-link";
import { ClassRequestsBadge, CollectionRequestsBadge } from "./navigation-counts";
import { useT } from "../lib/i18n/client";
import { usePathname } from "../lib/i18n/app-navigation";
import { canTeach, collectionInitials, decodeTeacherSession, teacherCardDestinations, teacherProgress, type TeacherCardMode, type TeacherSession } from "../lib/teacher-workspace";
import { decodeTeacherApplication, teacherRetryAt } from "../lib/teacher-application";
import {useRealtime} from '../lib/realtime';
import {TeacherOnboarding} from './classroom-controls';
import {decodeGrantedCollections, decodeTeachingLesson} from '../lib/collection-teaching';
import { decodeCollections } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data";
import { useLearningPage } from "../app/(app)/app/tu-dien/use-learning-page";
import { LearningError, LearningPager } from "../app/(app)/app/tu-dien/learn-controls";
import "./teacher-workspace.css";
import './collection-teaching.css';
import './classroom.css';

export function useCoalescedRealtimeReload(
  invalidateEvent: 'collection-teaching' | 'teacher-application',
  busy: boolean,
  loadedAt: Date | undefined,
  reload: () => void,
) {
  const state = useRef({ busy, loadedAt, reload, lastStarted: Date.now(), pendingInvalidate: false });
  useEffect(() => {
    state.current.reload = reload;
  }, [reload]);
  useEffect(() => {
    if (busy && !state.current.busy) state.current.lastStarted = Date.now();
    state.current.busy = busy;
    state.current.loadedAt = loadedAt;
    if (!busy && state.current.pendingInvalidate && (typeof document === 'undefined' || !document.hidden)) {
      state.current.pendingInvalidate = false;
      state.current.lastStarted = Date.now();
      state.current.reload();
    }
  }, [busy, loadedAt]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisible = () => {
      if (!document.hidden && !state.current.busy && state.current.pendingInvalidate) {
        state.current.pendingInvalidate = false;
        state.current.lastStarted = Date.now();
        state.current.reload();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  useRealtime(event => {
    if (event !== invalidateEvent && event !== 'refetch') return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (event === invalidateEvent) {
      if (state.current.busy || hidden) {
        state.current.pendingInvalidate = true;
        return;
      }
      state.current.pendingInvalidate = false;
      state.current.lastStarted = Date.now();
      state.current.reload();
      return;
    }
    if (hidden) return;
    if (state.current.busy) return;
    const recent = Math.max(state.current.lastStarted, state.current.loadedAt?.getTime() ?? -Infinity);
    if (!state.current.pendingInvalidate && Date.now() - recent < 5_000) return;
    state.current.pendingInvalidate = false;
    state.current.lastStarted = Date.now();
    state.current.reload();
  });
}

export function TeacherGate({ children }: { children: ReactNode }) {
  const { permissions, id } = useAppAccount();
  return canTeach(permissions) ? children : <TeacherAccessStatus key={id} />;
}

function TeacherAccessStatus() {
  const t = useT("appDictionary");
  const locale = useLocale();
  const { data, busy, failed, loadedAt, reload } = useLearningPage('/api/v1/teachers/me', decodeTeacherApplication);
  useCoalescedRealtimeReload('teacher-application', busy, loadedAt, reload);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const status = data?.status;
  const retryAt = data ? teacherRetryAt(data) : null;
  const reviewed = status === 'REVOKED' || status === 'REJECTED';
  return <section className="teacher-access" data-testid={busy ? 'teacher-access-loading' : 'teacher-access-denied'} aria-busy={busy}>
    <span className="teacher-access-icon">{reviewed ? <ShieldAlert size={32} aria-hidden="true" /> : <GraduationCap size={32} aria-hidden="true" />}</span>
    <h1>{t(busy ? 'teacherGateLoading' : failed ? 'teacherGateFailed' : status === 'REVOKED' ? 'teacherGateRevoked' : status === 'REJECTED' ? 'teacherGateRejected' : status === 'PENDING' ? 'teacherGatePending' : status === 'APPROVED' ? 'teacherGateApproved' : 'teacherAccessTitle')}</h1>
    {busy ? <p role="status">{t('teacherGateLoadingBody')}</p> : failed ? <LearningError message={t('teacherGateFailedBody')} retry={reload} /> : <>
      <p>{t(status === 'PENDING' ? 'teacherGatePendingBody' : status === 'APPROVED' ? 'teacherGateApprovedBody' : reviewed ? 'teacherGateReviewBody' : 'teacherAccessBody')}</p>
      {reviewed && <div className="teacher-gate-reason"><strong>{t('teacherGateReason')}</strong><p>{data?.reviewReason || t('teacherGateNoReason')}</p></div>}
      {reviewed && <p className="teacher-reapply"><Clock3 size={18} aria-hidden="true" />{retryAt && retryAt > now ? t('teacherGateRetryAt', {date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'}).format(retryAt)}) : t('teacherGateRetryNow')}</p>}
      <AppLink className="teacher-primary" href="/app/ho-so/giao-vien">{t(status ? 'teacherGateApplication' : 'teacherApply')}<ArrowRight size={18} aria-hidden="true" /></AppLink>
    </>}
  </section>;
}

export function TeacherNavigation() {
  const t = useT("appDictionary");
  const tc = useT('classroom');
  const pathname = usePathname();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const routes = [["/app/giao-vien", t('teacherOverview')], ["/app/giao-vien/chuan-bi", t('teacherPrepare')], ["/app/giao-vien/trinh-chieu", t('presentTitle')], ["/app/giao-vien/hoc-sinh", tc('students')]] as const;
  const guideActive = pathname === '/app/giao-vien/huong-dan';
  return <nav className="teacher-tabs" aria-label={t("teacherWorkspaceTitle")}>
    {routes.map(([href, label]) => <AppLink key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}{href === '/app/giao-vien/hoc-sinh' && <ClassRequestsBadge />}</AppLink>)}
    <details ref={menuRef} className="teacher-guide-menu" data-active={guideActive ? 'true' : undefined} onKeyDown={event => {
      if (event.key !== 'Escape' || !menuRef.current?.open) return;
      event.preventDefault();
      menuRef.current.open = false;
      menuRef.current.querySelector('summary')?.focus();
    }}>
      <summary><MoreHorizontal size={16} aria-hidden="true" /><span>{tc('more')}</span></summary>
      <div className="teacher-guide-popover">
        <AppLink href="/app/giao-vien/huong-dan" aria-current={guideActive ? "page" : undefined} onClick={() => { if (menuRef.current) menuRef.current.open = false; }}>{tc('guide')}</AppLink>
      </div>
    </details>
  </nav>;
}

function useTeacherSessionHistory(idsKey: string) {
  const {id: accountId} = useAppAccount();
  const [last, setLast] = useState<TeacherSession>();
  const [used, setUsed] = useState<Record<string, TeacherSession>>({});
  useEffect(() => {
    setLast(undefined); setUsed({});
    try {
      const key = `signvoice:teacher:last-session:${accountId}`;
      setLast(decodeTeacherSession(localStorage.getItem(key)));
      const sessions: Record<string, TeacherSession> = {};
      for (const id of idsKey ? idsKey.split(',') : []) {
        const session = decodeTeacherSession(localStorage.getItem(`${key}:${id}`));
        if (session?.id === id) sessions[id] = session;
      }
      setUsed(sessions);
    } catch { /* Device history is optional. */ }
  }, [accountId, idsKey]);
  return {last, used};
}

function useOwnedTeacherCollections(page: number) {
  const state = useLearningPage(`/api/v1/collection-teaching/owned?page=${page}`, decodeCollections);
  useCoalescedRealtimeReload('collection-teaching', state.busy, state.loadedAt, state.reload);
  const idsKey = (state.data?.items ?? []).map(item => item.id).join(',');
  return {...state, ...useTeacherSessionHistory(idsKey)};
}

export function TeacherOverview() {
  const t = useT("appDictionary");
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const { data, busy, failed, reload, last, used } = useOwnedTeacherCollections(page);
  const ready = data?.items.find(item => item.total > item.personal);
  const next = data?.items.find(item => item.id === last?.id && item.total > item.personal) ?? ready;
  const progress = teacherProgress(data?.items ?? [], last);
  const createHref = '/app/tu-dien/bo-suu-tap?create=1';
  const formatDate = (time: number) => new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short'}).format(time);
  return <div className="teacher-workspace">
    <TeacherNavigation />
    <header className="teacher-hero">
      <div className="teacher-intro">
        <h1>{t("teacherOverviewTitle")}</h1>
        <p className="teacher-hero-subtitle">{t("teacherOverviewIntro")}</p>
        {last && <p className="teacher-last-session"><Clock3 size={14} aria-hidden="true" />{t('teacherLastSession', {date: formatDate(last.at)})}</p>}
      </div>
      {data && <div className="teacher-hero-actions">
        <AppLink className="teacher-primary" href={next ? `/app/giao-vien/chuan-bi?collection=${next.id}` : createHref}>{next ? <Play size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{t(next ? 'teacherNextLesson' : 'teacherCreateFirst')}</AppLink>
        <AppLink className="teacher-secondary" href="/app/giao-vien/huong-dan">{t('teacherQuickGuide')}<ArrowRight size={16} aria-hidden="true" /></AppLink>
      </div>}
    </header>
    <TeacherOnboarding><section aria-labelledby="teacher-journey-title"><div className="teacher-section-heading"><h2 id="teacher-journey-title">{t('teacherJourney')}</h2><span className="teacher-device-note">{t('teacherDeviceHistory')}</span></div>
    <ol className="teacher-steps">{([ [BookOpen, "teacherStepChoose", 'teacherChooseHint'], [Monitor, "teacherStepStart", 'teacherStartHint'], [Share2, "teacherStepShare", 'teacherShareHint'] ] as const).map(([Icon, key, hint], index) => <li key={key} data-complete={Boolean(data && progress[index])}><div className="teacher-step-illustration"><Icon size={24} aria-hidden="true" /><span>{data && progress[index] ? <Check size={14} aria-hidden="true" /> : index + 1}</span></div><div><p>{t(key)}</p><small>{t(data && progress[index] ? (['teacherSetsReady', 'teacherLessonDone', 'teacherLinkReady'] as const)[index] : hint)}</small></div></li>)}</ol></section></TeacherOnboarding>
    <section className="teacher-collections" aria-labelledby="teacher-collections-title"><div className="teacher-section-heading"><h2 id="teacher-collections-title">{t("teacherMyCollections")}</h2><AppLink className="teacher-secondary" href="/app/tu-dien/bo-suu-tap">{t("teacherManageCollections")}<CollectionRequestsBadge /></AppLink></div>
      {busy && <p role="status">{t("loadingCollectionsStatus")}</p>}
      {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
      {data && !data.items.length && <div className="teacher-empty"><span className="teacher-empty-art" aria-hidden="true"><BookOpen size={36} /><Plus size={20} /></span><h3>{t('teacherEmptyTitle')}</h3><p>{t('teacherEmptyBody')}</p><div className="teacher-hero-actions"><AppLink className="teacher-primary" href={createHref}><Plus size={16} aria-hidden="true" />{t('teacherCreateFirst')}</AppLink><AppLink className="teacher-secondary" href="/app/giao-vien/huong-dan">{t('teacherQuickGuide')}</AppLink></div></div>}
      <div className="teacher-collection-grid">{data?.items.map(item => <TeacherCollectionCard key={item.id} item={item} usedAt={used[item.id]?.at ?? (last?.id === item.id ? last.at : undefined)} />)}</div>
      {data && <LearningPager page={page} pages={data.pages} busy={busy} change={setPage} />}
    </section>
    <GrantedCollections />
  </div>;
}

function ThumbnailStrip({previews, fallback}: {previews?: readonly {posterPath?: string; imagePaths: readonly string[]}[]; fallback?: string}) {
  return <div className="teacher-thumbnail-strip" aria-hidden="true">{[0, 1, 2].map(index => {
    const sign = previews?.[index];
    const image = sign?.posterPath || sign?.imagePaths[0] || (index === 0 ? fallback : undefined);
    return <div key={index}>{image ?
      // biome-ignore lint/performance/noImgElement: Private managed-media previews are validated by the collection decoder.
      <img src={image} alt="" loading="lazy" onError={event => {event.currentTarget.hidden = true;}} /> : <BookOpen size={20} />}</div>;
  })}</div>;
}

function GrantedCollections({mode = 'overview'}: {mode?: TeacherCardMode}) {
  const t = useT('teacher');
  const [page, setPage] = useState(1);
  const {data, busy, failed, loadedAt, reload} = useLearningPage(`/api/v1/collection-teaching/granted?page=${page}`, decodeGrantedCollections);
  useCoalescedRealtimeReload('collection-teaching', busy, loadedAt, reload);
  const idsKey = (data?.items ?? []).map(item => item.collectionId).join(',');
  const {last, used} = useTeacherSessionHistory(idsKey);
  return <section className="teacher-collections" aria-labelledby="teacher-granted-title" data-testid="teacher-granted-collections">
    <div className="teacher-section-heading"><div><h2 id="teacher-granted-title">{t('grantCollections')}</h2><p className="teacher-section-note">{t('grantCollectionsHelp')}</p></div><AppLink className="teacher-secondary" href="/app/tu-dien/bo-suu-tap/kham-pha">{t('grantRequest')}</AppLink></div>
    {busy && <p role="status">{t('loading')}</p>}{failed && <LearningError message={t('grantLoadFailed')} retry={reload} />}
    {data && !data.items.length && <p className="teacher-empty teacher-empty-compact">{t('grantCollectionsEmpty')}</p>}
    <div className="teacher-collection-grid">{data?.items.map(item => <GrantedCollectionCard key={item.collectionId} item={item} mode={mode} usedAt={used[item.collectionId]?.at ?? (last?.id === item.collectionId ? last.at : undefined)} />)}</div>
    {data && <LearningPager page={page} pages={data.pages} busy={busy} change={setPage} />}
  </section>;
}

function GrantedCollectionCard({item, mode, usedAt}: {item: NonNullable<ReturnType<typeof decodeGrantedCollections>>['items'][number]; mode: TeacherCardMode; usedAt?: number}) {
  const t = useT('teacher');
  const td = useT('appDictionary');
  const locale = useLocale();
  const {data} = useLearningPage(`/api/v1/collection-teaching/${item.collectionId}/lesson?page=1`, decodeTeachingLesson);
  const actions = teacherCardDestinations(item.collectionId, mode, 'granted');
  const total = data?.collection.total;
  return <article className="teacher-collection-card teacher-granted-card">
    <ThumbnailStrip previews={data?.items.slice(0, 3)} fallback={data?.collection.thumbnail || data?.collection.avatar} />
    <div className="teacher-card-content">
      <div className="teacher-card-meta">
        {total !== undefined && <span className="teacher-card-count"><BookOpen size={14} aria-hidden="true" />{td('teacherWordCount', {count: String(total)})}</span>}
        <span className="teacher-card-sharing" data-granted="true"><Share2 size={14} aria-hidden="true" />{t('grantReadOnly', {name: item.ownerName})}</span>
      </div>
      <h3>{item.name}</h3>
      <p className="teacher-card-used"><Clock3 size={14} aria-hidden="true" />{usedAt ? td('teacherLastUsed', {date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(usedAt)}) : td('teacherNotUsed')}</p>
      <div className="teacher-card-actions">
        <AppLink className="teacher-primary" href={actions.primary.href}><Play size={16} aria-hidden="true" />{td(actions.primary.labelKey)}</AppLink>
        <AppLink className="teacher-secondary" href={actions.secondary.href}>{td(actions.secondary.labelKey)}</AppLink>
      </div>
    </div>
  </article>;
}

function TeacherCollectionCover({name, thumbnail, avatar}: {name: string; thumbnail?: string; avatar?: string}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paintedAvatar, setPaintedAvatar] = useState<string>();
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const [failedSrc, setFailedSrc] = useState<string>();
  useEffect(() => {
    if (!avatar) return;
    let active = true;
    const [header, base64] = avatar.split(',');
    if (!header || !base64) {
      setFailedAvatar(avatar);
      return;
    }
    try {
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      // Keep CSP `img-src 'self'` intact by decoding validated inline avatars off-DOM.
      void createImageBitmap(new Blob([bytes], {type: header.slice(5, -7)})).then(image => {
        const element = canvasRef.current;
        const context = element?.getContext('2d');
        try {
          if (!active || !element || !context) return;
          const scale = Math.min(element.width / image.width, element.height / image.height);
          const width = image.width * scale;
          const height = image.height * scale;
          context.clearRect(0, 0, element.width, element.height);
          context.drawImage(image, (element.width - width) / 2, (element.height - height) / 2, width, height);
          setPaintedAvatar(avatar);
        } finally {
          image.close();
        }
      }).catch(() => {
        if (active) setFailedAvatar(avatar);
      });
    } catch {
      setFailedAvatar(avatar);
    }
    return () => {active = false;};
  }, [avatar]);
  const avatarPending = Boolean(avatar && paintedAvatar !== avatar && failedAvatar !== avatar);
  const showAvatar = Boolean(avatar && paintedAvatar === avatar);
  const showThumbnail = Boolean(!showAvatar && !avatarPending && thumbnail && failedSrc !== thumbnail);
  const initials = collectionInitials(name);
  return <div className="teacher-thumbnail-strip" data-single="true" aria-hidden="true">
    <div>
      {avatar && <canvas ref={canvasRef} width={320} height={120} hidden={!showAvatar} />}
      {showThumbnail && (
        // biome-ignore lint/performance/noImgElement: Private managed-media previews are validated by the collection decoder.
        <img src={thumbnail} alt="" loading="lazy" onError={() => setFailedSrc(thumbnail)} />
      )}
      {!showAvatar && !showThumbnail && <span className="teacher-cover-fallback">
        <BookOpen size={20} />
        {initials && <span>{initials}</span>}
      </span>}
    </div>
  </div>;
}

function TeacherCollectionCard({item, usedAt, mode = 'overview'}: {item: NonNullable<ReturnType<typeof decodeCollections>>['items'][number]; usedAt?: number; mode?: TeacherCardMode}) {
  const t = useT('appDictionary');
  const locale = useLocale();
  const actions = teacherCardDestinations(item.id, mode, 'owned');
  return <article className="teacher-collection-card">
    <TeacherCollectionCover name={item.name} thumbnail={item.thumbnail} avatar={item.avatar} />
    <div className="teacher-card-content">
      <div className="teacher-card-meta">
        <span className="teacher-card-count"><BookOpen size={14} aria-hidden="true" />{t('teacherWordCount', {count: String(item.total)})}</span>
        <span className="teacher-card-sharing" data-shared={item.sharing ? 'true' : 'false'}><Share2 size={14} aria-hidden="true" />{t(item.sharing ? 'teacherShared' : 'teacherPrivate')}</span>
      </div>
      <h3>{item.name}</h3>
      <p className="teacher-card-used"><Clock3 size={14} aria-hidden="true" />{usedAt ? t('teacherLastUsed', {date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(usedAt)}) : t('teacherNotUsed')}</p>
      <div className="teacher-card-actions">
        <AppLink className="teacher-primary" href={actions.primary.href}><Play size={16} aria-hidden="true" />{t(actions.primary.labelKey)}</AppLink>
        <AppLink className="teacher-secondary" href={actions.secondary.href}>{t(actions.secondary.labelKey)}</AppLink>
      </div>
    </div>
  </article>;
}

export function TeacherCollectionPicker({presenting}: {presenting: boolean}) {
  const t = useT("appDictionary");
  const [page, setPage] = useState(1);
  const {data, busy, failed, reload, last, used} = useOwnedTeacherCollections(page);
  const mode = presenting ? 'present' : 'prepare';
  const createHref = '/app/tu-dien/bo-suu-tap?create=1';
  const flowSteps = ['teacherStepChoose', 'teacherSelectSigns', 'teacherMode', 'teacherStartPresentation'] as const;
  return <div className="teacher-workspace" data-testid={presenting ? 'teacher-present-picker' : 'teacher-prepare-picker'}>
    <TeacherNavigation />
    <header className="teacher-hero teacher-picker-header">
      <div className="teacher-intro">
        <h1>{t(presenting ? 'presentTitle' : 'teacherPrepare')}</h1>
        <p className="teacher-hero-subtitle">{t(presenting ? 'presentOwnerPrivacy' : 'teacherPrepareIntro')}</p>
      </div>
      {!presenting && <ol className="teacher-flow-strip" aria-label={t('teacherPrepare')}>
        {flowSteps.map((key, index) => <li key={key} aria-current={index === 0 ? 'step' : undefined}><span>{index + 1}</span>{t(key)}</li>)}
      </ol>}
    </header>
    <section className="teacher-collections" aria-labelledby="teacher-picker-owned-title">
      <div className="teacher-section-heading">
        <h2 id="teacher-picker-owned-title">{t('teacherMyCollections')}</h2>
        <AppLink className="teacher-secondary" href="/app/tu-dien/bo-suu-tap">{t('teacherManageCollections')}<CollectionRequestsBadge /></AppLink>
      </div>
      {busy && <p role="status">{t("loadingCollectionsStatus")}</p>}
      {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
      {data && !data.items.length && <div className="teacher-empty"><span className="teacher-empty-art" aria-hidden="true"><BookOpen size={36} /><Plus size={20} /></span><h3>{t('teacherEmptyTitle')}</h3><p>{t('teacherEmptyBody')}</p><AppLink className="teacher-primary" href={createHref}><Plus size={16} aria-hidden="true" />{t('teacherCreateFirst')}</AppLink></div>}
      <div className="teacher-collection-grid">{data?.items.map(item => <TeacherCollectionCard key={item.id} item={item} mode={mode} usedAt={used[item.id]?.at ?? (last?.id === item.id ? last.at : undefined)} />)}</div>
      {data && <LearningPager page={page} pages={data.pages} busy={busy} change={setPage} />}
    </section>
    <GrantedCollections mode={mode} />
  </div>;
}

export function TeacherGuideContent() {
  const t = useT("appDictionary");
  return <article className="teacher-workspace teacher-private-guide"><TeacherNavigation />
    <header className="teacher-hero teacher-lesson-header"><div className="teacher-intro"><h1>{t("teacherGuideTitle")}</h1><p className="teacher-hero-subtitle">{t("teacherGuideIntro")}</p></div></header>
    <section><h2>{t("teacherPrepTitle")}</h2><ul>{(["teacherPrepOpen", "teacherPrepVideo", "teacherPrepAnswers", "teacherPrepLink"] as const).map(key => <li key={key}>{t(key)}</li>)}</ul></section>
    {([ ["teacherGuideShareTitle", "teacherGuideShareBody", "teacherGuideShareNote"], ["teacherGuidePresentTitle", "teacherGuidePresentBody", "teacherGuidePresentNote"], ["teacherGuideGuessTitle", "teacherGuideGuessBody", "teacherGuideGuessNote"], ["teacherGuideCheckTitle", "teacherGuideCheckBody", "teacherGuideAccessBody"], ["teacherGuideLanguageTitle", "teacherGuideRegionalBody", "teacherGuideGrammarBody"] ] as const).map(([title, body, note]) => <section key={title}><h2>{t(title)}</h2><p>{t(body)}</p><p>{t(note)}</p></section>)}
    <p>{t("teacherGuideExpertBody")}</p><p>{t("teacherGuideLimit")}</p>
  </article>;
}
