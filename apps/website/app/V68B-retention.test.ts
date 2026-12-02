import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {decodeRetention} from '../lib/learning-retention.ts';
import {browserReminderKey, showBrowserReminders} from '../lib/browser-reminders.ts';

test('V68B uses complete server streak and validates weekly goals', () => {
  const raw = {date: '2026-12-02', timeZone: 'Asia/Ho_Chi_Minh', streak: {days: 65, studiedToday: true}, weekly: {unit: 'words', target: 35, done: 40}};
  assert.equal(decodeRetention(raw)?.streak.days, 65);
  assert.equal(decodeRetention({...raw, weekly: {unit: 'minutes', target: 0, done: 0}}), undefined);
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
