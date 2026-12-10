"use client";

import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryHref, mistakesNotebookRoute, topicHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { DailyGoals, LearningActivityChart } from "../../learning-summary";
import { LearningError, LearningPager, LearningRefresh, LearningTabs } from "../learn-controls";
import { count, pagination, text } from "../learn-data";
import { WordPreview } from "../learn-preview";
import { type LibraryEntry, decodeLibraryEntry, isObjectId } from "../library";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const clock = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function records(value: unknown) {
  return Array.isArray(value) ? value.map(record).filter((row) => row !== undefined) : [];
}

function dayPage(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  return {
    ...pagination(data.pagination),
    items: records(data.items)
      .filter((row): row is Record<string, unknown> & { entryId: string } => isObjectId(row.entryId)),
  };
}

function ActivityDay({ date, close }: { date: string; close: () => void }) {
  const [kind, setKind] = useState<"learned" | "reviewed">("learned");
  const [page, setPage] = useState(1);
  const { data, failed, busy, reload } = useLearningPage(`/api/v1/learning/activity?date=${date}&kind=${kind}&page=${page}`, dayPage);
  const title = `Ngày ${date.split("-").reverse().join("/")}`;
  const label = kind === "learned" ? "đã học" : "đã ôn";
  return <ModalDialog open onClose={close} ariaLabel={title} panelClassName="learn-preview learn-day" testId="learn-day">
    <div className="learn-card-heading">
      <Button variant="ghost" aria-label="Đóng" onClick={close}><MaterialIcon name="close" className="size-5" /></Button>
      <h2>{title}</h2>
    </div>
    <p>Danh sách từ thực tế đã ghi nhận trong ngày, theo giờ Việt Nam.</p>
    <div className="learn-badges">
      {(["learned", "reviewed"] as const).map((value) => <Button key={value} variant="outline" className="lib-chip" aria-pressed={kind === value} onClick={() => {
        setKind(value);
        setPage(1);
      }}>{value === "learned" ? "Đã học" : "Đã ôn"}</Button>)}
    </div>
    {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải danh sách từ" />}
    {failed && <LearningError message="Chưa tải được danh sách từ. Hãy thử lại." retry={reload} />}
    {!busy && data && <>
      <strong>{data.total} từ {label}</strong>
      {data.items.length === 0 && <div className="lib-empty" role="status">
        <MaterialIcon name="event_note_outlined" className="size-[58px]" />
        <h3>Chưa có từ {label} trong ngày này</h3>
        <p>Chỉ các lượt được ghi nhận mới xuất hiện ở đây.</p>
      </div>}
      {data.items.map((row) => {
        const occurred = new Date(text(row.occurredAt));
        const learned = row.stage === "REMEMBERED" ? "Đã nhớ" : row.stage === "REVIEW" ? "Cần ôn" : "Đã ghi nhận học";
        return <article className="learn-panel" key={row.entryId}>
          <h3>{text(row.word)}</h3>
          <p>{text(row.topicName)}</p>
          <span className="lib-badge">{kind === "learned" ? row.isNew === true ? "Từ mới" : learned
            : row.matched === true ? "Lần gần nhất: đã khớp" : "Lần gần nhất: chưa khớp"}</span>
          {!Number.isNaN(occurred.getTime()) && <p>Ghi nhận gần nhất lúc {clock.format(occurred)}</p>}
          {kind === "reviewed" && count(row.attempts) > 1 && <p>{count(row.attempts)} lượt quiz trong ngày, tính 1 lượt ôn từ/câu.</p>}
          <AppLink href={learningHistoryHref(row.entryId)} onClick={close} className="lib-text-btn">Lịch sử từ</AppLink>
        </article>;
      })}
      <LearningPager page={data.page} pages={data.pages} change={setPage} />
    </>}
  </ModalDialog>;
}

function GoalForm({ goals, close, saved }: { goals?: Record<string, unknown>; close: () => void; saved: () => void }) {
  const { request } = useAppAccount();
  const [fresh, setFresh] = useState(String(count(goals?.newWords) || 5));
  const [review, setReview] = useState(String(count(goals?.reviewWords) || 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  function goalNumber(value: string, max: number) {
    const parsed = Number(value);
    return /^\d+$/.test(value) && Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : undefined;
  }
  async function save() {
    if (requestRef.current) return;
    const newWords = goalNumber(fresh.trim(), 100);
    const reviewWords = goalNumber(review.trim(), 200);
    if (!newWords || !reviewWords) {
      setError(!newWords ? "Từ mới/ngày phải là số nguyên từ 1 đến 100." : "Lượt ôn từ/câu mỗi ngày phải là số nguyên từ 1 đến 200.");
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setSaving(true);
    setError("");
    try {
      await request("/api/v1/learning/goals", record, { method: "PATCH", body: { newWords, reviewWords }, signal: controller.signal });
      if (!controller.signal.aborted) {
        notify.success("Đã lưu mục tiêu.");
        saved();
      }
    } catch {
      if (!controller.signal.aborted) {
        const message = "Chưa lưu được mục tiêu. Hãy thử lại.";
        setError(message);
        notify.error(message);
      }
    } finally {
      if (!controller.signal.aborted) {
        requestRef.current = null;
        setSaving(false);
      }
    }
  }

  return <ModalDialog open onClose={close} canClose={!saving} dismissOnBackdrop={false}
    ariaLabel="Mục tiêu mỗi ngày" panelClassName="learn-goal-form" testId="learn-goal-form">
    <h2>Mục tiêu mỗi ngày</h2>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label>Từ mới/ngày <input inputMode="numeric" value={fresh} disabled={saving} onChange={(event) => setFresh(event.currentTarget.value)} /></label>
      <label>Lượt ôn từ/câu mỗi ngày <input inputMode="numeric" value={review} disabled={saving} onChange={(event) => setReview(event.currentTarget.value)} /></label>
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions">
        <Button variant="ghost" type="button" disabled={saving} onClick={close}>Hủy</Button>
        <Button type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</Button>
      </div>
    </form>
  </ModalDialog>;
}

export default function LearningInsights() {
  const [days, setDays] = useState(7);
  const [page, setPage] = useState(1);
  const [day, setDay] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<LibraryEntry>();
  const { data, failed, busy, reload, loadedAt } = useLearningPage(`/api/v1/learning/insights?days=${days}&page=${page}`, record);
  const goals = record(data?.goals);
  const activity = records(data?.activity);
  const weak = record(data?.weakWords);
  const pages = pagination(weak?.pagination);
  const entries = records(weak?.items);
  useEffect(() => { if (data && page > pages.pages) setPage(pages.pages); }, [data, page, pages.pages]);
  return <div className="app-learning-hub learn-secondary-page learn-insights app-home" data-testid="learn-insights">
    <LearningRefresh title="Thống kê & mục tiêu" refresh={reload} busy={busy} />
    <div className="learn-insight-tabs"><LearningTabs selected={3} /></div>
    <p className="learn-subtitle">Hoạt động học tập theo giờ Việt Nam (UTC+7).</p>
    {busy && data && <div className="lib-progress" role="progressbar" aria-label="Đang tải thống kê" />}
    {busy && !data && (
      <div className="learn-topic-loading" role="status" aria-label="Đang tải thống kê">
        <div className="learn-topic-sticky-skeleton">
          <span className="app-skeleton-line app-skeleton-title" />
          <span className="app-skeleton-line app-skeleton-mid" />
        </div>
        <div className="learn-topic-sticky-skeleton">
          <span className="app-skeleton-line app-skeleton-title" />
          <span className="app-skeleton-line app-skeleton-mid" />
        </div>
      </div>
    )}
    {failed && <LearningError message="Chưa tải được thống kê. Hãy thử lại." retry={reload} />}
    {data && <>
      <DailyGoals today={record(data.today)} goals={goals} loadedAt={loadedAt} onEdit={() => setEditing(true)} />
      <section className="learn-panel learn-insight-chart" aria-label="Hoạt động học và ôn">
        <h2>Hoạt động học và ôn</h2>
        <select aria-label="Khoảng thời gian" value={days} className="learn-range" onChange={(event) => {
          setDays(Number(event.currentTarget.value));
          setPage(1);
        }}>
          <option value={7}>7 ngày</option>
          <option value={30}>30 ngày</option>
        </select>
        {activity.length ? <LearningActivityChart key={days} days={activity} onOpen={(value) => {
          if (typeof value === "string" && value.length === 10 && datePattern.test(value)) setDay(value);
        }} /> : <p>Chưa có hoạt động trong kỳ.</p>}
        <p>Mục Học đếm số từ đã luyện tập; từ trả lời đúng ngay lần đầu chuyển sang Đã nhớ. Mục Ôn ghi nhận bài quiz chọn video hoặc gõ nghĩa đã hoàn tất, theo lịch 1/3/7/14/30 ngày. Mỗi từ chỉ tính một lần mỗi ngày trong từng nhóm.</p>
      </section>
      <section className="learn-weak-section" aria-label="Từ cần củng cố">
        <div className="learn-card-heading">
          <h2>Từ cần củng cố</h2>
          <Button variant="outline" size="sm" asChild>
            <AppLink href={mistakesNotebookRoute.next} data-testid="insights-mistakes-link">
              Mở Sổ lỗi
            </AppLink>
          </Button>
        </div>
        <p>Sau khi hoàn tất quiz ôn tập, các từ từng trả lời sai sẽ xuất hiện ở đây. Mở Sổ lỗi để xem đầy đủ 90 ngày và luyện tập ngay các từ hay sai.</p>
        <details>
          <summary>Mục củng cố hoạt động thế nào?</summary>
          <ol>
            <li>Vào Ôn tập, chọn chủ đề có từ đến hạn. Nếu chưa có từ đến hạn, hoàn thành luyện tập các từ đang học để lên lịch ôn.</li>
            <li>Chọn video hoặc gõ nghĩa cho từng câu rồi hoàn tất quiz.</li>
            <li>Các từ trả lời sai được xếp theo số lượt cần luyện trong 30 ngày.</li>
          </ol>
          <p>Nếu lần gần nhất đã đúng, từ vẫn có thể còn trong danh sách do các lượt trả lời sai trước đó. Xem lại mẫu hoặc mở chủ đề để luyện tiếp.</p>
        </details>
        {entries.length === 0 && <div className="lib-empty" role="status">
          <MaterialIcon name="task_alt" className="size-[58px]" />
          <h3>Chưa có từ cần củng cố</h3>
          <p>Chưa có quiz ôn tập hoàn tất hoặc chưa có từ trả lời sai trong 30 ngày. Vào Ôn tập để xem các từ đến hạn.</p>
        </div>}
        {entries.map((row) => {
          const word = decodeLibraryEntry(row);
          if (!word) return null;
          const matched = row.latestMatched === true;
          return <article className="learn-panel" key={word.id}>
            <h3>{word.word}</h3>
            <p>{text(row.topicName)}</p>
            <p>{count(row.misses)} / {count(row.attempts)} lượt chưa khớp ({count(row.missRate)}%)</p>
            <p>Lần gần nhất: {matched ? "đã khớp" : "chưa khớp"}</p>
            <span className="lib-badge">{matched ? "Đã khớp gần nhất" : "Nên luyện thêm"}</span>
            <div className="learn-word-actions">
              <Button variant="ghost" className="hub-text-button" onClick={() => setPreview(word)}>Xem ký hiệu</Button>
              {isObjectId(row.topicId) && <AppLink className="hub-text-button" href={topicHref(row.topicId, true)}>Mở chủ đề</AppLink>}
              <AppLink className="hub-text-button" href={learningHistoryHref(word.id)}>Lịch sử từ</AppLink>
            </div>
          </article>;
        })}
        <LearningPager page={pages.page} pages={pages.pages} busy={busy} change={setPage} />
        {!!pages.total && <p className="hub-pagination-total">{pages.total} từ · 10 từ/trang</p>}
      </section>
    </>}
    {editing && <GoalForm goals={goals} close={() => setEditing(false)} saved={() => {
      setEditing(false);
      reload();
    }} />}
    {day && <ActivityDay key={day} date={day} close={() => setDay(undefined)} />}
    <WordPreview word={preview} close={() => setPreview(undefined)} />
  </div>;
}
