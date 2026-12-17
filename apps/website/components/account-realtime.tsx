'use client';
import {useEffect, useMemo, type ReactNode} from 'react';
import {RealtimeContext} from '../lib/realtime';
import {createAccountRealtime} from '../lib/realtime-connection';
import {useAppAccount} from './app-session-guard';

export function AccountRealtime({children}: {children: ReactNode}) {
  const {refreshPermissions, openRealtime, isGuest} = useAppAccount();
  const channel = useMemo(() => createAccountRealtime(isGuest ? undefined : openRealtime), [openRealtime, isGuest]);
  useEffect(() => {
    const unsubscribe = channel.subscribe(event => {
      if (event === 'notification' || event === 'refetch') window.dispatchEvent(new Event('signvoice:notifications-read'));
      if (event === 'teacher-application' || event === 'refetch') void refreshPermissions?.().catch(() => undefined);
      if (event === 'appearance' || event === 'refetch') window.dispatchEvent(new Event('signvoice:appearance-refresh'));
    });
    channel.start();
    return () => {unsubscribe(); channel.stop();};
  }, [channel, refreshPermissions]);
  return <RealtimeContext.Provider value={channel}>{children}</RealtimeContext.Provider>;
}
