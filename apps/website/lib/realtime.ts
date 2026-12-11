'use client';
import {useEffect, useRef} from 'react';
import {useAppAccount} from '../components/app-session-guard';
import {consumeRealtime, type RealtimeEvent} from './realtime-stream';

/** Signals invalidate authenticated reads; focus/polling also repairs missed events and unavailable streams. */
export function useRealtime(onChange: (event: RealtimeEvent | 'refetch') => void) {
  const {openRealtime, isGuest} = useAppAccount();
  const callback = useRef(onChange);
  useEffect(() => {callback.current = onChange;}, [onChange]);
  useEffect(() => {
    if (isGuest) return;
    let active = true, running = false, controller: AbortController | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    async function connect() {
      if (!active || running || !openRealtime || document.hidden) return;
      running = true;
      controller = new AbortController();
      const current = controller;
      // A stalled proxy must not prevent fallback or reconnection indefinitely.
      let watchdog = setTimeout(() => current.abort(), 45000);
      try {
        const response = await openRealtime(current.signal);
        callback.current('refetch');
        if (response.body) await consumeRealtime(response.body, event => callback.current(event), () => {
          clearTimeout(watchdog); watchdog = setTimeout(() => current.abort(), 45000);
        });
      } catch { /* Refetch remains available while SSE is blocked or offline. */ }
      finally {
        clearTimeout(watchdog);
        running = false;
        if (active) retry = setTimeout(() => {void connect();}, 5000);
      }
    }
    const refetch = () => {if (!document.hidden) callback.current('refetch');};
    const focus = () => {refetch(); if (!document.hidden && !running) {clearTimeout(retry); void connect();}};
    const poll = setInterval(refetch, 30000);
    window.addEventListener('focus', refetch);
    document.addEventListener('visibilitychange', focus);
    void connect();
    return () => {active = false; controller?.abort(); clearTimeout(retry); clearInterval(poll);
      window.removeEventListener('focus', refetch); document.removeEventListener('visibilitychange', focus);};
  }, [openRealtime, isGuest]);
}
