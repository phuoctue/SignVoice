'use client';
import {Users, ChevronRight} from 'lucide-react';
import {useT} from '../lib/i18n/client';
import {useAppAccount} from './app-session-guard';
import {AppLink} from './app-link';
import {ClassInvitationsBadge} from './navigation-counts';

export function ClassroomEntry() {
  const t = useT('classroom'), {isGuest} = useAppAccount();
  return isGuest ? null : <div className="teacher-entry"><AppLink href="/app/lop-cua-toi"><span className="teacher-entry-icon"><Users size={24} aria-hidden="true" /></span><span className="teacher-entry-text"><strong>{t('myTitle')}</strong><small>{t('myEntry')}</small></span><ClassInvitationsBadge /><ChevronRight size={20} aria-hidden="true" /></AppLink></div>;
}
