"use client";

import { ChartNoAxesCombined, Compass, ScrollText, UsersRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { decodeTopicPage, decodeTopicProgress, topicColumns, topicSearch } from "./learning-hub";

const tabs = [
  { label: "Khám phá", href: "/app/tu-dien", icon: <Compass /> },
  { label: "Đang học", href: "/legacy-web#/learn?tab=1", icon: <MaterialIcon name="school_outlined" /> },
  { label: "Bộ sưu tập", href: "/legacy-web#/learn?tab=2", icon: <MaterialIcon name="collections_bookmark_outlined" /> },
  { label: "Tiến độ", href: "/legacy-web#/learn/insights", icon: <ChartNoAxesCombined /> },
  { label: "Lịch sử học tập", href: "/legacy-web#/learn/history", icon: <ScrollText /> },
] as const;

type Topics = NonNullable<ReturnType<typeof decodeTopicPage>>;
type Progress = NonNullable<ReturnType<typeof decodeTopicProgress>>;

function TopicPhoto({ src }: { src?: string }) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <span className="hub-photo" aria-hidden="true">
      {src && !unavailable ? (
        // biome-ignore lint/performance/noImgElement: Managed photos are served by Express.
        <img src={src} alt="" loading="lazy" width={92} height={112} onError={() => setUnavailable(true)} />
      ) : <MaterialIcon name="sign_language" className="size-9" />}
    </span>
  );
}

export default function LearningHub() {
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ search: "", page: 1 });
  const [revision, setRevision] = useState(0);
  const [topics, setTopics] = useState<Topics>();
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const debounce = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(debounce.current), []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(query.page), search: query.search });
    setBusy(true);
    setFailed(false);
    void request(`/api/v1/learning/topics?${params}`, decodeTopicPage, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setTopics(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [request, query]);

  // Flutter loads progress separately so a failed background read never blocks topic browsing.
  useEffect(() => {
    const controller = new AbortController();
    if (revision > 0) setProgress(undefined);
    void request("/api/v1/learning/progress?page=1&stage=ALL", decodeTopicProgress, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setProgress(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [request, revision]);

  function submit(value: string, page = 1) {
    window.clearTimeout(debounce.current);
    setQuery({ search: topicSearch(value), page });
  }

  function refresh() {
    setRevision((value) => value + 1);
    submit(search, topicSearch(search) === query.search ? query.page : 1);
  }

  const results = !busy && !failed ? topics : undefined;

  return (
    <div className="app-learning-hub" data-testid="learning-hub">
      <AppHeaderContent actions={
        <button type="button" className="app-header-action hub-refresh-mobile" title="Làm mới" aria-label="Làm mới" disabled={busy} onClick={refresh}>
          <MaterialIcon name="refresh" className="size-6" />
        </button>
      } />
      <div className="hub-toolbar">
        <Button variant="ghost" className="hub-text-button" onClick={refresh} disabled={busy}>
          <MaterialIcon name="refresh" className="size-[18px]" />
          Làm mới
        </Button>
      </div>
      <nav className="hub-tabs" aria-label="Trung tâm học">
        {tabs.map(({ label, href, icon }, index) => (
          <a href={href} key={href} aria-current={index === 0 ? "page" : undefined}>{icon}{label}</a>
        ))}
      </nav>
      <h1>Học ký hiệu theo chủ đề</h1>
      <p className="hub-intro">Chọn một chủ đề gần gũi. Xem ảnh, video và học từng nhóm 10 từ.</p>
      <search>
      <form className="hub-search" onSubmit={(event) => { event.preventDefault(); submit(search); }}>
        <MaterialIcon name="search" className="size-6" />
        <input
          type="search"
          placeholder="Tìm chủ đề bạn quan tâm..."
          aria-label="Tìm chủ đề bạn quan tâm"
          value={search}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setSearch(value);
            window.clearTimeout(debounce.current);
            debounce.current = window.setTimeout(() => submit(value), 350);
          }}
        />
        <button type="submit" title="Tìm kiếm" aria-label="Tìm kiếm" className="app-header-action">
          <MaterialIcon name="arrow_forward" className="size-6" />
        </button>
      </form>
      </search>
      <section className="hub-results" aria-label="Chủ đề" aria-busy={busy}>
        {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải chủ đề" />}
        {failed && (
          <div className="hub-error">
            <p role="alert">Chưa tải được nội dung. Hãy thử lại.</p>
            <Button variant="ghost" className="hub-text-button" onClick={refresh}>Thử lại</Button>
          </div>
        )}
        {results?.items.length === 0 && (
          <div className="lib-empty" role="status">
            <MaterialIcon name="auto_stories_rounded" className="size-[58px]" />
            <h2>{query.search ? "Chưa tìm thấy kết quả" : "Chưa có chủ đề"}</h2>
            <p>{query.search ? "Thử từ khóa ngắn hơn hoặc tìm tên chủ đề khác." : "Các chủ đề có từ đã xuất bản sẽ xuất hiện tại đây."}</p>
          </div>
        )}
        {!!results?.items.length && (
          <div data-testid="hub-topics" className="hub-grid" data-columns={topicColumns(results.items.length)}>
            {results.items.map((topic) => {
              const counts = progress?.get(topic.id);
              return (
                <a href={`/legacy-web#/learn/topic/${topic.id}`} className="hub-card" key={topic.id}>
                  <TopicPhoto key={topic.imagePath} src={topic.imagePath} />
                  <div className="hub-card-body">
                    <h2>{topic.name}</h2>
                    <strong>{topic.wordCount} từ</strong>
                    {topic.learnerCount > 0 && <p className="hub-learners"><UsersRound size={16} aria-hidden="true" />{topic.learnerCount} người đã tham gia</p>}
                    {topic.enrolled && <span className="lib-badge">Đang học</span>}
                    {counts && (
                      <>
                        <progress max={1} value={counts.fraction} aria-label={`Đã nhớ ${counts.remembered}/${counts.total} từ`} />
                        <small>Đã nhớ {counts.remembered}/{counts.total} từ</small>
                      </>
                    )}
                  </div>
                </a>
              );
            })}
          </div>
        )}
        {results && results.pages > 1 && (
          <>
            <nav className="hub-pagination" aria-label="Trang chủ đề">
              <Button variant="ghost" className="hub-text-button" disabled={results.page <= 1} onClick={() => submit(query.search, results.page - 1)}>Trang trước</Button>
              <span>Trang {results.page}/{results.pages}</span>
              <Button variant="ghost" className="hub-text-button" disabled={results.page >= results.pages} onClick={() => submit(query.search, results.page + 1)}>Trang sau</Button>
            </nav>
            <p className="hub-pagination-total">{results.total} chủ đề · 10 chủ đề/trang</p>
          </>
        )}
      </section>
    </div>
  );
}
