"use client";
import { useT } from "../lib/i18n/client";
import { useLocale } from "next-intl";
import dynamic from "next/dynamic";
import { RewardAchievements } from './reward-achievements';
import { Bell } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { record } from "../lib/auth-session";
import { decodeInbox, type Notice } from "../lib/notifications";
import { notify } from "../lib/notify";
import { showBrowserReminders } from '../lib/browser-reminders';
import { stageNotificationDelete } from "../lib/notification-delete";
import { useAppAccount } from "./app-session-guard";
import { badgeText } from "../lib/navigation-counts";
import './app-notifications.css';

const NOTIFICATION_INTERVAL = 60_000;
const NOTIFICATION_VISIBILITY_AGE = 30_000;
const NOTIFICATION_MAX_BACKOFF = 300_000;

const NotificationPanel = dynamic(
  () => import("./app-notification-panel").then((module) => module.NotificationPanel),
  { ssr: false },
);

export type Inbox = { unread: number; total?: number; items?: Notice[]; failed?: boolean; deleting?: boolean;
  remove?: (id: string) => void; clear?: () => Promise<void>; reload?: () => void };


/** Null for guests, who have no inbox. */
export const NotificationContext = createContext<Inbox | null>(null);

export function useNotifications(): Inbox | null {
  const t = useT("app");
  const locale = useLocale();
  const { request, isGuest, id: accountId } = useAppAccount();
  const [inbox, setInbox] = useState<Inbox>({ unread: 0 });
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const writing = useRef(false);
  const revision = useRef(0);
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    setInbox({unread: 0}); setHidden(new Set());
    setDeleting(false); setClearing(false); writing.current = false;
    if (isGuest) return;
    const controller = new AbortController();
    lifetime.current = controller;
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
      const readRevision = revision.current;
      try {
        const next = await request("/api/v1/users/notifications", (value) => {
          const unread = record(value)?.unread;
          if (typeof unread === "number" && Number.isSafeInteger(unread) && unread >= 0) return { unread, total: typeof record(value)?.total === "number" ? Number(record(value)?.total) : undefined, items: decodeInbox(value, locale) ?? [] };
        }, { signal: controller.signal });
        if (!controller.signal.aborted && readRevision === revision.current) {setInbox(next); showBrowserReminders(accountId, next.items);}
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
  }, [request, isGuest, accountId, locale]);
  const reload = () => window.dispatchEvent(new Event("signvoice:notifications-read"));
  const remove = (id: string) => {
    const signal = lifetime.current?.signal;
    if (writing.current || !signal || signal.aborted) return;
    writing.current = true; setDeleting(true);
    const staged = stageNotificationDelete({signal,
      hide: () => setHidden(last => new Set([...last, id])),
      restore: () => setHidden(last => {const next = new Set(last); next.delete(id); return next;}),
      commit: async () => {
        await request(`/api/v1/users/notifications/${id}`, record, {method: "DELETE", signal});
        revision.current++; reload();
      },
    });
    notify.success(t("notificationDeleted"), {duration: 5000, action: {label: t("undo"), onClick: staged.undo}});
    void staged.done.catch(() => {if (!signal.aborted) notify.error(t("unableToDeleteNotificationsPleaseTryAgain"));})
      .finally(() => {if (!signal.aborted) {writing.current = false; setDeleting(false);}});
  };
  const clear = async () => {
    const signal = lifetime.current?.signal;
    if (writing.current || !signal || signal.aborted) return;
    writing.current = true; revision.current++; setDeleting(true); setClearing(true);
    try {
      await request("/api/v1/users/notifications", record, {method: "DELETE", signal});
      if (!signal.aborted) {revision.current++; setInbox({unread: 0, total: 0, items: []}); reload();}
    } catch {
      if (!signal.aborted) notify.error(t("unableToDeleteNotificationsPleaseTryAgain"));
    } finally {
      if (!signal.aborted) {writing.current = false; setDeleting(false); setClearing(false);}
    }
  };
  const removedUnread = (inbox.items ?? []).filter(item => hidden.has(item.id) && !item.read).length;
  return isGuest ? null : {...inbox, items: clearing ? [] : inbox.items?.filter(item => !hidden.has(item.id)),
    total: clearing ? 0 : Math.max(0, (inbox.total ?? inbox.items?.length ?? 0) - (inbox.items ?? []).filter(item => hidden.has(item.id)).length),
    unread: clearing ? 0 : Math.max(0, inbox.unread - removedUnread), deleting, remove, clear, reload};
}

/** The bell with its popover, placed inside a positioned header. */
export function NotificationBell() {
  const t = useT("app");
  const inbox = useContext(NotificationContext);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus({ preventScroll: true });
  }

  if (!inbox) return null;
  const { unread } = inbox;
  const label = unread ? t("notificationUnread", { unread: unread }) : t("notifications");
  const preload = () => { void import("./app-notification-panel").catch(() => {}); };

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
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => {
          if (open) close(false);
          else {
            setOpen(true);
            window.dispatchEvent(new Event("signvoice:notifications-read"));
          }
        }}
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && <span className="app-count-badge app-notification-badge" aria-hidden="true">{badgeText(unread, 20)}</span>}
      </button>

      {open && <NotificationPanel root={root} inbox={inbox} close={close} />}
    </div>
  );
}
