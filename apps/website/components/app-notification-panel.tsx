"use client";

import { clsx } from "clsx";
import { ArrowRight, Bell, BookOpen, CheckCheck, Clock3, GraduationCap, RotateCcw, Trash2, Trophy, X } from "lucide-react";
import { useLocale } from "next-intl";
import { type RefObject, useEffect, useRef, useState } from "react";
import { notificationsRoute } from "../lib/app-routes";
import { record } from "../lib/auth-session";
import { useRouter } from "../lib/i18n/app-navigation";
import { useT } from "../lib/i18n/client";
import { notificationAge, notificationDestination, type Notice } from "../lib/notifications";
import { notify } from "../lib/notify";
import { AppLink } from "./app-link";
import type { Inbox } from "./app-notifications";
import { useAppAccount } from "./app-session-guard";
import { DeleteAllNotifications } from "./notification-delete-all";
import { useDismiss } from "./ui-app/use-dismiss";

const NOTIFICATION_PREVIEW = 5;

export function NotificationPanel({ root, inbox, close }: { root: RefObject<HTMLDivElement | null>; inbox: Inbox; close: (returnFocus: boolean) => void }) {
  const t = useT("app");
  const locale = useLocale();
  const router = useRouter();
  const opening = useRef(false);
  const { request } = useAppAccount();
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(Date.now);
  const panel = useRef<HTMLDivElement>(null);

  useDismiss(root, !confirming, (by) => close(by === "escape"));
  useEffect(() => {
    // The tall, in-place panel must not scroll its sticky header's document into view.
    panel.current?.focus({ preventScroll: true });
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const { unread, items, failed } = inbox;

  async function openItem(item: Notice) {
    if (opening.current) return;
    opening.current = true;
    try {
      if (!item.read) {
        await request(`/api/v1/users/notifications/${item.id}`, record, { method: "PATCH", body: { read: true } });
        window.dispatchEvent(new Event("signvoice:notifications-read"));
      }
      close(false);
      router.push(notificationDestination(item));
    } catch {
      notify.error(t("unableToMarkTheNotificationAsRead"));
    } finally {
      opening.current = false;
    }
  }

  return (
    <div ref={panel} role="dialog" aria-label={t("notifications")} tabIndex={-1} className="app-notifications-panel" data-testid="app-notifications-panel">
      <div className="app-notifications-head">
        <span className="app-notifications-title-icon"><Bell size={22} aria-hidden="true" /></span>
        <div><h2>{t("notifications")}</h2><p>{t(unread ? "notificationSummaryUnread" : "notificationSummaryRead", { count: unread })}</p></div>
        <button type="button" aria-label={t("closeNotifications")} title={t("closeNotifications")} onClick={() => close(true)}><X size={18} aria-hidden="true" /></button>
      </div>
      {failed && <div className="app-notifications-error" role="alert"><p>{t("unableToLoadNotificationsPleaseTryAgain")}</p><button type="button" onClick={inbox.reload}>{t("tryAgain")}</button></div>}
      {items?.length ? (
        <div className="app-notifications-groups">
          {[false, true].map((read) => {
            const group = [...items].sort((a, b) => Number(a.read) - Number(b.read)).slice(0, NOTIFICATION_PREVIEW).filter((item) => item.read === read);
            return group.length > 0 && <section key={String(read)} aria-label={t(read ? "notificationReadGroup" : "unread")}><h3>{t(read ? "notificationReadGroup" : "unread")}<span>{group.length}</span></h3><ul>{group.map((item) => {
              const Icon = item.kind?.startsWith("TEACHER") ? GraduationCap : item.reward || item.kind === "REWARD" ? Trophy : item.review ? RotateCcw : item.learning || item.kind === "NEW_WORDS" ? BookOpen : item.reminder ? Clock3 : Bell;
              const age = notificationAge(item.createdAt, now);
              const content = <>
                <span className="app-notice-icon"><Icon size={20} aria-hidden="true" /></span>
                <span className="app-notice-copy"><strong>{item.title}</strong><span className="app-notice-body">{item.body}</span>{age && <time dateTime={item.createdAt} title={new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt ?? ""))}>{new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(age.value, age.unit)}</time>}{!item.read && <span className="sr-only">{t("unread")}</span>}</span>
                {!item.read && <span className="app-notice-dot" aria-hidden="true" />}
              </>;
              return (
                <li key={item.id} className={clsx("notification-row", !item.read && "app-notice-unread")}>
                  <AppLink href={notificationDestination(item)} className="app-notice" onClick={(event) => {
                    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    void openItem(item);
                  }}>{content}</AppLink>
                  <button type="button" className="notification-delete" aria-label={t("deleteNotifications")} title={t("deleteNotifications")} disabled={inbox.deleting} onClick={() => { panel.current?.focus({ preventScroll: true }); inbox.remove?.(item.id); }}><Trash2 size={18} aria-hidden="true" /></button>
                </li>
              );
            })}</ul></section>;
          })}
        </div>
      ) : (
        <div className="app-notifications-empty" role="status"><span aria-hidden="true"><Bell size={40} /><CheckCheck size={20} /></span><strong>{items ? t("noNotificationsYet") : failed ? t("notificationUnavailable") : t("loadingNotifications")}</strong>{items && <p>{t("notificationEmptyHint")}</p>}</div>
      )}
      <footer className="app-notifications-footer"><AppLink href={notificationsRoute.next} className="app-notifications-all" onClick={() => close(false)}>{t("viewAll")}<ArrowRight size={16} aria-hidden="true" /></AppLink><DeleteAllNotifications count={inbox.total ?? items?.length ?? 0} disabled={inbox.deleting || !items} onConfirm={inbox.clear} onOpenChange={setConfirming} /></footer>
    </div>
  );
}
