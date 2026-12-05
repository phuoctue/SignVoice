"use client";

import {RewardAchievements} from './reward-achievements';
import { clsx } from "clsx";
import { Bell } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { notificationsRoute, studyingRoute } from "../lib/app-routes";
import { record } from "../lib/auth-session";
import { decodeInbox, type Notice } from "../lib/notifications";
import { notify } from "../lib/notify";
import {showBrowserReminders} from '../lib/browser-reminders';
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { useDismiss } from "./ui-app/use-dismiss";

const NOTIFICATION_INTERVAL = 60_000;
const NOTIFICATION_VISIBILITY_AGE = 30_000;
const NOTIFICATION_MAX_BACKOFF = 300_000;
const NOTIFICATION_PREVIEW = 5;

type Group = Notice & { ids: string[]; count: number };

/** Same title and body means the same message again (for example one study reminder per day): show it once with a count. */
function groupNotices(items: Notice[]): Group[] {
  const groups = new Map<string, Group>();
  for (const item of items) {
    const key = `${item.title}
${item.body}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { ...item, ids: item.read ? [] : [item.id], count: 1 });
    else {
      group.count += 1;
      group.read &&= item.read;
      if (!item.read) group.ids.push(item.id);
    }
  }
  return [...groups.values()];
}

type Inbox = { unread: number; items?: Notice[]; failed?: boolean };

/** Null for guests, who have no inbox. */
export const NotificationContext = createContext<Inbox | null>(null);

export function useNotifications(): Inbox | null {
  const { request, isGuest, id: accountId } = useAppAccount();
  const [inbox, setInbox] = useState<Inbox>({ unread: 0 });
  useEffect(() => {
    if (isGuest) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let busy = false;
    let lastStarted = -Infinity;
    let nextPoll = 0;
    let delay = NOTIFICATION_INTERVAL;
    let reread = false;

    function schedule() {
      window.clearTimeout(timer);
      if (controller.signal.aborted || document.hidden || busy) return;
      timer = window.setTimeout(load, Math.max(0, nextPoll - Date.now()));
    }

    async function load() {
      window.clearTimeout(timer);
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      lastStarted = Date.now();
      try {
        const next = await request("/api/v1/users/notifications", (value) => {
          const unread = record(value)?.unread;
          if (typeof unread === "number" && Number.isSafeInteger(unread) && unread >= 0) return { unread, items: decodeInbox(value) ?? [] };
        }, { signal: controller.signal });
        if (!controller.signal.aborted) {setInbox(next); showBrowserReminders(accountId, next.items);}
        delay = NOTIFICATION_INTERVAL;
      } catch {
        // Keep the last known badge and list when the inbox cannot be refreshed.
        if (!controller.signal.aborted) setInbox((last) => ({ ...last, failed: true }));
        delay = Math.min(delay * 2, NOTIFICATION_MAX_BACKOFF);
      } finally {
        nextPoll = Date.now() + delay;
        busy = false;
        if (reread) {
          reread = false;
          void load();
        } else schedule();
      }
    }

    function onVisibilityChange() {
      if (!document.hidden && delay === NOTIFICATION_INTERVAL &&
          Date.now() - lastStarted > NOTIFICATION_VISIBILITY_AGE) {
        void load();
      } else {
        schedule();
      }
    }

    function onRead() {
      if (busy) reread = true;
      else void load();
    }

    void load();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("signvoice:notifications-read", onRead);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("signvoice:notifications-read", onRead);
    };
  }, [request, isGuest, accountId]);
  return isGuest ? null : inbox;
}

/** The bell with its popover, placed inside a positioned header. */
export function NotificationBell() {
  const inbox = useContext(NotificationContext);
  const { request } = useAppAccount();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  useDismiss(root, open, (by) => close(by === "escape"));
  useEffect(() => { if (open) panel.current?.focus(); }, [open]);

  if (!inbox) return null;
  const { unread, items, failed } = inbox;
  const label = unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo";

  function markRead({ ids, read }: Group) {
    if (read) return;
    // A read notice is no longer a button, so focus stays in the popover.
    panel.current?.focus();
    Promise.all(ids.map((id) => request(`/api/v1/users/notifications/${id}`, record, { method: "PATCH", body: { read: true } })))
      .then(() => window.dispatchEvent(new Event("signvoice:notifications-read")))
      .catch(() => notify.error("Chưa đánh dấu được thông báo. Hãy thử lại."));
  }

  return (
    <div ref={root} className="app-notifications"><RewardAchievements />
      <button
        ref={trigger}
        type="button"
        data-testid="app-notifications"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="app-header-action app-header-icon"
        onClick={() => {
          if (open) close(false);
          else {
            setOpen(true);
            window.dispatchEvent(new Event("signvoice:notifications-read"));
          }
        }}
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && <span className="app-notification-badge" aria-hidden="true" />}
      </button>

      {open && (
        <div ref={panel} role="dialog" aria-label="Thông báo" tabIndex={-1} className="app-notifications-panel" data-testid="app-notifications-panel">
          <div className="app-notifications-head">
            <h2>Thông báo</h2>
            <button type="button" onClick={() => close(true)}>Đóng</button>
          </div>
          {items?.length ? (
            <ul>
              {groupNotices(items).slice(0, NOTIFICATION_PREVIEW).map((item) => {
                const content = <>
                  <span className={clsx("app-notice-dot", item.read && "invisible")} aria-hidden="true" />
                  <span><strong>{item.title}{item.count > 1 && <span className="app-notice-count"> ×{item.count}</span>}</strong><span className="app-notice-body">{item.body}</span>{!item.read && <span className="sr-only">Chưa đọc</span>}</span>
                </>;
                return (
                  <li key={item.id}>
                    {item.reward
                      ? <AppLink href="/app/phan-thuong" className="app-notice" onClick={() => { markRead(item); close(false); }}>{content}</AppLink>
                      : item.learning
                      ? <AppLink href={studyingRoute.next} className="app-notice" onClick={() => { markRead(item); close(false); }}>{content}</AppLink>
                      : item.read
                        ? <div className="app-notice">{content}</div>
                        : <button type="button" className="app-notice" onClick={() => markRead(item)}>{content}</button>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status">{items ? "Chưa có thông báo." : failed ? "Chưa tải được thông báo. Hãy thử lại sau." : "Đang tải thông báo…"}</p>
          )}
          <AppLink href={notificationsRoute.next} className="app-notifications-all" onClick={() => close(false)}>Xem tất cả</AppLink>
        </div>
      )}
    </div>
  );
}
