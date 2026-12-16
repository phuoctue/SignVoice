'use client';

import {createContext, useContext, useEffect, useRef, useState} from 'react';
import {usePathname} from '../lib/i18n/app-navigation';
import {useT} from '../lib/i18n/client';
import {badgeText, decodeNavigationCounts, type NavigationCounts} from '../lib/navigation-counts';
import {useRealtime} from '../lib/realtime';
import {useAppAccount} from './app-session-guard';

export const NavigationCountsContext = createContext<NavigationCounts>({});

function sameCounts(a: NavigationCounts, b: NavigationCounts) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (a[key as keyof NavigationCounts] !== b[key as keyof NavigationCounts]) return false;
  }
  return true;
}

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
    let busy = false, lastStarted = -Infinity, pendingInvalidate = false;
    let currentCounts: NavigationCounts = {};
    let queued: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const schedulePoll = () => {
      clearTimeout(pollTimer);
      if (!controller.signal.aborted) pollTimer = setTimeout(() => {void load(false);}, 60000);
    };
    const scheduleFollowUp = () => {
      if (queued || controller.signal.aborted || document.hidden) return;
      const wait = Math.max(0, 1000 - (Date.now() - lastStarted));
      queued = setTimeout(() => {queued = undefined; void load(true);}, wait);
    };
    async function load(invalidate = false, minGap = 15000) {
      if (controller.signal.aborted) return;
      if (document.hidden) {
        if (invalidate) pendingInvalidate = true;
        return;
      }
      const effectiveInvalidate = invalidate || pendingInvalidate;
      const elapsed = Date.now() - lastStarted;
      if (busy) {
        if (effectiveInvalidate) pendingInvalidate = true;
        return;
      }
      if (effectiveInvalidate ? elapsed < 1000 : elapsed < minGap) {
        if (effectiveInvalidate) {
          pendingInvalidate = true;
          scheduleFollowUp();
        }
        return;
      }
      clearTimeout(queued); queued = undefined;
      pendingInvalidate = false;
      busy = true; lastStarted = Date.now();
      clearTimeout(pollTimer);
      try {
        const next = await request('/api/v1/users/navigation-counts', decodeNavigationCounts, {signal: controller.signal});
        if (!controller.signal.aborted && !sameCounts(currentCounts, next)) {
          currentCounts = next;
          setSnapshot({accountKey, counts: next});
        }
      } catch {
        // Hide optional counts on failure rather than retaining a revoked permission's count.
        if (!controller.signal.aborted && !sameCounts(currentCounts, {})) {
          currentCounts = {};
          setSnapshot({accountKey, counts: {}});
        }
      } finally {
        busy = false;
        if (!controller.signal.aborted) {
          if (pendingInvalidate && !document.hidden) scheduleFollowUp();
          else schedulePoll();
        }
      }
    }
    refresh.current = (invalidate = true) => {void load(invalidate);};
    void load(false, 0);
    const focus = () => {
      if (document.hidden) return;
      void load(pendingInvalidate, 15000);
    };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort(); refresh.current = undefined;
      clearTimeout(pollTimer);
      clearTimeout(queued);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [request, isGuest, accountKey]);
  useEffect(() => {
    if (previousPath.current === path) return;
    previousPath.current = path;
    refresh.current?.(true);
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
