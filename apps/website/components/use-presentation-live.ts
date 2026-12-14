"use client";
import {useEffect, useRef, useState} from 'react';
import type {createAppSession} from '../lib/app-session';
import {consumePresentation, decodePresentationSession, decodeLiveQuestion, presentationEventsPath, type LiveQuestion, type LivePosition} from '../lib/presentation-live';

type Request = ReturnType<typeof createAppSession>['request'];

export function useTeacherPresentation(request: Request | undefined, collectionId: string, enabled: boolean, ready: boolean,
  position: number, hidden: boolean, quiz: boolean) {
  const latest = useRef({position, hidden});
  const [session, setSession] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [confirmed, setConfirmed] = useState<{position: number; hidden: boolean; question?: LiveQuestion}>();
  const [attempt, setAttempt] = useState(0);
  const publish = useRef<(() => void) | undefined>(undefined);
  const end = useRef<(() => Promise<void>) | undefined>(undefined);
  useEffect(() => {latest.current = {position, hidden}; publish.current?.();}, [position, hidden]);
  useEffect(() => {
    void attempt;
    if (!request || !enabled || !ready) return;
    const send = request;
    const controller = new AbortController();
    let stopped = false, id: string | undefined, pending = false, dirty = false;
    let timer: ReturnType<typeof setTimeout> | undefined, heartbeat: ReturnType<typeof setInterval> | undefined;
    setFailed(false); setSession(undefined); setConfirmed(undefined);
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
      const sent = {...latest.current};
      try {
        const value = await send(`/api/v1/presentations/${id}`, value => ({question: decodeLiveQuestion((value as {question?: unknown})?.question)}), {method: 'PATCH', body: sent, signal: controller.signal});
        if (!stopped) setConfirmed({...sent, question: value.question});
      } catch {if (!stopped) {setFailed(true); setSession(undefined); void close();}}
      finally {pending = false; if (dirty && !stopped) {dirty = false; schedule();}}
    }
    function schedule() {clearTimeout(timer); timer = setTimeout(() => {void flush();}, 100);}
    publish.current = schedule;
    const started = {...latest.current};
    void send('/api/v1/presentations', value => {
      const id = decodePresentationSession(value);
      return id ? {id, question: decodeLiveQuestion((value as {question?: unknown}).question)} : undefined;
    }, {method: 'POST', body: {collectionId, ...started, quiz}}).then(async value => {
      id = value.id;
      if (stopped) {await send(`/api/v1/presentations/${id}`, () => true, {method: 'DELETE'}).catch(() => undefined); return;}
      setSession(id); setConfirmed({...started, question: value.question}); schedule();
      heartbeat = setInterval(schedule, 30000);
    }).catch(() => {if (!stopped) setFailed(true);});
    return () => {document.removeEventListener('visibilitychange', visible); publish.current = undefined; end.current = undefined; void close();};
  }, [request, collectionId, enabled, ready, quiz, attempt]);
  const synchronized = confirmed?.position === position && confirmed.hidden === hidden;
  return {session, confirmed, question: synchronized ? confirmed?.question : undefined, synchronized, failed,
    retry: () => setAttempt(value => value + 1), end: () => end.current?.()};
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
