import {sessionExpired} from './auth-rules.ts';
import {consumeRealtime, type RealtimeEvent} from './realtime-stream.ts';

export type AccountRealtimeEvent = RealtimeEvent | 'refetch';

/** One account owner opens the stream; page subscriptions only receive invalidations. */
export function createAccountRealtime(openRealtime?: (signal: AbortSignal) => Promise<Response>) {
  const subscribers = new Set<(event: AccountRealtimeEvent) => void>();
  const emit = (event: AccountRealtimeEvent) => {for (const subscriber of subscribers) subscriber(event);};
  let cleanup: (() => void) | undefined;
  return {
    subscribe(callback: (event: AccountRealtimeEvent) => void) {
      subscribers.add(callback);
      return () => {subscribers.delete(callback);};
    },
    start() {
      if (cleanup || !openRealtime) return;
      const open = openRealtime;
      let active = true, running = false, failures = 0, lastRefetch = -Infinity;
      let controller: AbortController | undefined, retry: ReturnType<typeof setTimeout> | undefined;
      let hidden: ReturnType<typeof setTimeout> | undefined;
      const refetch = () => {
        if (!active || document.hidden || Date.now() - lastRefetch < 1000) return;
        lastRefetch = Date.now(); emit('refetch');
      };
      async function connect() {
        if (!active || running || document.hidden) return;
        running = true;
        const current = new AbortController(); controller = current;
        // A stalled proxy must not prevent fallback or reconnection indefinitely.
        let watchdog = setTimeout(() => current.abort(), 45000);
        try {
          const response = await open(current.signal);
          if (!active || current.signal.aborted) return;
          refetch();
          if (response.body) await consumeRealtime(response.body, emit, () => {
            failures = 0;
            clearTimeout(watchdog); watchdog = setTimeout(() => current.abort(), 45000);
          });
        } catch (error) {
          if (error instanceof Error && error.message === sessionExpired) {
            active = false;
            clearInterval(poll);
            window.removeEventListener('focus', focus);
            document.removeEventListener('visibilitychange', focus);
          }
          // Refetch remains available while SSE is blocked or offline.
        }
        finally {
          clearTimeout(watchdog); running = false;
          if (active && !document.hidden) {
            const delay = Math.min(30000, 5000 * 2 ** Math.min(failures++, 3)) + Math.random() * 1000;
            retry = setTimeout(() => {retry = undefined; void connect();}, delay);
          }
        }
      }
      const focus = () => {
        if (document.hidden) {
          clearTimeout(retry); retry = undefined; clearTimeout(hidden);
          hidden = setTimeout(() => controller?.abort(), 60000);
          return;
        }
        clearTimeout(hidden); refetch();
        if (!running && !retry) void connect();
      };
      const poll = setInterval(refetch, 30000);
      window.addEventListener('focus', focus);
      document.addEventListener('visibilitychange', focus);
      void connect();
      cleanup = () => {
        active = false; controller?.abort(); clearTimeout(retry); clearTimeout(hidden); clearInterval(poll);
        window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus);
      };
    },
    stop() {cleanup?.(); cleanup = undefined;},
  };
}
