"use client";

import { RefreshCw } from "lucide-react";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { record } from "../../../../../lib/auth-session";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { AccountLoading, decodeAccountSettings, decodeProfile } from "../account-ui";

const format = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const countConversations = (value: unknown) => { const data = record(value); const total = data?.total; if (typeof total === "number" && Number.isFinite(total) && total >= 0) return total; return Array.isArray(data?.items) ? data.items.length : undefined; };
const countFavorites = (value: unknown) => Array.isArray(value) ? value.length : undefined;

export default function SyncPage() {
  const profile = useLearningPage("/api/v1/users/profile", decodeProfile);
  const settings = useLearningPage("/api/v1/users/settings", decodeAccountSettings);
  const conversations = useLearningPage("/api/v1/conversations?page=1&limit=1", countConversations);
  const favorites = useLearningPage("/api/v1/favorites", countFavorites);
  const busy = profile.busy || settings.busy || conversations.busy || favorites.busy;
  const reload = () => { profile.reload(); settings.reload(); conversations.reload(); favorites.reload(); };
  const loadedAt = profile.data && settings.data ? profile.loadedAt : undefined;
  return <div className="account-page account-narrow account-card account-prefs">
    <AppHeaderContent title="Đồng bộ dữ liệu" />
    <div className="account-sync-head">
      <span className="account-tile-icon"><MaterialIcon name="sync_rounded" className="size-6" /></span>
      <div>
        <h2>{busy ? "Đang tải dữ liệu từ máy chủ..." : "Dữ liệu tài khoản"}</h2>
        <p>{loadedAt ? `Tải gần nhất: ${format.format(loadedAt).replace(", ", " · ")}` : "Chưa tải dữ liệu thành công."}</p>
      </div>
    </div>
    <div>
      <p>Hội thoại: {conversations.data ?? 0}</p>
      <p>Ký hiệu yêu thích: {favorites.data ?? 0}</p>
    </div>
    {busy && <AccountLoading />}
    {(profile.failed || settings.failed || conversations.failed || favorites.failed) && <LearningError message="Không đồng bộ được." retry={reload} />}
    <Button type="button" disabled={busy} onClick={reload}><RefreshCw aria-hidden="true" />Đồng bộ ngay</Button>
    <p className="account-notice">Hồ sơ, cài đặt, yêu thích và lịch sử hội thoại được tải lại từ tài khoản hiện tại. Hội thoại được phân trang.</p>
  </div>;
}
