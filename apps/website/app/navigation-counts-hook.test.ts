import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {createAccountRealtime} from '../lib/realtime-connection.ts';

const source = readFileSync(new URL('../components/navigation-counts.tsx', import.meta.url), 'utf8');
const {transformSync} = createRequire(import.meta.url)('next/dist/build/swc');
const compiled = transformSync(source, {jsc: {target: 'es2022', parser: {syntax: 'typescript', tsx: true},
  transform: {react: {runtime: 'automatic'}}}, module: {type: 'commonjs'}}).code;

function harness(initialHidden = false) {
  const slots: unknown[] = [], effects: (() => void)[] = [];
  const timers = new Map<number, {at: number; callback: () => void}>();
  const requests: {signal: AbortSignal; resolve: (counts: unknown) => void; reject: (error: Error) => void; settled: boolean}[] = [];
  let cursor = 0, time = 0, nextTimer = 0, path = '/app', accountId = 'first', permissions: string[] = [];
  let activeRequests = 0, maxConcurrent = 0, stateWrites = 0;
  let event: (name: string) => void;
  const request = (_url: string, _decoder: unknown, {signal}: {signal: AbortSignal}) =>
    new Promise((resolve, reject) => {
      activeRequests++;
      maxConcurrent = Math.max(maxConcurrent, activeRequests);
      const entry = {
        signal,
        settled: false,
        resolve(counts: unknown) {
          if (entry.settled) return;
          entry.settled = true; activeRequests--; resolve(counts);
        },
        reject(error: Error) {
          if (entry.settled) return;
          entry.settled = true; activeRequests--; reject(error);
        },
      };
      signal.addEventListener('abort', () => {
        if (!entry.settled) { entry.settled = true; activeRequests--; reject(new Error('aborted')); }
      });
      requests.push(entry);
    });
  const exports: {useNavigationCounts?: () => unknown} = {};
  const setTimeout = (callback: () => void, delay: number) => {
    timers.set(++nextTimer, {at: time + delay, callback}); return nextTimer;
  };
  const winListeners = new Map<string, Set<() => void>>();
  const docListeners = new Map<string, Set<() => void>>();
  const add = (map: Map<string, Set<() => void>>) => (name: string, fn: () => void) => {
    let set = map.get(name); if (!set) { set = new Set(); map.set(name, set); } set.add(fn);
  };
  const remove = (map: Map<string, Set<() => void>>) => (name: string, fn: () => void) => { map.get(name)?.delete(fn); };
  const document = {hidden: initialHidden, addEventListener: add(docListeners), removeEventListener: remove(docListeners)};
  const window = {addEventListener: add(winListeners), removeEventListener: remove(winListeners), setInterval: () => 1, clearInterval() {}};
  runInNewContext(compiled, {exports, AbortController, Date: {now: () => time}, setTimeout,
    clearTimeout: (id: number) => timers.delete(id),
    document, window,
    require(name: string) {
      if (name === 'react/jsx-runtime') return {};
      if (name === 'react') return {
        createContext: () => ({}),
        useState(initial: unknown) {
          const index = cursor++; if (!(index in slots)) slots[index] = initial;
          return [slots[index], (value: unknown) => {stateWrites++; slots[index] = value;}];
        },
        useRef(initial: unknown) {const index = cursor++; slots[index] ??= {current: initial}; return slots[index];},
        useEffect(effect: () => (() => void) | undefined, deps: unknown[]) {
          const index = cursor++;
          const previous = slots[index] as {deps: unknown[]; cleanup?: () => void} | undefined;
          if (!previous || deps.some((dep, i) => dep !== previous.deps[i])) {
            const state = {deps, cleanup: undefined as (() => void) | undefined}; slots[index] = state;
            effects.push(() => {previous?.cleanup?.(); state.cleanup = effect();});
          }
        },
      };
      if (name.endsWith('/i18n/app-navigation')) return {usePathname: () => path};
      if (name.endsWith('/i18n/client')) return {};
      if (name.endsWith('/navigation-counts')) return {decodeNavigationCounts: (value: unknown) => value};
      if (name.endsWith('/realtime')) return {useRealtime: (callback: typeof event) => {event = callback;}};
      if (name === './app-session-guard') return {useAppAccount: () => ({request, id: accountId, isGuest: false, permissions})};
      throw new Error(`Unexpected import ${name}`);
    },
  });
  function render() {
    cursor = 0;
    // biome-ignore lint/correctness/useHookAtTopLevel: This harness supplies the hook dispatcher and flushes its effects.
    const result = exports.useNavigationCounts?.();
    for (const effect of effects.splice(0)) effect();
    return result;
  }
  return {requests, render,
    get maxConcurrent() {return maxConcurrent;},
    get stateWrites() {return stateWrites;},
    navigate(next: string) {path = next; return render();},
    account(next: string, nextPermissions = permissions) {accountId = next; permissions = nextPermissions; return render();},
    setPermissions(next: string[]) {permissions = next; return render();},
    setHidden(hidden: boolean) {
      document.hidden = hidden;
      for (const fn of [...(docListeners.get('visibilitychange') ?? [])]) fn();
    },
    focus() {
      for (const fn of [...(winListeners.get('focus') ?? [])]) fn();
    },
    invalidate(name = 'classroom') {event(name);},
    advance(ms: number) {
      const until = time + ms;
      for (;;) {
        const next = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        time = next[1].at; timers.delete(next[0]); next[1].callback();
      }
      time = until;
    },
    async resolve(index: number, counts = {classRequests: 4}) {requests[index].resolve(counts); await new Promise(resolve => setImmediate(resolve));},
    async reject(index: number, message = 'forbidden') {requests[index].reject(new Error(message)); await new Promise(resolve => setImmediate(resolve));},
    async resolveAll(counts = {classRequests: 4}) {
      for (const entry of requests) if (!entry.settled) entry.resolve(counts);
      await new Promise(resolve => setImmediate(resolve));
    },
  };
}

