import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../components/navigation-counts.tsx', import.meta.url), 'utf8');
const {transformSync} = createRequire(import.meta.url)('next/dist/build/swc');
const compiled = transformSync(source, {jsc: {target: 'es2022', parser: {syntax: 'typescript', tsx: true},
  transform: {react: {runtime: 'automatic'}}}, module: {type: 'commonjs'}}).code;

function harness() {
  const slots: unknown[] = [], effects: (() => void)[] = [];
  const timers = new Map<number, {at: number; callback: () => void}>();
  const requests: {signal: AbortSignal; resolve: (counts: unknown) => void}[] = [];
  let cursor = 0, time = 0, nextTimer = 0, path = '/app', accountId = 'first', event: (name: string) => void;
  const request = (_url: string, _decoder: unknown, {signal}: {signal: AbortSignal}) =>
    new Promise(resolve => requests.push({signal, resolve}));
  const exports: {useNavigationCounts?: () => unknown} = {};
  const setTimeout = (callback: () => void, delay: number) => {
    timers.set(++nextTimer, {at: time + delay, callback}); return nextTimer;
  };
  const target = {addEventListener() {}, removeEventListener() {}};
  runInNewContext(compiled, {exports, AbortController, Date: {now: () => time}, setTimeout,
    clearTimeout: (id: number) => timers.delete(id),
    document: {...target, hidden: false}, window: {...target, setInterval: () => 1, clearInterval() {}},
    require(name: string) {
      if (name === 'react/jsx-runtime') return {};
      if (name === 'react') return {
        createContext: () => ({}),
        useState(initial: unknown) {
          const index = cursor++; if (!(index in slots)) slots[index] = initial;
          return [slots[index], (value: unknown) => {slots[index] = value;}];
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
      if (name === './app-session-guard') return {useAppAccount: () => ({request, id: accountId, isGuest: false, permissions: []})};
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
    navigate(next: string) {path = next; return render();},
    account(next: string) {accountId = next; return render();},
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
