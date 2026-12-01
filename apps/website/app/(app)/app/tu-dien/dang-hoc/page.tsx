"use client";

import { ChartNoAxesCombined, ChartNoAxesColumn, History, Play, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryRoute, learningInsightsRoute, reviewPlaceholderRoute } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { LearningError, LearningPager, LearningRefresh, LearningTabs, ProgressSummary } from "../learn-controls";
import { count, decodeStudying, text } from "../learn-data";
import { topicColumns } from "../learning-hub";
import { useLearningPage } from "../use-learning-page";
import { isObjectId } from "../library";
import TopicStudy from "../topic-study";

const jobId = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
type Feature = "analysis" | "coach";

function AnalysisResult({ result }: { result: Record<string, unknown> }) {
  const counts = record(result.summary);
  const percent = Math.min(100, count(counts?.rememberedPercent));
  const topics = Array.isArray(result.topics) ? result.topics.slice(0, 5).map(record).filter((topic) => topic !== undefined) : [];
  return <section className="learn-panel" aria-label="Phân tích tiến độ">
    <span className="lib-badge">{result.source === "lm-studio" ? "Phân tích từ trợ lý AI" : "Phân tích từ số liệu"}</span>
    <h2>Đã nhớ {count(counts?.remembered)} / {count(counts?.total)} từ ({percent}%)</h2>
    <progress className="learn-track" max={100} value={percent} aria-label="Tỉ lệ ghi nhớ" />
    <p>{count(counts?.topicCount)} chủ đề đã bắt đầu</p>
    <p>{text(result.analysis)}</p>
    {result.source === "rules" && <p>AI chưa sẵn sàng. Phần phân tích trên được tính từ tiến độ đã lưu.</p>}
    {topics.length > 0 && <>
      <h3>Chủ đề cần chú ý</h3>
      <ul>{topics.map((topic) =>
        <li key={text(topic.id) || text(topic.name)}>
          {text(topic.name)}: đã nhớ {count(topic.remembered)}/{count(topic.total)} từ ({count(topic.rememberedPercent)}%), cần ôn {count(topic.review)} từ.
        </li>
      )}</ul>
    </>}
    <p>Số liệu tại thời điểm phân tích, theo tiến độ đã ghi nhận.</p>
  </section>;
}

export default function Studying() {
  const params = useSearchParams();
  const id = params.get("topic");
  const rawWord = params.get("word");
  const rawPage = Number(params.get("page"));
  const initialPage = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : undefined;
  const initialWordId = rawWord && isObjectId(rawWord) ? rawWord.toLowerCase() : undefined;
  if (id !== null) return isObjectId(id)
    ? <TopicStudy key={id} id={id.toLowerCase()} initialPage={initialPage} initialWordId={initialWordId} />
    : <div role="alert"><h1>Không tìm thấy chủ đề</h1><AppLink href="/app/tu-dien">Về Khám phá</AppLink></div>;
  return <StudyingTopics />;
}

function StudyingTopics() {
  const { request } = useAppAccount();
  const [page, setPage] = useState(1);
  const { data, failed, busy, reload } = useLearningPage(`/api/v1/learning/progress?page=${page}&stage=ALL`, decodeStudying);
  const [running, setRunning] = useState<Feature>();
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<Record<string, unknown>>();
  const [advice, setAdvice] = useState<Record<string, unknown>>();
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function run(feature: Feature) {
    if (active.current) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    active.current = controller;
    setRunning(feature);
    setError("");
    try {
      const requestKey = crypto.randomUUID().replaceAll("-", "");
      let result = await request(`/api/v1/learning/${feature}`, record, {
        method: "POST", body: { async: true, requestKey }, signal,
      });
      while (result.state === "pending") {
        const id = result.id;
        if (typeof id !== "string" || id.length !== 36 || !jobId.test(id)) throw new Error("Mã tác vụ không hợp lệ.");
        await new Promise<void>((resolve) => window.setTimeout(resolve, 3000));
        signal.throwIfAborted();
        result = await request(`/api/v1/learning/ai-jobs/${id}`, record, { signal });
      }
      const value = result.state === "completed" ? record(result.result) : result.state === undefined ? result : undefined;
      if (!value) throw new Error("Tác vụ chưa hoàn tất.");
      if (!controller.signal.aborted) (feature === "analysis" ? setAnalysis : setAdvice)(value);
    } catch {
      if (!controller.signal.aborted) setError(feature === "analysis"
        ? "Chưa phân tích được tiến độ. Hãy thử lại."
        : "Chưa tải được gợi ý ôn tập. Hãy thử lại.");
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setRunning(undefined);
      }
    }
  }

  return <div className="app-learning-hub learn-studying" data-testid="learn-studying">
    <LearningRefresh refresh={reload} busy={busy} title="Đang học" />
    <LearningTabs selected={1} />
    <h1>Chủ đề đang học</h1>
    <p className="hub-intro">Hoàn thành bài học để ghi nhớ. Những từ đến hạn sẽ được nhắc ôn theo lịch giãn cách 1 / 3 / 7 / 14 / 30 ngày.</p>
    <ProgressSummary summary={data?.summary} />
    {(data?.summary.review ?? 0) > 0 && (
      <section className="learn-review-notice mt-4" aria-label="Nhắc ôn tập" data-testid="studying-review-callout">
        <div className="learn-review-notice-icon" aria-hidden="true">
          <RotateCcw size={20} />
        </div>
        <div className="learn-review-notice-body">
          <h2 className="m-0 text-[15px] font-bold leading-snug">Bạn có {data?.summary.review} từ đến hạn ôn tập</h2>
          <p>Làm bài quiz ôn tập để củng cố ký hiệu và cập nhật lịch ôn tiếp theo.</p>
          <Button className="learn-action" asChild>
            <AppLink href={reviewPlaceholderRoute.next}>Ôn {data?.summary.review} từ đến hạn</AppLink>
          </Button>
        </div>
      </section>
    )}
    <div className="learn-mobile-links">
      <AppLink className="hub-text-button" href={learningHistoryRoute.next}><History aria-hidden="true" />Lịch sử học tập</AppLink>
      <AppLink className="hub-text-button" href={learningInsightsRoute.next}><ChartNoAxesColumn aria-hidden="true" />Thống kê &amp; mục tiêu</AppLink>
    </div>
    <div className="learn-actions">
      <Button className="learn-action" disabled={!!running || busy} onClick={() => void run("analysis")}>
        <ChartNoAxesCombined aria-hidden="true" />{running === "analysis" ? "Đang phân tích…" : "Phân tích tiến độ cá nhân"}
      </Button>
      <Button variant="secondary" className="learn-action learn-secondary" disabled={!!running} onClick={() => void run("coach")}>
        <Sparkles aria-hidden="true" />{running === "coach" ? "Đang tải gợi ý…" : "Gợi ý ôn tập"}
      </Button>
    </div>
    {error && <p className="hub-error" role="alert">{error}</p>}
    {analysis && <AnalysisResult result={analysis} />}
    {advice && <section className="learn-panel" aria-label="Gợi ý ôn tập">
      <span className="lib-badge">{advice.source === "lm-studio" ? "Gợi ý từ trợ lý AI" : "Lộ trình ôn tập cơ bản"}</span>
      <p>{text(advice.advice)}</p>
    </section>}
    <section className="hub-results" aria-label="Danh sách chủ đề đang học" aria-busy={busy}>
      {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải tiến độ" />}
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
