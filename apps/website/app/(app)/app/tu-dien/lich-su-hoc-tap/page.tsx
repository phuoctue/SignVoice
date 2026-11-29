"use client";

import { ExternalLink, History as HistoryIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { LearningError, LearningPager, LearningRefresh, LearningTabs } from "../learn-controls";
import { pagination, stageLabels, text } from "../learn-data";
import { topicSearch } from "../learning-hub";
import { isObjectId } from "../library";
import { useLearningPage } from "../use-learning-page";

const pageSizeKey = "flutter.learning.history.pageSize";
const sizes = [10, 20, 50];
const dateFormat = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function displayTime(value: unknown) {
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? "Chưa có thời gian" : `${dateFormat.format(date)} · ${timeFormat.format(date)}`;
}

function eventLabel(kind: unknown) {
  switch (kind) {
    case "TOPIC_STARTED": return "Bắt đầu chủ đề";
    case "SELF_RATED": return "Tự đánh giá";
    case "PRACTICE": return "Luyện tập";
    case "QUIZ_REVIEWED": return "Ôn tập";
    default: return "Trạng thái đã lưu";
  }
}

function decodeHistory(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const events = data.items.map(record).filter((event) => event !== undefined);
  return {
    ...pagination(data.pagination),
    items: events.flatMap((event) => {
      if (!isObjectId(event._id)) return [];
      const stage = event.stage;
      return [{
        id: event._id, word: text(event.word), topic: text(event.topicName), label: eventLabel(event.kind),
        stage: stage === "LEARNING" || stage === "REMEMBERED" || stage === "REVIEW" ? stage : undefined,
        entryId: isObjectId(event.entryId) ? event.entryId : undefined,
        quiz: event.kind === "QUIZ_REVIEWED", matched: event.score === 10, applied: event.applied !== false,
        date: displayTime(event.createdAt),
      } as const];
    }),
  };
}

function initialPageSize() {
  try {
    const stored = Number(localStorage.getItem(pageSizeKey));
    if (sizes.includes(stored)) return stored;
  } catch { /* The setting is optional. */ }
  return 10;
}

function History({ entryId }: { entryId?: string }) {
  const [size, setSize] = useState(initialPageSize);
  const [page, setPage] = useState(1);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const debounce = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(debounce.current), []);
  const params = new URLSearchParams({ page: String(page), pageSize: String(size), search });
  if (entryId) params.set("entryId", entryId);
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/learning/history?${params}`, decodeHistory);
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [page, data]);

  function find(value: string) {
    window.clearTimeout(debounce.current);
    const query = topicSearch(value);
    if (search === query && page === 1) reload();
    setSearch(query);
    setPage(1);
  }

  return <div className="app-learning-hub learn-history learn-secondary-page" data-testid="learn-history">
    <LearningRefresh title="Lịch sử học tập" busy={busy} refresh={reload} />
    <LearningTabs selected={4} />
    <p className="learn-subtitle">Xem các từ đã ghi nhận, thời điểm học và kết quả ôn tập, mới nhất trước.</p>
    <label className="learn-page-size">
      Số mục mỗi trang
      <select value={size} disabled={busy} onChange={(event) => {
        const next = Number(event.currentTarget.value);
        setSize(next);
        setPage(1);
        try { localStorage.setItem(pageSizeKey, String(next)); } catch { /* Preference storage is optional. */ }
      }}>
        {sizes.map((value) => <option key={value}>{value}</option>)}
      </select>
    </label>
    <search>
      <form className="hub-search" onSubmit={(event) => { event.preventDefault(); find(input); }}>
        <MaterialIcon name="search" className="size-6" />
        <input type="search" value={input} placeholder="Tìm từ hoặc chủ đề..." aria-label="Tìm từ hoặc chủ đề"
          onChange={(event) => {
            const value = event.currentTarget.value;
            setInput(value);
            window.clearTimeout(debounce.current);
            debounce.current = window.setTimeout(() => find(value), 350);
          }} />
        <button type="submit" aria-label="Tìm kiếm" className="app-header-action">
          <MaterialIcon name="arrow_forward" className="size-6" />
        </button>
      </form>
    </search>
    {entryId && <AppLink className="hub-text-button" href={learningHistoryHref()}>Xem tất cả lịch sử</AppLink>}
    <section className="learn-history-results" aria-label="Bản ghi học tập" aria-busy={busy}>
      {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải lịch sử" />}
      {failed && <LearningError message="Chưa tải được lịch sử. Hãy thử lại." retry={reload} />}
      {!busy && data && <>
        {data.items.length === 0 ? <div className="lib-empty" role="status">
          <HistoryIcon size={58} aria-hidden="true" />
          <h2>{search ? "Chưa tìm thấy bản ghi" : "Chưa có lịch sử học tập"}</h2>
          <p>Các lượt học và ôn tập sẽ xuất hiện ở đây khi được ghi nhận.</p>
        </div> : <>
          <div className="learn-history-table" data-testid="learn-history-table">
            <table>
              <thead><tr><th>Từ / Chủ đề</th><th>Hoạt động</th><th>Trạng thái</th><th>Thời gian</th><th>Chi tiết</th></tr></thead>
              <tbody>{data.items.map((row) => <tr key={row.id}>
                <td>{row.word || row.topic}</td><td>{row.label}</td>
                <td><span className="lib-badge" data-stage={row.stage}>{row.stage ? stageLabels[row.stage] : "Chưa đánh giá"}</span></td>
                <td>{row.date}</td>
                <td>{row.entryId && !entryId && <AppLink href={learningHistoryHref(row.entryId)} className="hub-text-button">
                  <ExternalLink size={16} aria-hidden="true" />Xem lịch sử từ
                </AppLink>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="learn-history-cards" data-testid="learn-history-cards">
            {data.items.map((row) => <article className="learn-panel" key={row.id}>
              <span className="lib-badge">{row.label}</span>
              <h2>{row.word || row.topic}</h2>
              {row.word && <p>{row.topic}</p>}
              {row.stage && <p>{stageLabels[row.stage]}</p>}
              {row.quiz && <>
                <p>{row.matched ? "Nhận diện khớp từ mục tiêu" : "Nhận diện chưa khớp từ mục tiêu"}</p>
                {!row.applied && <p>Không cập nhật tiến độ.</p>}
              </>}
              <small>{row.date}</small>
              {row.entryId && !entryId && <div><AppLink href={learningHistoryHref(row.entryId)} className="hub-text-button">Lịch sử từ này</AppLink></div>}
            </article>)}
          </div>
        </>}
        <LearningPager page={data.page} pages={data.pages} change={setPage}>
          <p className="hub-pagination-total">{data.total} bản ghi · {size} mục/trang</p>
        </LearningPager>
        <p className="learn-subtitle">Trạng thái đã lưu là lần cập nhật gần nhất của từ chưa có nhật ký từng lượt.</p>
      </>}
    </section>
  </div>;
}

export default function LearningHistoryPage() {
  const entries = useSearchParams().getAll("entryId");
  const entryId = entries.length === 1 && isObjectId(entries[0]) && entries[0].length === 24 ? entries[0] : undefined;
  return <History key={entryId ?? "all"} entryId={entryId} />;
}
