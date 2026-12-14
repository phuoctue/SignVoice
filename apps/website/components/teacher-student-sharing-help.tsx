'use client';
import {useEffect, useState} from 'react';
import {useT} from '../lib/i18n/client';
import {useAppAccount} from './app-session-guard';

export function TeacherStudentSharingHelp({onUnderstood}: {onUnderstood: () => void}) {
  const {id} = useAppAccount();
  return id ? <SharingHelp key={id} accountId={id} onUnderstood={onUnderstood} /> : null;
}

function SharingHelp({accountId, onUnderstood}: {accountId: string; onUnderstood: () => void}) {
  const t = useT('appDictionary'), tc = useT('classroom');
  const [understood, setUnderstood] = useState(true), [failed, setFailed] = useState(false);
  const key = `signvoice:teacher:student-sharing-understood:${accountId}`;
  useEffect(() => {
    try {setUnderstood(localStorage.getItem(key) === '1');}
    catch {setUnderstood(false);}
    const stored = (event: StorageEvent) => {if (event.key === key && event.newValue === '1') setUnderstood(true);};
    window.addEventListener('storage', stored);
    return () => window.removeEventListener('storage', stored);
  }, [key]);
  if (understood) return null;
  return <section className="teacher-sharing-help" aria-label={t('teacherShareStudents')} data-testid="teacher-sharing-help">
    <p>{t('teacherShareExplanation')}</p><p>{t('teacherShareClassHelp')}</p><p>{t('teacherShareOptIn')}</p>
    {failed && <p role="alert">{t('teacherShareRememberFailed')}</p>}
    <button className="teacher-primary" type="button" onClick={() => {
      try {localStorage.setItem(key, '1');}
      catch {setFailed(true); return;}
      setUnderstood(true); onUnderstood();
    }}>{tc('understood')}</button>
  </section>;
}
