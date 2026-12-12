import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const {transformSync} = createRequire(import.meta.url)('next/dist/build/swc');
const source = readFileSync(new URL('./(app)/app/tu-dien/use-learning-page.ts', import.meta.url), 'utf8');
const compiled = transformSync(source, {jsc: {target: 'es2022', parser: {syntax: 'typescript'}}, module: {type: 'commonjs'}}).code;
const component = transformSync(readFileSync(new URL('../components/collection-permissions.tsx', import.meta.url), 'utf8'), {jsc: {target: 'es2022', parser: {syntax: 'typescript', tsx: true}, transform: {react: {runtime: 'automatic'}}}, module: {type: 'commonjs'}}).code;
const tick = () => new Promise(resolve => setImmediate(resolve));
type Permissions = {allowSaveForLearning: boolean; allowTeaching: boolean};
type Element = {type: unknown; props: {children: Element[]; value: Permissions; onClick: () => void; change: (value: Permissions, field: keyof Permissions) => void}};

function learningPage() {
  const slots: unknown[] = [], updates: (() => void)[] = [], effects: (() => void)[] = [];
  const requests: {resolve: (value: string | Partial<Permissions>) => void; reject: (error: Error) => void; body?: Partial<Permissions>}[] = [];
  let cursor = 0, retry: (() => number) | undefined;
  const decode = (value: unknown) => typeof value === 'string' ? value : undefined;
  const request = (_path: string, _decode: unknown, options: {body?: Partial<Permissions>}) => new Promise<string | Partial<Permissions>>((resolve, reject) => requests.push({resolve, reject, body: options.body}));
  type Page = {data?: string | Permissions; dataRevision: number; busy: boolean; failed: boolean; loadedAt?: Date; reload: () => number};
  const exports = {} as {useLearningPage: (path: string, decode: unknown) => Page};
  const componentExports = {} as Record<string, (props: unknown) => Element>;
  const jsx = (type: unknown, props: Element['props']) => ({type, props});
  const context = {exports, AbortController, require(name: string) {
    if (name === 'react/jsx-runtime') return {jsx, jsxs: jsx};
    if (name === 'react') return {
      useId: () => 'permissions',
      useState(initial: unknown) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], (next: unknown) => {
          // React may cache an eagerly computed state before a later reload is queued.
          const eager = updates.length === 0;
          const cached = eager && typeof next === 'function' ? next(slots[index]) : next;
          updates.push(() => {slots[index] = !eager && typeof next === 'function' ? next(slots[index]) : cached;});
        }];
      },
      useRef(initial: unknown) {const index = cursor++; slots[index] ??= {current: initial}; return slots[index];},
      useEffect(effect: () => (() => void) | undefined, deps: unknown[]) {
        const index = cursor++, previous = slots[index] as {deps: unknown[]; cleanup?: () => void} | undefined;
        if (!previous || deps.some((dep, i) => dep !== previous.deps[i])) {
          const state = {deps, cleanup: undefined as (() => void) | undefined}; slots[index] = state;
          effects.push(() => {previous?.cleanup?.(); state.cleanup = effect();});
        }
      },
    };
    if (name.endsWith('/app-session-guard')) return {useAppAccount: () => ({request})};
    if (name.endsWith('/use-online-retry')) return {useOnlineRetry: (failed: boolean, reload: () => number) => {retry = failed ? reload : undefined;}};
    if (name.endsWith('/i18n/client')) return {useT: () => (key: string) => key};
    if (name === './ui-app/button') return {Button: 'button'};
    if (name.endsWith('/notify')) return {notify: {success() {}}};
    if (name.endsWith('/auth-session') || name.endsWith('.css')) return {};
    throw new Error(`Unexpected import ${name}`);
  }};
  runInNewContext(compiled, context);
  runInNewContext(component, {...context, exports: componentExports});
  return {
    requests,
    render(path = '/api/v1/example') {
      for (const update of updates.splice(0)) update();
      cursor = 0;
      const renderPage = exports.useLearningPage;
      return renderPage(path, decode);
    },
    settings(value: Permissions, page: Page) {
      const tree = componentExports.CollectionPermissionSettings({id: 'collection', value, dataRevision: page.dataRevision, onSaved: page.reload});
      const switches = tree.props.children.find(child => child?.type === componentExports.CollectionPermissionSwitches);
      const button = tree.props.children.find(child => child?.type === 'button');
      assert.ok(switches); assert.ok(button);
      return {value: switches.props.value, save: button.props.onClick,
        toggle(field: keyof Permissions) {switches.props.change({...switches.props.value, [field]: !switches.props.value[field]}, field);},
      };
    },
    flushEffects() {for (const effect of effects.splice(0)) effect();},
    retry() {assert.ok(retry); return retry();},
  };
}

