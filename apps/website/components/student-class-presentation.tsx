'use client';
import {useT} from '../lib/i18n/client';
import {record} from '../lib/auth-session';
import {AppLink} from './app-link';

export function decodeClassPresentation(value: unknown) {
  const row = record(value);
  if (row?.studentPath === null) return {studentPath: null};
  if (typeof row?.studentPath === 'string' && /^\/(?:en\/)?bo-suu-tap\/chia-se\/[a-f0-9]{32}\?/.test(row.studentPath)) return {studentPath: row.studentPath};
}

export function StudentClassPresentation({studentPath}: {studentPath: string | null}) {
  const t = useT('classroom');
  return <div className="class-live-presentation">
    {studentPath ? <>
      <p>{t('teacherClassLiveHelp')}</p><AppLink className="teacher-primary" href={studentPath}>{t('teacherClassLiveJoin')}</AppLink>
    </> : <p>{t('teacherClassLiveWaiting')}</p>}
  </div>;
}
