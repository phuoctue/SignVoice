"use client";
import { useT } from "../lib/i18n/client";
import { useLocale } from "next-intl";


import {RewardAchievements} from './reward-achievements';
import { clsx } from "clsx";
import { ArrowRight, Bell, BookOpen, CheckCheck, Clock3, GraduationCap, RotateCcw, Trash2, Trophy, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { notificationsRoute, studyingRoute } from "../lib/app-routes";
import { record } from "../lib/auth-session";
import { decodeInbox, notificationAge, type Notice } from "../lib/notifications";
import { notify } from "../lib/notify";
import {showBrowserReminders} from '../lib/browser-reminders';
import { stageNotificationDelete } from "../lib/notification-delete";
import { DeleteAllNotifications } from "./notification-delete-all";
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { useDismiss } from "./ui-app/use-dismiss";
import { badgeText } from "../lib/navigation-counts";
import './app-notifications.css';

const NOTIFICATION_INTERVAL = 60_000;
const NOTIFICATION_VISIBILITY_AGE = 30_000;
const NOTIFICATION_MAX_BACKOFF = 300_000;
const NOTIFICATION_PREVIEW = 5;

type Inbox = { unread: number; total?: number; items?: Notice[]; failed?: boolean; deleting?: boolean;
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
  const locale = useLocale();
  const inbox = useContext(NotificationContext);
  const { request } = useAppAccount();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(Date.now);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus({preventScroll: true});
  }

  useDismiss(root, open && !confirming, (by) => close(by === "escape"));
  useEffect(() => {
    if (!open) return;
    // The tall, in-place panel must not scroll its sticky header's document into view.
    panel.current?.focus({preventScroll: true});
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [open]);

  if (!inbox) return null;
  const { unread, items, failed } = inbox;
  const label = unread ? t("notificationUnread", { unread: unread }) : t("notifications");

  function markRead({ id, read }: Notice) {
    if (read) return;
    // A read notice is no longer a button, so focus stays in the popover.
    panel.current?.focus({preventScroll: true});
    request(`/api/v1/users/notifications/${id}`, record, { method: "PATCH", body: { read: true } })
      .then(() => window.dispatchEvent(new Event("signvoice:notifications-read")))
      .catch(() => notify.error(t("unableToMarkTheNotificationAsRead")));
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
        {unread > 0 && <span className="app-count-badge app-notification-badge" aria-hidden="true">{badgeText(unread, 20)}</span>}
      </button>

      {open && (
        <div ref={panel} role="dialog" aria-label={t("notifications")} tabIndex={-1} className="app-notifications-panel" data-testid="app-notifications-panel">
          <div className="app-notifications-head">
            <span className="app-notifications-title-icon"><Bell size={22} aria-hidden="true" /></span>
            <div><h2>{t("notifications")}</h2><p>{t(unread ? 'notificationSummaryUnread' : 'notificationSummaryRead', {count: unread})}</p></div>
            <button type="button" aria-label={t("closeNotifications")} title={t("closeNotifications")} onClick={() => close(true)}><X size={18} aria-hidden="true" /></button>
          </div>
          {failed && <div className="app-notifications-error" role="alert"><p>{t('unableToLoadNotificationsPleaseTryAgain')}</p><button type="button" onClick={inbox.reload}>{t('tryAgain')}</button></div>}
          {items?.length ? (
            <div className="app-notifications-groups">
              {[false, true].map(read => {
                const group = [...items].sort((a,b) => Number(a.read) - Number(b.read)).slice(0, NOTIFICATION_PREVIEW).filter(item => item.read === read);
                return group.length > 0 && <section key={String(read)} aria-label={t(read ? 'notificationReadGroup' : 'unread')}><h3>{t(read ? 'notificationReadGroup' : 'unread')}<span>{group.length}</span></h3><ul>{group.map((item) => {
                const Icon = item.kind?.startsWith('TEACHER') ? GraduationCap : item.reward || item.kind === 'REWARD' ? Trophy : item.review ? RotateCcw : item.learning || item.kind === 'NEW_WORDS' ? BookOpen : item.reminder ? Clock3 : Bell;
                const age = notificationAge(item.createdAt, now);
                const content = <>
                  <span className="app-notice-icon"><Icon size={20} aria-hidden="true" /></span>
                  <span className="app-notice-copy"><strong>{item.title}</strong><span className="app-notice-body">{item.body}</span>{age && <time dateTime={item.createdAt} title={new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(item.createdAt ?? ''))}>{new Intl.RelativeTimeFormat(locale, {numeric: 'auto'}).format(age.value, age.unit)}</time>}{!item.read && <span className="sr-only">{t("unread")}</span>}</span>
                  {!item.read && <span className="app-notice-dot" aria-hidden="true" />}
                </>;
                return (
                  <li key={item.id} className={clsx('notification-row', !item.read && 'app-notice-unread')}>
                    {item.href
                      ? <AppLink href={item.href} className="app-notice" onClick={() => {markRead(item); close(false);}}>{content}</AppLink>
                      : item.reward
                      ? <AppLink href="/app/phan-thuong" className="app-notice" onClick={() => { markRead(item); close(false); }}>{content}</AppLink>
                      : item.learning
                      ? <AppLink href={studyingRoute.next} className="app-notice" onClick={() => { markRead(item); close(false); }}>{content}</AppLink>
                      : item.read
                        ? <div className="app-notice">{content}</div>
                        : <button type="button" className="app-notice" onClick={() => markRead(item)}>{content}</button>}
                    <button type="button" className="notification-delete" aria-label={t("deleteNotifications")} title={t("deleteNotifications")} disabled={inbox.deleting} onClick={() => {panel.current?.focus({preventScroll: true}); inbox.remove?.(item.id);}}><Trash2 size={18} aria-hidden="true" /></button>
                  </li>
                );
              })}</ul></section>;
              })}
            </div>
          ) : (
            <div className="app-notifications-empty" role="status"><span aria-hidden="true"><Bell size={40} /><CheckCheck size={20} /></span><strong>{items ? t("noNotificationsYet") : failed ? t('notificationUnavailable') : t("loadingNotifications")}</strong>{items && <p>{t('notificationEmptyHint')}</p>}</div>
          )}
          <footer className="app-notifications-footer"><AppLink href={notificationsRoute.next} className="app-notifications-all" onClick={() => close(false)}>{t("viewAll")}<ArrowRight size={16} aria-hidden="true" /></AppLink><DeleteAllNotifications count={inbox.total ?? items?.length ?? 0} disabled={inbox.deleting || !items} onConfirm={inbox.clear} onOpenChange={setConfirming} /></footer>
        </div>
      )}
    </div>
  );
}
