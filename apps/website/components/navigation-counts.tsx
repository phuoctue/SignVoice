'use client';

import {createContext, useContext, useEffect, useRef, useState} from 'react';
import {usePathname} from '../lib/i18n/app-navigation';
import {useT} from '../lib/i18n/client';
import {badgeText, decodeNavigationCounts, type NavigationCounts} from '../lib/navigation-counts';
import {useRealtime} from '../lib/realtime';
import {useAppAccount} from './app-session-guard';

export const NavigationCountsContext = createContext<NavigationCounts>({});

export function useNavigationCounts() {
  const {request, id, isGuest, permissions} = useAppAccount();
  const path = usePathname();
  const accountKey = `${id}/${isGuest}/${permissions.join(',')}`;
  const [snapshot, setSnapshot] = useState<{accountKey: string; counts: NavigationCounts}>({accountKey, counts: {}});
  const refresh = useRef<((invalidate?: boolean) => void) | undefined>(undefined);
  const previousPath = useRef(path);
  useRealtime(event => {
    if (event === 'refetch' || event === 'notification' || event === 'collection-teaching' || event === 'teacher-application' || event === 'teacher-review' || event === 'classroom') refresh.current?.(event !== 'refetch');
  });
  useEffect(() => {
    setSnapshot({accountKey, counts: {}});
    if (isGuest) return;
    const controller = new AbortController();
    let busy = false, lastStarted = -Infinity;
    let queued: ReturnType<typeof setTimeout> | undefined;
    async function load(invalidate = false) {
      if (document.hidden || controller.signal.aborted) return;
      if (busy || Date.now() - lastStarted < 1000) {
        if (invalidate) queued ??= setTimeout(() => {queued = undefined; void load(true);}, Math.max(100, 1000 - (Date.now() - lastStarted)));
        return;
      }
      busy = true; lastStarted = Date.now();
      try {
        const next = await request('/api/v1/users/navigation-counts', decodeNavigationCounts, {signal: controller.signal});
        if (!controller.signal.aborted) setSnapshot({accountKey, counts: next});
      } catch {
        // Hide optional counts on failure rather than retaining a revoked permission's count.
        if (!controller.signal.aborted) setSnapshot({accountKey, counts: {}});
      } finally {busy = false;}
    }
    refresh.current = (invalidate = true) => {void load(invalidate);};
    void load();
    const timer = window.setInterval(() => {void load();}, 60000);
    const focus = () => {if (Date.now() - lastStarted > 15000) void load();};
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort(); refresh.current = undefined; window.clearInterval(timer);
      clearTimeout(queued);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [request, isGuest, accountKey]);
  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    refresh.current?.();
  }, [path]);
  return snapshot.accountKey === accountKey ? snapshot.counts : {};
}

export function NavigationCountBadge({count}: {count?: number}) {
  const t = useT('app');
  if (!count) return null;
  return <span className="app-count-badge"><span aria-hidden="true">{badgeText(count)}</span><span className="sr-only">{t('pendingActionCount', {count})}</span></span>;
}

export function CollectionRequestsBadge() {
  const counts = useContext(NavigationCountsContext);
  return <NavigationCountBadge count={counts.collectionRequests} />;
}

export function ClassRequestsBadge() {
  const counts = useContext(NavigationCountsContext);
  return <NavigationCountBadge count={counts.classRequests} />;
}

export function ClassInvitationsBadge() {
  const counts = useContext(NavigationCountsContext);
  return <NavigationCountBadge count={counts.classInvitations} />;
}
