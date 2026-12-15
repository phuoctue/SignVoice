import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {decodeInbox, notificationDestination} from '../lib/notifications.ts';

type Element = {type: unknown; props: {children?: unknown; className?: string; onClick?: (event: unknown) => void}};
const {transformSync} = createRequire(import.meta.url)('next/dist/build/swc');
const compiled = transformSync(readFileSync(new URL('../components/app-notifications.tsx', import.meta.url), 'utf8'), {
  jsc: {target: 'es2022', parser: {syntax: 'typescript', tsx: true}, transform: {react: {runtime: 'automatic'}}}, module: {type: 'commonjs'},
}).code;

test('popover waits for read acknowledgement, preserves the link on error and opens known/unknown destinations', async () => {
  for (const [kind, route] of [['TEACHER', '/app/giao-vien'], ['UNKNOWN', '/unsafe']]) {
    const notice = decodeInbox({items: [{_id: 'a'.repeat(24), title: 'Notice', body: 'Body', kind, route}]})?.[0];
    assert.ok(notice);
    const destinations: string[] = [], writes: string[] = [];
    let rejectRead: (reason: Error) => void = () => {};
    let resolveRead: () => void = () => {};
    let state = 0, errors = 0, closed = 0;
    const exports: Record<string, () => Element> = {};
    const jsx = (type: unknown, props: Element['props']) => ({type, props});
    runInNewContext(compiled, {exports, Date, Intl, Set, AbortController,
      window: {dispatchEvent() {}}, Event: class {},
      require(name: string) {
        if (name === 'react/jsx-runtime') return {jsx, jsxs: jsx};
        if (name === 'react') return {
          createContext: () => ({}), useContext: () => ({unread: 1, items: [notice]}),
          useEffect() {}, useRef: (value: unknown) => ({current: value}),
          useState: (value: unknown) => [state++ === 0 ? true : typeof value === 'function' ? value() : value, () => {closed++;}],
        };
        if (name === 'next-intl') return {useLocale: () => 'vi'};
        if (name.endsWith('/i18n/client')) return {useT: () => (key: string) => key};
        if (name.endsWith('/i18n/app-navigation')) return {useRouter: () => ({push: (href: string) => destinations.push(href)})};
        if (name === './app-session-guard') return {useAppAccount: () => ({request: (url: string) => {
          writes.push(url); return new Promise<void>((resolve, reject) => {resolveRead = resolve; rejectRead = reject;});
        }})};
        if (name === '../lib/notifications') return {notificationDestination, notificationAge: () => undefined};
        if (name === '../lib/notify') return {notify: {error() {errors++;}}};
        if (name === '../lib/app-routes') return {notificationsRoute: {next: '/app/thong-bao'}};
        if (name === '../lib/navigation-counts') return {badgeText: () => '1'};
        if (name === './app-link') return {AppLink: 'a'};
        if (name === './ui-app/use-dismiss') return {useDismiss() {}};
        if (name === 'clsx') return {clsx: () => ''};
        return {};
      },
    });
    function find(value: unknown): Element | undefined {
      if (Array.isArray(value)) return value.map(find).find(Boolean);
      const node = value as Element | null;
      if (!node?.props) return;
      return node.props.className === 'app-notice' ? node : find(node.props.children);
    }
    const link = find(exports.NotificationBell());
    const onClick = link?.props.onClick;
    assert.ok(onClick);
    const click = () => onClick({button: 0, preventDefault() {}});
    click();
    assert.equal(writes.length, 1);
    assert.deepEqual(destinations, []);
    rejectRead(new Error('offline'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(errors, 1);
    assert.equal(closed, 0);
    click();
    resolveRead();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(destinations, [notificationDestination(notice)]);
    assert.equal(writes.length, 2);
    assert.equal(closed, 1);
  }
});
