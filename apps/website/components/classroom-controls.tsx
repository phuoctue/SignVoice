'use client';
import {useEffect, useState, type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {useT} from '../lib/i18n/client';
import {ApiError} from '../lib/app-session';
import {useAppAccount} from './app-session-guard';
import {AppLink} from './app-link';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {decodeOnboarding} from '../lib/classroom';
import {isRouteUnimplemented} from '../lib/homework';
import {useRealtime} from '../lib/realtime';

export function useClassAction() {
  const t = useT('classroom');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  async function run<T>(operation: () => Promise<T>): Promise<T | undefined> {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {return await operation();} catch (failure) {
      if (isRouteUnimplemented(failure)) {
        setError(t('hwNotReady'));
        return;
      }
      const code = failure instanceof ApiError ? failure.code : '';
      setError(t(code === 'CLASS_CODE_INVALID' ? 'codeInvalid' : code === 'CONSENT_VERSION_MISMATCH' ? 'consentChanged' : code === 'MEMBERSHIP_REMOVED' ? 'removedError' :
        code === 'CLASS_FULL' || code === 'CLASS_PENDING_LIMIT' ? 'full' : failure instanceof ApiError && failure.status === 429 ? 'rateLimited' : 'actionFailed'));
    } finally {setBusy(false);}
  }
  return {run, busy, error, notice, setNotice};
}
export function ClassFeedback({action}: {action: ReturnType<typeof useClassAction>}) {
  return <>{action.error && <p className="class-error" role="alert">{action.error}</p>}{action.notice && <p className="class-notice" role="status">{action.notice}</p>}</>;
}
export function TeacherOnboarding({children}: {children: ReactNode}) {
  const t = useT('classroom'), {request} = useAppAccount(), action = useClassAction();
  const {data, failed, reload} = useLearningPage('/api/v1/teachers/onboarding', decodeOnboarding);
  useRealtime(event => {if (event === 'classroom' || event === 'refetch') reload();});
  if (failed) return <LearningError message={t('loadFailed')} retry={reload} />;
  if (!data || data.understood) return null;
  return <div className="teacher-onboarding" data-testid="teacher-onboarding">{children}<div className="teacher-card-actions">
    <button type="button" className="teacher-primary" disabled={action.busy} onClick={() => {void action.run(async () => {
      await request('/api/v1/teachers/onboarding', decodeOnboarding, {method: 'POST', body: {}}); reload();
    });}}>{t(action.busy ? 'saving' : 'understood')}</button><AppLink className="teacher-secondary" href="/app/giao-vien/huong-dan">{t('guide')}</AppLink>
  </div><ClassFeedback action={action} /></div>;
}
export function ClassroomQr({href, label}: {href: string; label?: string}) {
  const t = useT('classroom'), [cells, setCells] = useState<boolean[][]>(), [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setCells(undefined); setFailed(false);
    void import('qrcode-generator').then(({default: qr}) => {
      const code = qr(0, 'M'); code.addData(href); code.make();
      if (active) setCells(Array.from({length: code.getModuleCount()}, (_, y) => Array.from({length: code.getModuleCount()}, (_, x) => code.isDark(y, x))));
    }).catch(() => {if (active) setFailed(true);});
    return () => {active = false;};
  }, [href]);
  if (!cells) return <p role="status">{t(failed ? 'qrFailed' : 'qrLoading')}</p>;
  const size = cells.length + 8;
  const qrLabel = label ?? t('qr');
  return <svg className="class-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={qrLabel} shapeRendering="crispEdges">
    <title>{qrLabel}</title><path fill="white" d={`M0 0h${size}v${size}H0z`} />
    <path fill="black" d={cells.flatMap((row, y) => row.flatMap((dark, x) => dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join('')} />
  </svg>;
}
export function ClassDate({value}: {value?: string}) {
  const t = useT('classroom'), locale = useLocale();
  return value && Number.isFinite(Date.parse(value)) ? <small>{t('joinedAt', {date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(new Date(value))})}</small> : null;
}
export function ClassPages({previous, next, busy}: {previous?: () => void; next?: () => void; busy: boolean}) {
  const t = useT('classroom');
  return previous || next ? <div className="class-actions"><button type="button" className="teacher-secondary" disabled={busy || !previous} onClick={previous}>{t('previous')}</button><button type="button" className="teacher-secondary" disabled={busy || !next} onClick={next}>{t('next')}</button></div> : null;
}
