"use client";
import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";


import { RefreshCw } from "lucide-react";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { record } from "../../../../../lib/auth-session";
import { LearningError } from "../../tu-dien/learn-controls";
import { useLearningPage } from "../../tu-dien/use-learning-page";
import { AccountLoading, decodeAccountSettings, decodeProfile } from "../account-ui";

const countConversations = (value: unknown) => { const data = record(value); const total = data?.total; if (typeof total === "number" && Number.isFinite(total) && total >= 0) return total; return Array.isArray(data?.items) ? data.items.length : undefined; };
const countFavorites = (value: unknown) => Array.isArray(value) ? value.length : undefined;

export function SyncPanel() {
  const t = useT("app");
  const format = new Intl.DateTimeFormat(useLocale(), { dateStyle: "short", timeStyle: "short" });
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
        <strong>{busy ? t("syncing") : t("accountData")}</strong>
        <p>{loadedAt ? t("lastLoadedAt", { time: format.format(loadedAt).replace(", ", " · ") }) : t("dataHasNotLoadedYet")}</p>
      </div>
    </div>
    <div className="account-sync-stats">
      <div className="account-sync-stat">
        <span>{t("conversations")}</span>
        <strong>{conversations.data ?? 0}</strong>
      </div>
      <div className="account-sync-stat">
        <span>{t("favoriteSigns")}</span>
        <strong>{favorites.data ?? 0}</strong>
      </div>
    </div>
    {busy && <AccountLoading />}
    {(profile.failed || settings.failed || conversations.failed || favorites.failed) && <LearningError message={t("unableToSync")} retry={reload} />}
    <Button type="button" className="account-full-btn" disabled={busy} onClick={reload}><RefreshCw aria-hidden="true" />{t("syncNow")}</Button>
    <p className="account-hint-note">{t("syncYourProfileSettingsFavoritesAndConversations")}</p>
  </div>;
}
