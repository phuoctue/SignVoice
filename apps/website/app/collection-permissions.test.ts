import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

type Permissions = {allowSaveForLearning: boolean; allowTeaching: boolean};
type Element = {type: unknown; props: {children: Element[]; value: Permissions; onChange: (event: {currentTarget: {checked: boolean}}) => void; onClick: () => void}};
const fields = ['allowSaveForLearning', 'allowTeaching'] as const;
const source = readFileSync(new URL('../components/collection-permissions.tsx', import.meta.url), 'utf8');
const {transformSync} = createRequire(import.meta.url)('next/dist/build/swc');
const compiled = transformSync(source, {jsc: {target: 'es2022', parser: {syntax: 'typescript', tsx: true}, transform: {react: {runtime: 'automatic'}}}, module: {type: 'commonjs'}}).code;

// Queue hook updates separately from effects to expose Save before React commits them.
function settings(initial: Permissions, response: Partial<Permissions> = {}) {
  const slots: unknown[] = [], updates: (() => void)[] = [], effects: (() => void)[] = [];
  const writes: Partial<Permissions>[] = [];
  let cursor = 0, value = initial, saved = 0, fail = false;
  const exports: Record<string, (props: unknown) => Element> = {};
  const jsx = (type: unknown, props: Element['props']): Element => ({type, props});
  runInNewContext(compiled, {exports, AbortController, require(name: string) {
    if (name === 'react/jsx-runtime') return {jsx, jsxs: jsx};
    if (name === 'react') return {
      useId: () => 'permissions',
      useState(initial: unknown) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], (next: unknown) => updates.push(() => {slots[index] = typeof next === 'function' ? next(slots[index]) : next;})];
      },
      useRef(initial: unknown) {const index = cursor++; slots[index] ??= {current: initial}; return slots[index];},
      useEffect(effect: () => void, deps: unknown[]) {
        const index = cursor++;
        const previous = slots[index] as unknown[] | undefined;
        if (!previous || deps.some((dep, i) => dep !== previous[i])) {slots[index] = deps; effects.push(effect);}
      },
    };
    if (name.endsWith('/i18n/client')) return {useT: () => (key: string) => key};
    if (name === './app-session-guard') return {useAppAccount: () => ({request: async (_url: string, _parse: unknown, options: {body: Partial<Permissions>}) => {
      writes.push(JSON.parse(JSON.stringify(options.body)));
      if (fail) throw new Error('offline');
      return response;
    }})};
    if (name === './ui-app/button') return {Button: 'button'};
    if (name === '../lib/notify') return {notify: {success() {}}};
    if (name === '../lib/auth-session' || name.endsWith('.css')) return {};
    throw new Error(`Unexpected import ${name}`);
  }});
  function render(next = value) {
    value = next;
    for (const update of updates.splice(0)) update();
    cursor = 0;
    const tree = exports.CollectionPermissionSettings({id: 'owner-collection', value, onSaved: () => saved++}) as Element;
    const children = tree.props.children as Element[];
    const switches = children.find(child => child?.type === exports.CollectionPermissionSwitches);
    const button = children.find(child => child?.type === 'button');
    assert.ok(switches); assert.ok(button);
    return {
      displayed: switches.props.value as Permissions,
      toggle(field: keyof Permissions, checked: boolean) {
        const inputs = exports.CollectionPermissionSwitches(switches.props).props.children.map((row: Element) => row.props.children[1]);
        inputs[fields.indexOf(field)].props.onChange({currentTarget: {checked}});
      },
      save: button.props.onClick as () => void,
    };
  }
  return {render, writes, flushEffects() {for (const effect of effects.splice(0)) effect();}, get saved() {return saved;}, fail() {fail = true;}};
}

for (const edited of fields) for (const from of [true, false]) {
  const untouched = edited === 'allowTeaching' ? 'allowSaveForLearning' : 'allowTeaching';
  const initial = {allowSaveForLearning: from, allowTeaching: from};
  const fresh = {...initial, [untouched]: !from};
  for (const saveOldRender of [true, false]) test(`Save during refresh: ${edited}, ${from} -> ${!from}, old handler=${saveOldRender}`, async () => {
    const form = settings(initial);
    form.render().toggle(edited, !from);
    form.flushEffects();
    const old = form.render();
    const refreshed = form.render(fresh);
    form.flushEffects();
    // Do not commit any update queued by the refresh effect before clicking Save.
    (saveOldRender ? old : refreshed).save();
    assert.deepEqual(form.writes, [{[edited]: !from}]);
    assert.equal(refreshed.displayed[edited], !from);
    assert.equal(refreshed.displayed[untouched], !from);
    await new Promise(resolve => setImmediate(resolve));
    const confirmed = form.render();
    assert.equal(confirmed.displayed[edited], !from, 'success remains visible before props acknowledge it');
    confirmed.save();
    assert.equal(form.writes.length, 1, 'successful save clears explicit edits');
    assert.equal(form.saved, 1);
  });
}

