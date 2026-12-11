'use client';
import {useRealtime} from '../lib/realtime';
import {useAppAccount} from './app-session-guard';

export function AccountRealtime() {
  const {refreshPermissions} = useAppAccount();
  useRealtime(event => {
    if (event === 'notification' || event === 'refetch') window.dispatchEvent(new Event('signvoice:notifications-read'));
    if (event === 'teacher-application' || event === 'refetch') void refreshPermissions?.().catch(() => undefined);
  });
  return null;
}
