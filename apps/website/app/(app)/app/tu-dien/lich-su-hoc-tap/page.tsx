"use client";

import { ExternalLink, History as HistoryIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { learningHistoryHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import type { ReviewCopy } from "../../../../../lib/i18n/learning-review";
import { usePagerLabels, useReviewCopy, useTabLabels } from "../../../../../lib/i18n/learning-review-client";
import { lazyDateFormat } from "../../../../../lib/lazy-date-format";
import { LearningError, LearningPager, LearningRefresh, LearningTabs } from "../learn-controls";
import { pagination, text } from "../learn-data";
import { topicSearch } from "../learning-hub";
import { isObjectId } from "../library";
import { useLearningPage } from "../use-learning-page";

const pageSizeKey = "flutter.learning.history.pageSize";
const sizes = [10, 20, 50];
const dateFormats = {
  vi: lazyDateFormat({ day: "2-digit", month: "2-digit", year: "numeric" }),
  en: lazyDateFormat({ day: "numeric", month: "short", year: "numeric" }),
};
const timeFormat = lazyDateFormat({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const stageKeys = { LEARNING: "stageLearning", REMEMBERED: "stageRemembered", REVIEW: "stageReview" } as const;

function displayTime(value: unknown, copy: ReviewCopy) {
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? copy.t("histNoTime") : `${dateFormats[copy.locale](copy.locale).format(date)} · ${timeFormat(copy.locale).format(date)}`;
}

function eventLabel(kind: unknown, copy: ReviewCopy) {
  switch (kind) {
    case "TOPIC_STARTED": return copy.t("histEventTopicStarted");
    case "SELF_RATED": return copy.t("histEventSelfRated");
    case "PRACTICE": return copy.t("histEventPractice");
    case "QUIZ_REVIEWED": return copy.t("histEventQuiz");
    default: return copy.t("histEventSaved");
  }
}

function decodeHistory(value: unknown, copy: ReviewCopy) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const events = data.items.map(record).filter((event) => event !== undefined);
  return {
    ...pagination(data.pagination),
    items: events.flatMap((event) => {
      if (!isObjectId(event._id)) return [];
      const stage = event.stage;
      return [{
        id: event._id, word: text(event.word), topic: text(event.topicName), label: eventLabel(event.kind, copy),
        stage: stage === "LEARNING" || stage === "REMEMBERED" || stage === "REVIEW" ? stage : undefined,
        entryId: isObjectId(event.entryId) ? event.entryId : undefined,
        quiz: event.kind === "QUIZ_REVIEWED", matched: event.score === 10, applied: event.applied !== false,
        date: displayTime(event.createdAt, copy),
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
  const copy = useReviewCopy();
  const { t } = copy;
  const tabLabels = useTabLabels();
  const [size, setSize] = useState(initialPageSize);
  const [page, setPage] = useState(1);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const debounce = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(debounce.current), []);
  const params = new URLSearchParams({ page: String(page), pageSize: String(size), search });
  if (entryId) params.set("entryId", entryId);
  const decode = useCallback((value: unknown) => decodeHistory(value, copy), [copy]);
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/learning/history?${params}`, decode);
  const pagerLabels = usePagerLabels(data?.page ?? 1, data?.pages ?? 1);
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [page, data]);

  function find(value: string) {
    window.clearTimeout(debounce.current);
    const query = topicSearch(value);
    if (search === query && page === 1) reload();
    setSearch(query);
    setPage(1);
  }

  return <div className="app-learning-hub learn-history learn-secondary-page" data-testid="learn-history">
    <LearningRefresh title={t("histTitle")} busy={busy} refresh={reload} />
    <LearningTabs selected={4} labels={tabLabels} />
    <p className="learn-subtitle">{t("histSubtitle")}</p>
    <label className="learn-page-size">
      {t("histPageSize")}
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
        <input type="search" value={input} placeholder={t("histSearchPlaceholder")} aria-label={t("histSearchAria")}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setInput(value);
            window.clearTimeout(debounce.current);
            debounce.current = window.setTimeout(() => find(value), 350);
          }} />
        <button type="submit" aria-label={t("histSearchSubmit")} className="app-header-action">
          <MaterialIcon name="arrow_forward" className="size-6" />
        </button>
      </form>
    </search>
    {entryId && <AppLink className="hub-text-button" href={learningHistoryHref()}>{t("histAll")}</AppLink>}
    <section className="learn-history-results" aria-label={t("histRecordsAria")} aria-busy={busy}>
      {busy && <div className="lib-progress" role="progressbar" aria-label={t("histLoadingAria")} />}
      {failed && <LearningError message={t("histLoadFailed")} retry={reload} />}
      {!busy && data && <>
        {data.items.length === 0 ? <div className="lib-empty" role="status">
          <HistoryIcon size={58} aria-hidden="true" />
          <h2>{search ? t("histEmptySearch") : t("histEmpty")}</h2>
          <p>{t("histEmptyBody")}</p>
        </div> : <>
          {copy.locale === "en" && <VslDisclaimer locale="en" variant="app" />}
          <div className="learn-history-table" data-testid="learn-history-table">
            <table>
              <thead><tr><th>{t("histColWord")}</th><th>{t("histColActivity")}</th><th>{t("histColStatus")}</th><th>{t("histColTime")}</th><th>{t("histColDetails")}</th></tr></thead>
              <tbody>{data.items.map((row) => <tr key={row.id}>
                <td lang="vi">{row.word || row.topic}</td><td>{row.label}</td>
                <td><span className="lib-badge" data-stage={row.stage}>{row.stage ? t(stageKeys[row.stage]) : t("histUnrated")}</span></td>
                <td>{row.date}</td>
                <td>{row.entryId && !entryId && <AppLink href={learningHistoryHref(row.entryId)} className="hub-text-button">
                  <ExternalLink size={16} aria-hidden="true" />{t("histViewWordHistory")}
                </AppLink>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="learn-history-cards" data-testid="learn-history-cards">
            {data.items.map((row) => <article className="learn-panel" key={row.id}>
              <span className="lib-badge">{row.label}</span>
              <h2 lang="vi">{row.word || row.topic}</h2>
              {row.word && <p lang="vi">{row.topic}</p>}
              {row.stage && <p>{t(stageKeys[row.stage])}</p>}
              {row.quiz && <>
                <p>{row.matched ? t("histQuizMatched") : t("histQuizNotMatched")}</p>
                {!row.applied && <p>{t("histNotApplied")}</p>}
              </>}
              <small>{row.date}</small>
              {row.entryId && !entryId && <div><AppLink href={learningHistoryHref(row.entryId)} className="hub-text-button">{t("histThisWordHistory")}</AppLink></div>}
            </article>)}
          </div>
        </>}
        <LearningPager page={data.page} pages={data.pages} change={setPage} labels={pagerLabels}>
          <p className="hub-pagination-total">{t("histTotal", { total: data.total, size })}</p>
        </LearningPager>
        <p className="learn-subtitle">{t("histSavedState")}</p>
      </>}
    </section>
  </div>;
}

export default function LearningHistoryPage() {
  const entries = useSearchParams().getAll("entryId");
  const entryId = entries.length === 1 && isObjectId(entries[0]) && entries[0].length === 24 ? entries[0] : undefined;
  return <History key={entryId ?? "all"} entryId={entryId} />;
}