test('mount and idle cooldown share one GET; an actual path change refetches', async () => {
  const hook = harness(); hook.render();
  assert.equal(hook.requests.length, 1);
  hook.invalidate('refetch');
  await hook.resolve(0); hook.invalidate('refetch'); hook.advance(1500); hook.render();
  assert.equal(hook.requests.length, 1, 'mount path effect must not invalidate the first request');
  hook.navigate('/app/giao-vien');
  assert.equal(hook.requests.length, 2);
});

test('genuine invalidations share the in-flight GET and schedule one follow-up', async () => {
  const hook = harness(); hook.render();
  hook.invalidate(); hook.invalidate(); hook.navigate('/app/giao-vien');
  hook.advance(1500);
  assert.equal(hook.requests.length, 1, 'no overlapping reads');
  await hook.resolve(0); hook.advance(100);
  assert.equal(hook.requests.length, 2, 'repair the old snapshot after a genuine invalidation');
  await hook.resolve(1); hook.advance(2000);
  assert.equal(hook.requests.length, 2, 'coalesce multiple invalidations');
});

test('account change aborts old GET and drops its queued invalidation and counts', async () => {
  const hook = harness(); hook.render(); hook.invalidate(); hook.account('second');
  assert.equal(hook.requests[0].signal.aborted, true);
  assert.equal(hook.requests.length, 2);
  await hook.resolve(0); hook.advance(1500);
  assert.equal(hook.requests.length, 2);
  assert.equal(JSON.stringify(hook.render()), '{}');
  await hook.resolve(1);
  assert.equal(JSON.stringify(hook.render()), '{"classRequests":4}');
});

test('visible tab makes at most 4 badge GETs after first load over 120s with no overlapping reads', async () => {
  const hook = harness();
  hook.render();
  assert.equal(hook.requests.length, 1);
  await hook.resolve(0, {classRequests: 2});
  const writesAfterFirst = hook.stateWrites;
  // Simulate SSE connect refetch shortly after mount (coalesced with first load).
  hook.advance(2000);
  hook.invalidate('refetch');
  assert.equal(hook.requests.length, 1, 'SSE connect refetch right after first load must coalesce');
  // Simulate 30s realtime polling through 120s while the 60s fallback timer is also active.
  for (const target of [30_000, 60_000, 90_000, 120_000]) {
    hook.advance(target - (target === 30_000 ? 2000 : target - 30_000));
    hook.invalidate('refetch');
    await hook.resolveAll({classRequests: 2});
  }
  const afterFirstLoad = hook.requests.length - 1;
  assert.ok(afterFirstLoad <= 4, `expected <=4 badge GETs after first load, got ${afterFirstLoad}`);
  assert.equal(afterFirstLoad, 4);
  assert.equal(hook.maxConcurrent, 1, 'badge GETs must never overlap');
  assert.equal(hook.stateWrites, writesAfterFirst, 'unchanged counts must not emit redundant state updates');
});

