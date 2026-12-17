import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {decodeRetention, getRetentionSlotState} from '../lib/learning-retention.ts';
import {browserReminderKey, showBrowserReminders} from '../lib/browser-reminders.ts';

test('V68B uses complete server streak and validates weekly goals', () => {
  const raw = {date: '2026-12-02', timeZone: 'Asia/Ho_Chi_Minh', streak: {days: 65, studiedToday: true}, weekly: {unit: 'words', target: 35, done: 40}};
  assert.equal(decodeRetention(raw)?.streak.days, 65);
  assert.equal(decodeRetention({...raw, weekly: {unit: 'minutes', target: 0, done: 0}}), undefined);
});

test('THEMEMOREUIFIX1: home retention slot reserves height only while loading and collapses when data is missing', () => {
  const valid = {date: '2026-12-17', timeZone: 'Asia/Ho_Chi_Minh', streak: {days: 6, studiedToday: true}, weekly: {unit: 'words', target: 25, done: 12}};
  assert.equal(getRetentionSlotState({busy: true, hasData: false, retention: undefined}), 'loading');
  assert.equal(getRetentionSlotState({busy: false, hasData: true, retention: undefined}), 'hidden');
  assert.equal(getRetentionSlotState({busy: false, hasData: false, retention: undefined}), 'hidden');
  assert.equal(getRetentionSlotState({busy: false, hasData: true, retention: {...valid, weekly: {unit: 'words', target: 0, done: 0}}}), 'hidden');
  assert.equal(getRetentionSlotState({busy: false, hasData: true, retention: valid}), 'populated');
  assert.equal(getRetentionSlotState({busy: true, hasData: true, retention: valid}), 'populated');

  const reviewCss = readFileSync(new URL('../components/home-review-card.css', import.meta.url), 'utf8');
  assert.match(reviewCss, /\.home-retention-slot\[data-loading="true"\]\s*\{\s*min-height:/);
  assert.doesNotMatch(reviewCss, /\.home-retention-slot\s*\{\s*min-height:/);
});
test('V68B browser reminder requires opt-in, permission and current eligible unread notice, once per account', () => {
  const original = new Map(['window', 'Notification', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const storage = new Map<string, string>();
  let shown = 0;
  class TestNotification {
    static permission = 'granted';
    constructor(_title: string, _options: unknown) {shown++;}
  }
  try {
    Object.defineProperty(globalThis, 'Notification', {configurable: true, value: TestNotification});
    Object.defineProperty(globalThis, 'window', {configurable: true, value: {Notification: TestNotification}});
    Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {getItem: (key: string) => storage.get(key), setItem: (key: string, value: string) => storage.set(key, value)}});
    const notice = {id: 'notice', title: 'Nhắc học', body: 'Dành vài phút học', read: false, review: false, learning: true, reminder: true};
    showBrowserReminders('a', [notice]); assert.equal(shown, 0);
    storage.set(browserReminderKey('a'), 'on');
    TestNotification.permission = 'denied'; showBrowserReminders('a', [notice]); assert.equal(shown, 0);
    TestNotification.permission = 'granted';
    showBrowserReminders('a', [{...notice, read: true}, {...notice, reminder: false}]); assert.equal(shown, 0);
    showBrowserReminders('a', [notice]); showBrowserReminders('a', [notice]); assert.equal(shown, 1);
    showBrowserReminders('b', [notice]); assert.equal(shown, 1);
  } finally {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
