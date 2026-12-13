'use client';
import {useEffect} from 'react';
import {useT} from '../lib/i18n/client';
import {useLearningPage} from '../app/(app)/app/tu-dien/use-learning-page';
import {LearningError} from '../app/(app)/app/tu-dien/learn-controls';
import {record} from '../lib/auth-session';
import {AppLink} from './app-link';

export function decodeClassPresentation(value: unknown) {
  const row = record(value);
  if (row?.studentPath === null) return {studentPath: null};
  if (typeof row?.studentPath === 'string' && /^\/(?:en\/)?bo-suu-tap\/chia-se\/[a-f0-9]{32}\?/.test(row.studentPath)) return {studentPath: row.studentPath};
}

export function StudentClassPresentation({id}: {id: string}) {
  const t = useT('classroom');
  const {data, failed, reload} = useLearningPage(`/api/v1/classes/${id}/presentation`, decodeClassPresentation);
  useEffect(() => {
    const update = () => {if (!document.hidden) reload();};
    const timer = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {clearInterval(timer); document.removeEventListener('visibilitychange', update);};
  }, [reload]);
  return <div className="class-live-presentation">
    {failed ? <LearningError message={t('teacherClassLiveFailed')} retry={reload} /> : data?.studentPath ? <>
      <p>{t('teacherClassLiveHelp')}</p><AppLink className="teacher-primary" href={data.studentPath}>{t('teacherClassLiveJoin')}</AppLink>
    </> : <p>{t('teacherClassLiveWaiting')}</p>}
  </div>;
}
