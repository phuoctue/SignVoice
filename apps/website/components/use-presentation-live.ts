"use client";
import {useEffect, useRef, useState} from 'react';
import type {createAppSession} from '../lib/app-session';
import {consumePresentation, decodePresentationSession, presentationEventsPath, type LivePosition} from '../lib/presentation-live';

type Request = ReturnType<typeof createAppSession>['request'];

export function useTeacherPresentation(request: Request | undefined, collectionId: string, enabled: boolean, ready: boolean,
  position: number, hidden: boolean, quiz: boolean) {
  const latest = useRef({position, hidden});
  const [session, setSession] = useState<string>();
  const [failed, setFailed] = useState(false);
  const publish = useRef<(() => void) | undefined>(undefined);
  const end = useRef<(() => Promise<void>) | undefined>(undefined);
  useEffect(() => {latest.current = {position, hidden}; publish.current?.();}, [position, hidden]);
  useEffect(() => {
    if (!request || !enabled || !ready) return;
    const send = request;
    const controller = new AbortController();
    let stopped = false, id: string | undefined, pending = false, dirty = false;
    let timer: ReturnType<typeof setTimeout> | undefined, heartbeat: ReturnType<typeof setInterval> | undefined;
    setFailed(false); setSession(undefined);
    const close = async () => {
      if (stopped) return;
      stopped = true; clearTimeout(timer); clearInterval(heartbeat); controller.abort();
      if (id) await send(`/api/v1/presentations/${id}`, () => true, {method: 'DELETE'}).catch(() => undefined);
    };
    end.current = close;
    const visible = () => {if (!document.hidden) schedule();};
    document.addEventListener('visibilitychange', visible);
    async function flush() {
      if (!id || stopped) return;
      if (pending) {dirty = true; return;}
      pending = true;
      try {
        await send(`/api/v1/presentations/${id}`, () => true, {method: 'PATCH', body: latest.current, signal: controller.signal});
      } catch {if (!stopped) {setFailed(true); setSession(undefined); void close();}}
      finally {pending = false; if (dirty && !stopped) {dirty = false; schedule();}}
    }
    function schedule() {clearTimeout(timer); timer = setTimeout(() => {void flush();}, 100);}
    publish.current = schedule;
    void send('/api/v1/presentations', decodePresentationSession, {method: 'POST', body: {collectionId, ...latest.current, quiz}}).then(async value => {
      id = value;
      if (stopped) {await send(`/api/v1/presentations/${id}`, () => true, {method: 'DELETE'}).catch(() => undefined); return;}
      setSession(id); schedule();
      heartbeat = setInterval(schedule, 30000);
    }).catch(() => {if (!stopped) setFailed(true);});
    return () => {document.removeEventListener('visibilitychange', visible); publish.current = undefined; end.current = undefined; void close();};
  }, [request, collectionId, enabled, ready, quiz]);
  return {session, failed, end: () => end.current?.()};
}

export function useStudentPresentation(code: string, session: string | undefined, enabled: boolean, update: (state: LivePosition) => void) {
  const [status, setStatus] = useState<'live' | 'manual' | 'ended'>('manual');
  useEffect(() => {
    const path = session ? presentationEventsPath(code, session) : undefined;
    if (!path || !enabled) {setStatus('manual'); return;}
    const controller = new AbortController();
    let active = true, hidden: ReturnType<typeof setTimeout> | undefined;
    let watchdog = setTimeout(() => controller.abort(), 45000);
    const visibility = () => {
      clearTimeout(hidden);
      if (document.hidden) hidden = setTimeout(() => controller.abort(), 60000);
    };
    document.addEventListener('visibilitychange', visibility);
    visibility();
    void (async () => {
      try {
        const response = await fetch(path, {credentials: 'omit', cache: 'no-store', redirect: 'error',
          headers: {Accept: 'text/event-stream'}, signal: controller.signal});
        if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('PRESENTATION_UNAVAILABLE');
        const result = await consumePresentation(response.body, state => {if (active) {setStatus('live'); update(state);}}, () => {
          clearTimeout(watchdog); watchdog = setTimeout(() => controller.abort(), 45000);
        });
        if (active) setStatus(result === 'ended' ? 'ended' : 'manual');
      } catch {if (active) setStatus('manual');}
      finally {clearTimeout(watchdog); clearTimeout(hidden);}
    })();
    return () => {active = false; controller.abort(); clearTimeout(watchdog); clearTimeout(hidden); document.removeEventListener('visibilitychange', visibility);};
  }, [code, session, enabled, update]);
  return status;
}
