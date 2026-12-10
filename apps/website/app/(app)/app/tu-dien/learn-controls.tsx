"use client";
import { useLocale } from "next-intl";
import { webNetworkEmptyHint } from "../../../../lib/network-copy";
import { useT } from "../../../../lib/i18n/client";

import { AlertCircle, RefreshCw, WifiOff } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { AppHeaderContent } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";

export { LearningTabs } from "../../../../components/learning-tabs";

export function LearningRefresh({ refresh, busy, title, toolbar = true }: {
  refresh: () => void; busy: boolean; title?: string; toolbar?: boolean;
}) {
  const t = useT("app");
  return <>
    <AppHeaderContent title={title} actions={
      <button type="button" className={`app-header-action hub-refresh-mobile${toolbar ? "" : " learn-refresh-all"}`}
        title={t("refresh")} aria-label={t("refresh")} disabled={busy} onClick={refresh}>
        <MaterialIcon name="refresh" className="size-6" />
      </button>
    } />
    {toolbar && <div className="hub-toolbar">
      <Button variant="ghost" className="hub-text-button" onClick={refresh} disabled={busy}>
        <MaterialIcon name="refresh" className="size-[18px]" />{t("refresh")}
      </Button>
    </div>}
  </>;
}

export type Summary = { learning: number; remembered: number; review: number; total: number };

export function ProgressSummary({ summary }: { summary?: Summary }) {
  const t = useT("app");
  return <dl className="learn-summary" aria-label={t("progressSummaryLabel")}>
    {([["learning", "learnStageLearning"], ["remembered", "learnStageRemembered"], ["review", "learnStageReview"]] as const).map(([key, label]) =>
      <div key={key}>
        <dt>{t(label)}</dt>
        <dd><strong>{summary?.[key] ?? 0}</strong><span>{t("words")}</span></dd>
      </div>
    )}
  </dl>;
}

export function LearningPager({ page, pages, busy, nextDisabled = false, change, children }: {
  page: number; pages: number; busy?: boolean; nextDisabled?: boolean; change: (page: number) => void; children?: ReactNode;
}) {
  const t = useT("app");
  if (pages <= 1) return null;
  return <>
    <nav className="hub-pagination" aria-label={t("learnPagerLabel")}>
      <Button variant="ghost" className="hub-text-button" disabled={busy || page <= 1} onClick={() => change(page - 1)}>{t("learnPagerPrev")}</Button>
      <span>{t("learnPagerPage", { page, pages })}</span>
      <Button variant="ghost" className="hub-text-button" disabled={busy || nextDisabled || page >= pages} onClick={() => change(page + 1)}>{t("learnPagerNext")}</Button>
    </nav>
    {children}
  </>;
}

export function LearningError({ message, retry, busy = false }: { message: string; retry: () => void; busy?: boolean }) {
  const t = useT("app");
  const locale = useLocale();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncStatus = () => setIsOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    syncStatus();
    window.addEventListener("offline", syncStatus);
    window.addEventListener("online", syncStatus);
    return () => {
      window.removeEventListener("offline", syncStatus);
      window.removeEventListener("online", syncStatus);
    };
  }, []);

  return <div className="hub-error hub-error-card" data-offline={isOffline ? "true" : "false"}>
    <span className="hub-error-icon" aria-hidden="true">
      {isOffline ? <WifiOff size={22} /> : <AlertCircle size={22} />}
    </span>
    <div className="hub-error-copy">
      <p role="alert">{message}</p>
      <span className="hub-error-hint">{webNetworkEmptyHint(isOffline, locale)}</span>
    </div>
    <Button variant="outline" className="hub-error-retry" onClick={retry} disabled={busy}>
      <RefreshCw size={15} aria-hidden="true" />
      {t("tryAgain")}
    </Button>
  </div>;
}
