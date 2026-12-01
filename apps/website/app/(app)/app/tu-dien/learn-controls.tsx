"use client";

import { AlertCircle, BookOpen, ChartNoAxesCombined, Compass, LibraryBig, RefreshCw, ScrollText } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "../../../../components/app-link";
import { AppHeaderContent } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { learningHistoryRoute, learningInsightsRoute, signCollectionsRoute, studyingRoute } from "../../../../lib/app-routes";

const tabs = [
  { label: "Khám phá", href: "/app/tu-dien", Icon: Compass },
  { label: "Đang học", href: studyingRoute.next, Icon: BookOpen },
  { label: "Bộ sưu tập", href: signCollectionsRoute.next, Icon: LibraryBig },
  { label: "Tiến độ", href: learningInsightsRoute.next, Icon: ChartNoAxesCombined },
  { label: "Lịch sử học tập", href: learningHistoryRoute.next, Icon: ScrollText },
] as const;

export function LearningTabs({ selected, mobileSecondary = false }: { selected: number; mobileSecondary?: boolean }) {
  const links = tabs.map(({ label, href, Icon }, index) => (
    <AppLink href={href} key={href} aria-current={index === selected ? "page" : undefined}>
      <Icon strokeWidth={1.85} aria-hidden="true" />{label}
    </AppLink>
  ));
  return <>
    <nav className="hub-tabs" aria-label="Trung tâm học">{links}</nav>
    {mobileSecondary && <nav className="hub-secondary-tabs" aria-label="Theo dõi học tập">{links.slice(3)}</nav>}
  </>;
}

export function LearningRefresh({ refresh, busy, title, toolbar = true }: {
  refresh: () => void; busy: boolean; title?: string; toolbar?: boolean;
}) {
  return <>
    <AppHeaderContent title={title} actions={
      <button type="button" className={`app-header-action hub-refresh-mobile${toolbar ? "" : " learn-refresh-all"}`}
        title="Làm mới" aria-label="Làm mới" disabled={busy} onClick={refresh}>
        <MaterialIcon name="refresh" className="size-6" />
      </button>
    } />
    {toolbar && <div className="hub-toolbar">
      <Button variant="ghost" className="hub-text-button" onClick={refresh} disabled={busy}>
        <MaterialIcon name="refresh" className="size-[18px]" />Làm mới
      </Button>
    </div>}
  </>;
}

export type Summary = { learning: number; remembered: number; review: number; total: number };

export function ProgressSummary({ summary }: { summary?: Summary }) {
  return <dl className="learn-summary" aria-label="Tổng hợp tiến độ">
    {([["learning", "Đang học"], ["remembered", "Đã nhớ"], ["review", "Cần ôn"]] as const).map(([key, label]) =>
      <div key={key}>
        <dt>{label}</dt>
        <dd><strong>{summary?.[key] ?? 0}</strong><span>từ</span></dd>
      </div>
    )}
  </dl>;
}

export function LearningPager({ page, pages, busy, nextDisabled = false, change, children }: {
  page: number; pages: number; busy?: boolean; nextDisabled?: boolean; change: (page: number) => void; children?: ReactNode;
}) {
  if (pages <= 1) return null;
  return <>
    <nav className="hub-pagination" aria-label="Phân trang học tập">
      <Button variant="ghost" className="hub-text-button" disabled={busy || page <= 1} onClick={() => change(page - 1)}>Trang trước</Button>
      <span>Trang {page}/{pages}</span>
      <Button variant="ghost" className="hub-text-button" disabled={busy || nextDisabled || page >= pages} onClick={() => change(page + 1)}>Trang sau</Button>
    </nav>
    {children}
  </>;
}

export function LearningError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="hub-error hub-error-card">
    <span className="hub-error-icon" aria-hidden="true">
      <AlertCircle size={22} />
    </span>
    <div className="hub-error-copy">
      <p role="alert">{message}</p>
      <span className="hub-error-hint">Dữ liệu học tập đã lưu của bạn vẫn an toàn.</span>
    </div>
    <Button variant="outline" className="hub-error-retry" onClick={retry}>
      <RefreshCw size={15} aria-hidden="true" />
      Thử lại
    </Button>
  </div>;
}