for (const queued of [false, true]) for (const failure of [false, true]) test(`superseded GET is ignored: queued=${queued}, failure=${failure}`, async () => {
  const hook = learningPage();
  let page = hook.render(); hook.flushEffects();
  if (queued) {
    if (failure) hook.requests[0].reject(new Error('old failure'));
    else hook.requests[0].resolve('old data');
    await tick(); // Queue setResult before reload, without letting React apply it.
  }
  assert.equal(page.reload(), 1);
  if (!queued) {
    if (failure) hook.requests[0].reject(new Error('old failure'));
    else hook.requests[0].resolve('old data');
    await tick(); // The old effect is still live, but reload has synchronously superseded it.
  }
  page = hook.render(); hook.flushEffects();
  assert.equal(page.data, undefined); assert.equal(page.dataRevision, -1);
  assert.equal(page.failed, false); assert.equal(page.busy, true);
  hook.requests[1].resolve('fresh data'); await tick();
  page = hook.render();
  assert.equal(page.data, 'fresh data'); assert.equal(page.dataRevision, 1);
  assert.equal(page.busy, false); assert.ok(page.loadedAt);
});

for (const field of ['allowSaveForLearning', 'allowTeaching'] as const) for (const from of [false, true]) test(`hook + settings: queued GET and PATCH completion, ${field} ${from}`, async () => {
  const hook = learningPage(), initial = {allowSaveForLearning: from, allowTeaching: from};
  let cached = initial;
  function render() {
    const page = hook.render();
    if (page.data) cached = page.data as Permissions;
    const form = hook.settings(cached, page); hook.flushEffects();
    return {page, form};
  }
  render(); hook.requests[0].resolve(initial); await tick();
  let view = render(); view.form.toggle(field);
  view = render(); view.form.save(); render();
  assert.deepEqual(JSON.parse(JSON.stringify(hook.requests[1].body)), {[field]: !from});
  view.page.reload(); render();
  // Resolve the old GET first, then PATCH, applying all updates in one render.
  hook.requests[2].resolve({...initial}); hook.requests[1].resolve({}); await tick();
  view = render(); assert.equal(view.form.value[field], !from); assert.equal(view.page.dataRevision, 0);
  view.form.save(); assert.equal(hook.requests.length, 4, 'empty Save only leaves the reload GET');
  hook.requests[3].reject(new Error('offline')); await tick();
  view = render(); assert.equal(view.page.failed, true); assert.equal(view.form.value[field], !from);
  view.page.reload(); render(); hook.requests[4].resolve({...initial}); await tick();
  view = render(); assert.equal(view.form.value[field], from, 'newer realtime GET wins');
});

test('failed reload preserves the successful data revision; online retry advances request order', async () => {
  const hook = learningPage();
  hook.render(); hook.flushEffects(); hook.requests[0].resolve('initial'); await tick();
  let page = hook.render(); assert.equal(page.dataRevision, 0);
  assert.equal(page.reload(), 1); page = hook.render(); hook.flushEffects();
  assert.equal(page.data, 'initial'); assert.equal(page.dataRevision, 0); assert.equal(page.busy, true);
  hook.requests[1].reject(new Error('offline')); await tick();
  page = hook.render();
  assert.equal(page.failed, true); assert.equal(page.busy, false); assert.equal(page.data, undefined);
  assert.equal(page.dataRevision, 0, 'a failure must not clear a saved permission overlay');
  assert.equal(hook.retry(), 2); hook.render(); hook.flushEffects();
  hook.requests[2].resolve('realtime'); await tick();
  page = hook.render(); assert.equal(page.dataRevision, 2); assert.equal(page.data, 'realtime');
  page = hook.render('/api/v1/other'); hook.flushEffects();
  assert.equal(page.data, undefined); assert.equal(page.dataRevision, -1); assert.equal(page.busy, true);
});
