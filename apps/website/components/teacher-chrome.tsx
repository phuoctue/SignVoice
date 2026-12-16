"use client";

import { ArrowRight, Clock3, GraduationCap, MoreHorizontal, ShieldAlert } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LearningError } from "../app/(app)/app/tu-dien/learn-controls";
import { useLearningPage } from "../app/(app)/app/tu-dien/use-learning-page";
import { usePathname } from "../lib/i18n/app-navigation";
import { useT } from "../lib/i18n/client";
import { useRealtime } from "../lib/realtime";
import { decodeTeacherApplication, teacherRetryAt } from "../lib/teacher-application";
import { canTeach } from "../lib/teacher-workspace";
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { ClassRequestsBadge } from "./navigation-counts";
import "./teacher-workspace.css";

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