test('fallback 60s polling still refreshes when realtime events never arrive', async () => {
  const hook = harness();
  hook.render();
  await hook.resolve(0, {classRequests: 1});
  hook.advance(60_000);
  assert.equal(hook.requests.length, 2);
  await hook.resolve(1, {classRequests: 3});
  hook.advance(60_000);
  assert.equal(hook.requests.length, 3);
  await hook.resolve(2, {classRequests: 3});
  assert.equal(hook.requests.length - 1, 2);
  assert.equal(hook.maxConcurrent, 1);
});

test('hidden tab makes 0 badge GETs over 120s and repairs pending class updates when visible', async () => {
  const hiddenStart = harness(true);
  hiddenStart.render();
  hiddenStart.advance(60_000);
  hiddenStart.invalidate('refetch');
  hiddenStart.invalidate('classroom');
  hiddenStart.focus();
  hiddenStart.advance(60_000);
  assert.equal(hiddenStart.requests.length, 0, 'hidden tab must never fetch badge counts');

  const hook = harness(false);
  hook.render();
  await hook.resolve(0, {classRequests: 1});
  hook.setHidden(true);
  hook.advance(30_000); hook.invalidate('refetch');
  hook.advance(30_000); hook.invalidate('classroom');
  hook.advance(60_000); hook.invalidate('refetch');
  assert.equal(hook.requests.length, 1, '0 badge GETs while hidden');
  hook.setHidden(false);
  assert.equal(hook.requests.length, 2, 'queued class update refreshes immediately when tab becomes visible');
  await hook.resolve(1, {classRequests: 5});
  assert.equal(JSON.stringify(hook.render()), '{"classRequests":5}');
});

test('focus coalesces duplicate focus and realtime refetch, and permission revoke clears immediately', async () => {
  const hook = harness(false);
  hook.setPermissions(['teacher:use']);
  await hook.resolve(0, {classRequests: 3});
  assert.equal(JSON.stringify(hook.render()), '{"classRequests":3}');
  // Focus at 16s plus realtime refetch in the same tick coalesce into one GET.
  hook.advance(16_000);
  hook.focus();
  hook.invalidate('refetch');
  assert.equal(hook.requests.length, 2);
  assert.equal(hook.maxConcurrent, 1);
  // Permission revoke clears counts immediately, aborts in-flight GET, and fetches fresh counts.
  hook.setPermissions([]);
  assert.equal(hook.requests[1].signal.aborted, true);
  assert.equal(JSON.stringify(hook.render()), '{}');
  assert.equal(hook.requests.length, 3);
  await hook.reject(2, '403');
  assert.equal(JSON.stringify(hook.render()), '{}');
});

test('losing SSE keeps 30s fallback polling for badge counts without exceeding 4 GETs in 120s', async t => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const browser = new EventTarget(), doc = Object.assign(new EventTarget(), {hidden: false});
  Object.assign(globalThis, {window: browser, document: doc});
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date']});
  t.mock.method(Math, 'random', () => 0);
  let sseAttempts = 0;
  const channel = createAccountRealtime(async () => { sseAttempts++; throw new Error('SSE_DOWN'); });
  const hook = harness(false);
  const unsubscribe = channel.subscribe(name => hook.invalidate(name));
  try {
    hook.render();
    await hook.resolve(0, {classRequests: 2});
    channel.start();
    for (let step = 0; step < 4; step++) {
      hook.advance(30_000);
      t.mock.timers.tick(30_000);
      await hook.resolveAll({classRequests: 2 + step});
    }
    assert.ok(sseAttempts >= 1, 'SSE connection was attempted and lost');
    assert.equal(hook.requests.length - 1, 4, '30s fallback poll still runs after SSE loss (<=4 GETs in 120s)');
    assert.equal(hook.maxConcurrent, 1);
  } finally {
    unsubscribe();
    channel.stop();
    t.mock.timers.reset();
    Object.assign(globalThis, {window: previousWindow, document: previousDocument});
  }
});
