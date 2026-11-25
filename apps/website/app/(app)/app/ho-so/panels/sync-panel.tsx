"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { record } from "../../../../../lib/auth-session";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading, decodeAccountSettings, decodeProfile } from "../account-ui";

const format = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const countConversations = (value: unknown) => { const data = record(value); const total = data?.total; if (typeof total === "number" && Number.isFinite(total) && total >= 0) return total; return Array.isArray(data?.items) ? data.items.length : undefined; };
const countFavorites = (value: unknown) => Array.isArray(value) ? value.length : undefined;

export function SyncPanel() {
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const settings = useLearningPage("/api/v1/users/settings", decodeAccountSettings);
  const conversations = useLearningPage("/api/v1/conversations?page=1&limit=1", countConversations);
  const favorites = useLearningPage("/api/v1/favorites", countFavorites);
  const busy = profile.busy || settings.busy || conversations.busy || favorites.busy;
  const reload = () => { profile.reload(); settings.reload(); conversations.reload(); favorites.reload(); };
  const loadedAt = profile.data && settings.data ? profile.loadedAt : undefined;
  return <div className="account-prefs">
    <div className="account-sync-head">
      <span className="account-tile-icon"><MaterialIcon name="sync_rounded" className="size-5" /></span>
      <div className="account-sync-meta">
        <strong>{busy ? "Đang đồng bộ…" : "Dữ liệu tài khoản"}</strong>
        <p>{loadedAt ? `Tải gần nhất: ${format.format(loadedAt).replace(", ", " · ")}` : "Chưa tải dữ liệu thành công."}</p>
      </div>
    </div>
    <div className="account-sync-stats">
      <div className="account-sync-stat">
        <span>Hội thoại</span>
        <strong>{conversations.data ?? 0}</strong>
      </div>
      <div className="account-sync-stat">
        <span>Ký hiệu yêu thích</span>
        <strong>{favorites.data ?? 0}</strong>
      </div>
    </div>
    {busy && <AccountLoading />}
    {(profile.failed || settings.failed || conversations.failed || favorites.failed) && <LearningError message="Không đồng bộ được." retry={reload} />}
    <Button type="button" className="account-full-btn" disabled={busy} onClick={reload}><RefreshCw aria-hidden="true" />Đồng bộ ngay</Button>
    <p className="account-hint-note">Đồng bộ hồ sơ, cài đặt, yêu thích và hội thoại từ máy chủ.</p>
  </div>;
}
