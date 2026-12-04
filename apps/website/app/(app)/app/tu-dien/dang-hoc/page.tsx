"use client";

import { ChartNoAxesColumn, History, Play, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppLink } from "../../../../../components/app-link";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryRoute, learningInsightsRoute, reviewPlaceholderRoute } from "../../../../../lib/app-routes";
import { LearningError, LearningPager, LearningRefresh, LearningTabs, ProgressSummary } from "../learn-controls";
import { decodeStudying } from "../learn-data";
import { topicColumns } from "../learning-hub";
import { useLearningPage } from "../use-learning-page";
import { isObjectId } from "../library";
import { ListSkeleton } from "../list-skeleton";

const TopicStudy = dynamic(() => import("../topic-study"), {
  ssr: false,
  loading: () => (
    <div className="app-learning-hub learn-topic" role="status" aria-label="Đang mở bài học">
      <div className="learn-topic-sticky-skeleton">
        <span className="app-skeleton-line app-skeleton-title" />
        <span className="app-skeleton-line app-skeleton-mid" />
      </div>
    </div>
  ),
});

import { LearningAssistant } from "./learning-assistant";

export default function Studying() {
  const params = useSearchParams();
  const id = params.get("topic");
  const rawWord = params.get("word");
  const rawPage = Number(params.get("page"));
  const rawStep = params.get("step");
  const initialPage = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : undefined;
  const initialWordId = rawWord && isObjectId(rawWord) ? rawWord.toLowerCase() : undefined;
  const initialStep = rawStep === "camera" ? "CAMERA" : undefined;
  if (id !== null) return isObjectId(id)
    ? <TopicStudy key={`${id.toLowerCase()}:${initialPage ?? ""}:${initialWordId ?? ""}:${initialStep ?? ""}`} id={id.toLowerCase()} initialPage={initialPage} initialWordId={initialWordId} initialStep={initialStep} />
    : <div role="alert"><h1>Không tìm thấy chủ đề</h1><AppLink href="/app/tu-dien">Về Khám phá</AppLink></div>;
  return <StudyingTopics />;
}

function StudyingTopics() {
  const [page, setPage] = useState(1);
  const { data, failed, busy, reload } = useLearningPage(`/api/v1/learning/progress?page=${page}&stage=ALL`, decodeStudying);
  return <div className="app-learning-hub learn-studying" data-testid="learn-studying">
    <LearningRefresh refresh={reload} busy={busy} title="Đang học" />
    <LearningTabs selected={1} />
    <h1>Chủ đề đang học</h1>
    <p className="hub-intro">Hoàn thành bài học để ghi nhớ. Những từ đến hạn sẽ được nhắc ôn theo lịch giãn cách 1 / 3 / 7 / 14 / 30 ngày.</p>
    <ProgressSummary summary={data?.summary} />
    {(data?.summary.review ?? 0) > 0 && (
      <section className="learn-review-strip" aria-label="Nhắc ôn tập" data-testid="studying-review-callout">
        <div className="learn-review-strip-main">
          <span className="learn-review-strip-icon" aria-hidden="true">
            <RotateCcw size={18} />
          </span>
          <div className="learn-review-strip-copy">
            <h2>Bạn có {data?.summary.review} từ đến hạn ôn tập</h2>
            <p>Ôn nhanh để củng cố ký hiệu và cập nhật lịch nhắc.</p>
          </div>
        </div>
        <Button className="learn-action learn-review-strip-cta" asChild>
          <AppLink href={reviewPlaceholderRoute.next}>Ôn {data?.summary.review} từ đến hạn</AppLink>
        </Button>
      </section>
    )}
    <div className="learn-mobile-links">
      <AppLink className="hub-text-button" href={learningHistoryRoute.next}><History aria-hidden="true" />Lịch sử học tập</AppLink>
      <AppLink className="hub-text-button" href={learningInsightsRoute.next}><ChartNoAxesColumn aria-hidden="true" />Thống kê &amp; mục tiêu</AppLink>
    </div>
    <LearningAssistant />
    <section className="hub-results" aria-label="Danh sách chủ đề đang học" aria-busy={busy}>
      {busy && data && <div className="lib-progress" role="progressbar" aria-label="Đang tải tiến độ" />}
      {busy && !data && <ListSkeleton variant="topics" label="Đang tải chủ đề đang học…" />}
      {failed && <LearningError message="Chưa tải được nội dung. Hãy thử lại." retry={reload} />}
      {!busy && data?.items.length === 0 && <div className="lib-empty" role="status">
        <MaterialIcon name="auto_stories_rounded" className="size-[58px]" />
        <h2>Chưa có chủ đề trong mục này</h2>
        <p>Chọn một chủ đề trong Khám phá và bấm Bắt đầu học.</p>
        <AppLink href="/app/tu-dien" className="hub-text-button">Khám phá chủ đề</AppLink>
      </div>}
      {!!data?.items.length && <div className="hub-grid" data-testid="learn-studying-topics" data-columns={topicColumns(data.items.length)}>
        {data.items.map(({ id, name, summary }) => <AppLink key={id} href={`/app/tu-dien/dang-hoc?topic=${id}`} className="hub-card learn-progress-card">
          <div className="learn-card-heading">
            <MaterialIcon name="menu_book_outlined" className="size-6" />
            <h2>{name}</h2>
            <MaterialIcon name="chevron_right" className="size-5" />
          </div>
          <progress className="learn-track" max={summary.total || 1} value={summary.remembered} aria-label="Từ đã nhớ" />
          <p>Đã nhớ {summary.remembered} / {summary.total} từ</p>
          <div className="learn-badges">
            <span className="lib-badge">{summary.learning} đang học</span>
            <span className="lib-badge learn-review-badge">{summary.review} cần ôn</span>
          </div>
          <span className="hub-text-button learn-continue"><Play aria-hidden="true" />Tiếp tục học</span>
        </AppLink>)}
      </div>}
      {data && <LearningPager page={data.page} pages={data.pages} busy={busy} change={setPage}>
        <p className="hub-pagination-total">{data.total} chủ đề · 10 chủ đề/trang</p>
      </LearningPager>}
    </section>
  </div>;
}