for (const from of [true, false]) test(`Refresh without owner edits sends nothing: ${from} -> ${!from}`, () => {
  const form = settings({allowSaveForLearning: from, allowTeaching: from});
  const old = form.render();
  form.flushEffects();
  const fresh = form.render({allowSaveForLearning: !from, allowTeaching: !from});
  form.flushEffects();
  old.save(); fresh.save();
  assert.deepEqual(form.writes, []);
  assert.equal(fresh.displayed.allowSaveForLearning, !from);
  assert.equal(fresh.displayed.allowTeaching, !from);
});

for (const edited of fields) for (const from of [true, false]) test(`Confirmed save with unchanged props: ${edited}, ${from} -> ${!from}`, async () => {
  const initial = {allowSaveForLearning: from, allowTeaching: from};
  const form = settings(initial);
  form.render().toggle(edited, !from);
  form.render().save();
  await new Promise(resolve => setImmediate(resolve));
  const confirmed = form.render();
  assert.equal(confirmed.displayed[edited], !from, 'stalled reload keeps the acknowledged value');
  confirmed.save();
  assert.deepEqual(form.writes, [{[edited]: !from}], 'repeat Save sends nothing');
  // A failed reload leaves the parent supplying the same lastCollection object.
  assert.equal(form.render(initial).displayed[edited], !from, 'failed reload keeps the acknowledged value');
  form.render().toggle(edited, from);
  form.render().toggle(edited, !from);
  form.render().save();
  assert.equal(form.writes.length, 1, 'toggle back compares against the acknowledged value');
  assert.equal(form.render({...initial}).displayed[edited], from, 'a later realtime GET overrides the acknowledgment');
  form.render().save();
  assert.equal(form.writes.length, 1, 'fresh props never become edits');
  assert.equal(form.saved, 1);
});

test('PATCH response supplies acknowledged permissions, including an untouched field', async () => {
  const form = settings({allowSaveForLearning: false, allowTeaching: true}, {allowSaveForLearning: true, allowTeaching: false});
  form.render().toggle('allowSaveForLearning', true);
  form.render().save();
  await new Promise(resolve => setImmediate(resolve));
  const confirmed = form.render();
  assert.equal(confirmed.displayed.allowSaveForLearning, true);
  assert.equal(confirmed.displayed.allowTeaching, false);
  confirmed.save();
  assert.deepEqual(form.writes, [{allowSaveForLearning: true}]);
});

test('editing an acknowledged value sends the new explicit edit only', async () => {
  const form = settings({allowSaveForLearning: false, allowTeaching: false});
  form.render().toggle('allowTeaching', true);
  form.render().save();
  await new Promise(resolve => setImmediate(resolve));
  form.render().toggle('allowTeaching', false);
  form.render().save();
  assert.deepEqual(form.writes, [{allowTeaching: true}, {allowTeaching: false}]);
});

test('successive sparse saves retain earlier acknowledgments when the response has no permissions', async () => {
  const form = settings({allowSaveForLearning: false, allowTeaching: false});
  for (const field of fields) {
    form.render().toggle(field, true);
    form.render().save();
    await new Promise(resolve => setImmediate(resolve));
  }
  const confirmed = form.render();
  assert.equal(confirmed.displayed.allowSaveForLearning, true);
  assert.equal(confirmed.displayed.allowTeaching, true);
  confirmed.save();
  assert.deepEqual(form.writes, [{allowSaveForLearning: true}, {allowTeaching: true}]);
});

test('toggle back to current props removes the edit', () => {
  const form = settings({allowSaveForLearning: false, allowTeaching: true});
  form.render().toggle('allowSaveForLearning', true);
  form.render().toggle('allowSaveForLearning', false);
  form.render().save();
  assert.deepEqual(form.writes, []);
});

test('a failed save retains explicit edits through a refresh', async () => {
  const form = settings({allowSaveForLearning: true, allowTeaching: false});
  form.render().toggle('allowSaveForLearning', false);
  form.fail();
  form.render().save();
  await new Promise(resolve => setImmediate(resolve));
  const fresh = form.render({allowSaveForLearning: true, allowTeaching: true});
  assert.equal(fresh.displayed.allowSaveForLearning, false);
  assert.equal(fresh.displayed.allowTeaching, true);
  fresh.save();
  assert.deepEqual(form.writes, [{allowSaveForLearning: false}, {allowSaveForLearning: false}]);
  assert.equal(form.saved, 0);
});
