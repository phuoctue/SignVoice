"use client";

import {useEffect, useState} from 'react';
import {ChevronRight, GraduationCap, X} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {decodeTeacherApplication, type TeacherApplication} from '../lib/teacher-application';
import {useAppAccount} from './app-session-guard';
import {AppLink} from './app-link';
import './teacher-application.css';

export function TeacherEntry({discovery = false}: {discovery?: boolean}) {
  const t = useT('teacher');
  const {request, id, permissions, isGuest} = useAppAccount();
  const [application, setApplication] = useState<TeacherApplication | null>();
  const [dismissed, setDismissed] = useState(false);
  const teacher = permissions.includes('teacher:use');
  const storageKey = `signvoice:teacher-suggestion:${id}`;
  useEffect(() => {
    if (discovery) {try {setDismissed(localStorage.getItem(storageKey) === '1');} catch { /* Suggestion still works without storage. */ }}
    if (teacher || isGuest) return;
    const controller = new AbortController();
    request('/api/v1/teachers/me', decodeTeacherApplication, {signal: controller.signal}).then(row => {
      if (!controller.signal.aborted) setApplication(row);
    }, () => { /* Keep settings entry usable; discovery waits for a successful read. */ });
    return () => controller.abort();
  }, [request, teacher, isGuest, discovery, storageKey]);
  if (discovery && (teacher || isGuest || dismissed || application === undefined || application?.status === 'PENDING' || application?.status === 'APPROVED')) return null;
  return <div className={`teacher-entry${discovery ? ' teacher-discovery' : ''}`} data-testid={discovery ? 'teacher-discovery' : 'teacher-settings'}>
    <AppLink href={teacher ? '/app/giao-vien' : '/app/ho-so/giao-vien'}>
      <span className="teacher-entry-icon"><GraduationCap size={24} aria-hidden="true" /></span>
      <span className="teacher-entry-text"><strong>{t(discovery ? 'discoverTitle' : 'settingsTitle')}</strong><small>{t(discovery ? 'discoverText' : 'settingsHint')}</small>
        {!discovery && <span className="teacher-status" data-status={teacher ? 'APPROVED' : application?.status}>{t(teacher ? 'APPROVED' : application?.status ?? 'notApplied')}</span>}
        {discovery && <span className="teacher-entry-action">{t('discoverAction')}</span>}
      </span><ChevronRight size={20} aria-hidden="true" />
    </AppLink>
    {discovery && <button type="button" className="teacher-dismiss" aria-label={t('dismiss')} onClick={() => {setDismissed(true); try {localStorage.setItem(storageKey, '1');} catch { /* Dismiss for this visit. */ }}}><X size={20} aria-hidden="true" /></button>}
  </div>;
}
