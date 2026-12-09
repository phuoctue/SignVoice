"use client";

import { Bell, BookOpen, Clock, GraduationCap, Info, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import {NotificationContext} from "../../../../components/app-notifications";
import {DeleteAllNotifications} from "../../../../components/notification-delete-all";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { studyingRoute } from "../../../../lib/app-routes";
import { record } from "../../../../lib/auth-session";
import type { Notice } from "../../../../lib/notifications";
import { AccountLoading, decodeAccountSettings } from "../ho-so/account-ui";
import { LearningError, LearningRefresh } from "../tu-dien/learn-controls";
import { useLearningPage } from "../tu-dien/use-learning-page";

export default function NotificationsPage() {
  const router = useRouter();
  const { request, isGuest } = useAppAccount();
  const shared = useContext(NotificationContext);
  const inbox = {data: shared?.items ?? (isGuest ? [] : undefined), busy: !isGuest && !shared?.items && !shared?.failed, failed: shared?.failed, reload: () => shared?.reload?.()};
  const settings = useLearningPage("/api/v1/users/settings", decodeAccountSettings);
  const [acknowledged, setAcknowledged] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);

  async function write(operation: (signal: AbortSignal) => Promise<void>, fallback: string) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError("");
    try {
      await operation(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(fallback);
    } finally {
      if (!controller.signal.aborted) { action.current = null; setPending(false); }
    }
  }

  function open(item: Notice) {
    if (item.read || acknowledged.has(item.id)) {
      if (item.reward) router.push("/app/phan-thuong");
      else if (item.learning) router.push(studyingRoute.next);
      return;
    }
    void write(async (signal) => {
      await request(`/api/v1/users/notifications/${item.id}`, record, { method: "PATCH", body: { read: true }, signal });
      if (signal.aborted) return;
      setAcknowledged((previous) => new Set([...previous, item.id]));
      window.dispatchEvent(new Event("signvoice:notifications-read"));
      if (item.reward) router.push("/app/phan-thuong");
      else if (item.learning) router.push(studyingRoute.next);
    }, "Chưa mở được thông báo. Hãy thử lại.");
  }

  const reload = () => { settings.reload(); inbox.reload(); };
  const enabled = settings.data?.notifications;
  return <div className="account-page account-inbox" aria-busy={pending}>
    <LearningRefresh title="Thông báo" refresh={reload} busy={inbox.busy || settings.busy || pending} toolbar={false} />
    <div className="account-switch-row">
      <label htmlFor="inbox-updates">Nhận cập nhật <small id="inbox-updates-help">Ký hiệu mới và gợi ý ôn tập. Lịch học được đặt riêng.</small></label>
      <input type="checkbox" role="switch" id="inbox-updates" aria-describedby="inbox-updates-help"
        disabled={enabled === undefined || pending || settings.busy} checked={enabled ?? false} aria-checked={enabled ?? false}
        onChange={(event) => {
          const next = event.currentTarget.checked;
          void write(async (signal) => {
            await request("/api/v1/users/settings", decodeAccountSettings, { method: "PATCH", body: { notificationsEnabled: next }, signal });
            if (!signal.aborted) settings.reload();
          }, "Chưa lưu được cài đặt thông báo. Hãy thử lại.");
        }} />
    </div>
    <section className="account-card">
      <h2>Lịch học của bạn</h2>
      <p>{enabled && settings.data?.reminder ? `Nhắc học lúc ${settings.data.reminder}` : "Chọn giờ học để duy trì thói quen mỗi ngày."}</p>
      <Button variant="ghost" className="hub-text-button" asChild><AppLink href="/app/ho-so/lich-hoc">
        <Clock size={18} strokeWidth={1.85} aria-hidden="true" />Đặt lịch học
      </AppLink></Button>
      <p className="account-note-inline">
        <Info size={16} strokeWidth={1.85} aria-hidden="true" />
        <span>Thông báo đẩy ngoài màn hình hỗ trợ trên ứng dụng Android; bạn vẫn có thể xem toàn bộ hộp thư tại đây.</span>
      </p>
    </section>
    {(inbox.busy || settings.busy) && <AccountLoading />}
    {inbox.busy && !inbox.data && <ListSkeleton variant="rows" count={3} />}
    {inbox.failed && <LearningError message="Chưa tải được hộp thư. Hãy thử lại." retry={inbox.reload} />}
    {settings.failed && <LearningError message="Chưa tải được cài đặt thông báo. Hộp thư vẫn có thể xem được." retry={settings.reload} />}
    {error && <p className="hub-error" role="alert">{error}</p>}
    {!inbox.busy && !inbox.failed && inbox.data?.length === 0 && <div className="lib-empty" role="status">
      <Bell size={52} strokeWidth={1.6} aria-hidden="true" />
      <h2>Chưa có thông báo</h2><p>Từ mới và lời nhắc ôn tập sẽ xuất hiện tại đây.</p>
    </div>}
    <div className="notification-list-actions"><DeleteAllNotifications count={shared?.total ?? inbox.data?.length ?? 0} disabled={pending || shared?.deleting || !inbox.data} onConfirm={shared?.clear} /></div>
    {inbox.data?.map((item) => {
      const read = item.read || acknowledged.has(item.id);
      const ItemIcon = item.review ? GraduationCap : BookOpen;
      const content = <>
        <ItemIcon size={22} strokeWidth={1.85} aria-hidden="true" />
        <span><strong>{item.title}</strong><span>{item.body}</span><small>{read ? "Đã đọc" : "Chưa đọc"}</small></span>
      </>;
      return <div key={item.id} className="account-card notification-row">
        <button type="button" className="account-notification" data-read={read} disabled={pending || shared?.deleting} onClick={() => open(item)}>{content}</button>
        <button type="button" className="notification-delete" title="Xóa thông báo" aria-label="Xóa thông báo" disabled={pending || shared?.deleting} onClick={() => shared?.remove?.(item.id)}><Trash2 size={20} aria-hidden="true" /></button>
      </div>;
    })}
  </div>;
}
