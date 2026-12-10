"use client";

import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryHref, mistakesNotebookRoute, topicHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { useReviewCopy, usePagerLabels, useTabLabels } from "../../../../../lib/i18n/learning-review-client";
import { lazyDateFormat } from "../../../../../lib/lazy-date-format";
import { notify } from "../../../../../lib/notify";
import { DailyGoals, LearningActivityChart, dateLabel } from "../../learning-summary";
import { LearningError, LearningPager, LearningRefresh, LearningTabs } from "../learn-controls";
import { count, pagination, text } from "../learn-data";
import { WordPreview } from "../learn-preview";
import { type LibraryEntry, decodeLibraryEntry, isObjectId } from "../library";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const clock = lazyDateFormat({ timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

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
  const copy = useReviewCopy();
  const { t } = copy;
  const pagerLabels = usePagerLabels(1, 1);
  const [kind, setKind] = useState<"learned" | "reviewed">("learned");
  const [page, setPage] = useState(1);
  const { data, failed, busy, reload } = useLearningPage(`/api/v1/learning/activity?date=${date}&kind=${kind}&page=${page}`, dayPage);
  const title = t("dayTitle", { date: dateLabel(date, copy) });
  return <ModalDialog open onClose={close} ariaLabel={title} panelClassName="learn-preview learn-day" testId="learn-day">
    <div className="learn-card-heading">
      <Button variant="ghost" aria-label={t("close")} onClick={close}><MaterialIcon name="close" className="size-5" /></Button>
      <h2>{title}</h2>
    </div>
    <p>{t("dayIntro")}</p>
    <div className="learn-badges">
      {(["learned", "reviewed"] as const).map((value) => <Button key={value} variant="outline" className="lib-chip" aria-pressed={kind === value} onClick={() => {
        setKind(value);
        setPage(1);
      }}>{value === "learned" ? t("dayKindLearned") : t("dayKindReviewed")}</Button>)}
    </div>
    {busy && <div className="lib-progress" role="progressbar" aria-label={t("dayLoadingAria")} />}
    {failed && <LearningError message={t("dayLoadFailed")} retry={reload} />}
    {!busy && data && <>
      <strong>{t(kind === "learned" ? "dayTotalLearned" : "dayTotalReviewed", { count: data.total })}</strong>
      {data.items.length === 0 && <div className="lib-empty" role="status">
        <MaterialIcon name="event_note_outlined" className="size-[58px]" />
        <h3>{t(kind === "learned" ? "dayEmptyLearned" : "dayEmptyReviewed")}</h3>
        <p>{t("dayEmptyHint")}</p>
      </div>}
      {data.items.map((row) => {
        const occurred = new Date(text(row.occurredAt));
        const learned = row.stage === "REMEMBERED" ? t("dayStageRemembered") : row.stage === "REVIEW" ? t("dayStageReview") : t("dayStageLogged");
        return <article className="learn-panel" key={row.entryId}>
          <h3 lang="vi">{text(row.word)}</h3>
          <p lang="vi">{text(row.topicName)}</p>
          <span className="lib-badge">{kind === "learned" ? row.isNew === true ? t("dayNewWord") : learned
            : row.matched === true ? t("dayLastMatched") : t("dayLastNotMatched")}</span>
          {!Number.isNaN(occurred.getTime()) && <p>{t("dayRecordedAt", { time: clock(copy.locale).format(occurred) })}</p>}
          {kind === "reviewed" && count(row.attempts) > 1 && <p>{t("dayQuizAttempts", { count: count(row.attempts) })}</p>}
          <AppLink href={learningHistoryHref(row.entryId)} onClick={close} className="lib-text-btn">{t("wordHistory")}</AppLink>
        </article>;
      })}
      <LearningPager page={data.page} pages={data.pages} change={setPage} labels={{ ...pagerLabels, page: t("pagerPage", { page: data.page, pages: data.pages }) }} />
    </>}
  </ModalDialog>;
}

function GoalForm({ goals, close, saved }: { goals?: Record<string, unknown>; close: () => void; saved: () => void }) {
  const { t } = useReviewCopy();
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
      setError(!newWords ? t("goalNewInvalid") : t("goalReviewInvalid"));
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setSaving(true);
    setError("");
    try {
      await request("/api/v1/learning/goals", record, { method: "PATCH", body: { newWords, reviewWords }, signal: controller.signal });
      if (!controller.signal.aborted) {
        notify.success(t("goalSaved"));
        saved();
      }
    } catch {
      if (!controller.signal.aborted) {
        const message = t("goalSaveFailed");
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
    ariaLabel={t("goalFormTitle")} panelClassName="learn-goal-form" testId="learn-goal-form">
    <h2>{t("goalFormTitle")}</h2>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label>{t("goalNewLabel")} <input inputMode="numeric" value={fresh} disabled={saving} onChange={(event) => setFresh(event.currentTarget.value)} /></label>
      <label>{t("goalReviewLabel")} <input inputMode="numeric" value={review} disabled={saving} onChange={(event) => setReview(event.currentTarget.value)} /></label>
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions">
        <Button variant="ghost" type="button" disabled={saving} onClick={close}>{t("cancel")}</Button>
        <Button type="submit" disabled={saving}>{saving ? t("saving") : t("save")}</Button>
      </div>
    </form>
  </ModalDialog>;
}

export default function LearningInsights() {
  const { t, locale } = useReviewCopy();
  const tabLabels = useTabLabels();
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
  const pagerLabels = usePagerLabels(pages.page, pages.pages);
  useEffect(() => { if (data && page > pages.pages) setPage(pages.pages); }, [data, page, pages.pages]);
  return <div className="app-learning-hub learn-secondary-page learn-insights app-home" data-testid="learn-insights">
    <LearningRefresh title={t("insTitle")} refresh={reload} busy={busy} />
    <div className="learn-insight-tabs"><LearningTabs selected={3} labels={tabLabels} /></div>
    <p className="learn-subtitle">{t("insSubtitle")}</p>
    {busy && data && <div className="lib-progress" role="progressbar" aria-label={t("insLoadingAria")} />}
    {busy && !data && (
      <div className="learn-topic-loading" role="status" aria-label={t("insLoadingAria")}>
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
    {failed && <LearningError message={t("insLoadFailed")} retry={reload} />}
    {data && <>
      <DailyGoals today={record(data.today)} goals={goals} loadedAt={loadedAt} onEdit={() => setEditing(true)} />
      <section className="learn-panel learn-insight-chart" aria-label={t("insChartTitle")}>
        <h2>{t("insChartTitle")}</h2>
        <select aria-label={t("insRangeAria")} value={days} className="learn-range" onChange={(event) => {
          setDays(Number(event.currentTarget.value));
          setPage(1);
        }}>
          <option value={7}>{t("insRange7")}</option>
          <option value={30}>{t("insRange30")}</option>
        </select>
        {activity.length ? <LearningActivityChart key={days} days={activity} onOpen={(value) => {
          if (typeof value === "string" && value.length === 10 && datePattern.test(value)) setDay(value);
        }} /> : <p>{t("gNoActivity")}</p>}
        <p>{t("insChartNote")}</p>
      </section>
      <section className="learn-weak-section" aria-label={t("insWeakAria")}>
        <div className="learn-card-heading">
          <h2>{t("insWeakTitle")}</h2>
          <Button variant="outline" size="sm" asChild>
            <AppLink href={mistakesNotebookRoute.next} data-testid="insights-mistakes-link">
              {t("insOpenMistakes")}
            </AppLink>
          </Button>
        </div>
        <p>{t("insWeakIntro")}</p>
        <details>
          <summary>{t("insHowSummary")}</summary>
          <ol>
            <li>{t("insHow1")}</li>
            <li>{t("insHow2")}</li>
            <li>{t("insHow3")}</li>
          </ol>
          <p>{t("insHowNote")}</p>
        </details>
        {entries.length === 0 && <div className="lib-empty" role="status">
          <MaterialIcon name="task_alt" className="size-[58px]" />
          <h3>{t("insEmptyTitle")}</h3>
          <p>{t("insEmptyBody")}</p>
        </div>}
        {locale === "en" && entries.length > 0 && <VslDisclaimer locale="en" variant="app" />}
        {entries.map((row) => {
          const word = decodeLibraryEntry(row);
          if (!word) return null;
          const matched = row.latestMatched === true;
          return <article className="learn-panel" key={word.id}>
            <h3 lang="vi">{word.word}</h3>
            <p lang="vi">{text(row.topicName)}</p>
            <p>{t("insMissLine", { misses: count(row.misses), attempts: count(row.attempts), rate: count(row.missRate) })}</p>
            <p>{t("insLatest", { state: matched ? t("insMatched") : t("insNotMatched") })}</p>
            <span className="lib-badge">{matched ? t("insBadgeMatched") : t("insBadgePractice")}</span>
            <div className="learn-word-actions">
              <Button variant="ghost" className="hub-text-button" onClick={() => setPreview(word)}>{t("insViewSign")}</Button>
              {isObjectId(row.topicId) && <AppLink className="hub-text-button" href={topicHref(row.topicId, true)}>{t("insOpenTopic")}</AppLink>}
              <AppLink className="hub-text-button" href={learningHistoryHref(word.id)}>{t("wordHistory")}</AppLink>
            </div>
          </article>;
        })}
        <LearningPager page={pages.page} pages={pages.pages} busy={busy} change={setPage} labels={pagerLabels} />
        {!!pages.total && <p className="hub-pagination-total">{t("insTotal", { total: pages.total })}</p>}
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
