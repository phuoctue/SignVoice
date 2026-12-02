import type {Notice} from './notifications.ts';

export const browserReminderKey = (accountId: string) => `signvoice.browser-reminder:${accountId}`;
/** Foreground polling only, no service worker or push subscription. */
export function showBrowserReminders(accountId: string | null | undefined, items: Notice[]) {
  if (!accountId || typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if (localStorage.getItem(browserReminderKey(accountId)) !== 'on') return;
    for (const item of items) {
      if (!item.reminder || item.read) continue;
      const key = `${browserReminderKey(accountId)}:shown:${item.id}`;
      if (localStorage.getItem(key)) continue;
      const notice = new Notification(item.title, {body: item.body, tag: 'signvoice-study-reminder'});
      notice.onclick = () => {window.focus(); notice.close();};
      localStorage.setItem(key, 'yes');
    }
  } catch { /* Inbox remains available when storage or browser alerts are blocked. */ }
}
