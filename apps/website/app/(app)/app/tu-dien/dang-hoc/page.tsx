"use client";

import { Play, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "../../../../../lib/i18n/client";
import { AppLink } from "../../../../../components/app-link";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { reviewPlaceholderRoute } from "../../../../../lib/app-routes";
import { LearningError, LearningPager, LearningRefresh, LearningTabs, ProgressSummary } from "../learn-controls";
import { decodeStudying } from "../learn-data";
import { topicColumns } from "../learning-hub";
import { useLearningPage } from "../use-learning-page";
import { isObjectId } from "../library";
import { ListSkeleton } from "../list-skeleton";

const TopicStudy = dynamic(() => import("../topic-study"), {
  ssr: false,
  loading: () => <OpeningLesson />,
});

function OpeningLesson() {
  const t = useT("learningStudy");
  return (
    <div className="app-learning-hub learn-topic" role="status" aria-label={t("openingLesson")}>
      <div className="learn-topic-sticky-skeleton">
        <span className="app-skeleton-line app-skeleton-title" />
        <span className="app-skeleton-line app-skeleton-mid" />
      </div>
    </div>
  );
}

import { LearningAssistant } from "./learning-assistant";

export default function Studying() {
  const t = useT("learningStudy");
  const params = useSearchParams();
  const id = params.get("topic");
  const rawWord = params.get("word");
  const rawPage = Number(params.get("page"));
  const rawStep = params.get("step");
  const rawAssignment = params.get("assignmentId");
  const initialPage = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : undefined;
  const initialWordId = rawWord && isObjectId(rawWord) ? rawWord.toLowerCase() : undefined;
  const initialStep = rawStep === "camera" ? "CAMERA" : undefined;
  const assignmentId = rawAssignment && isObjectId(rawAssignment) ? rawAssignment.toLowerCase() : undefined;
  if (id !== null) return isObjectId(id)
    ? <TopicStudy key={`${id.toLowerCase()}:${initialPage ?? ""}:${initialWordId ?? ""}:${initialStep ?? ""}:${assignmentId ?? ""}`} id={id.toLowerCase()} initialPage={initialPage} initialWordId={initialWordId} initialStep={initialStep} assignmentId={assignmentId} />
    : <div role="alert"><h1>{t("topicNotFound")}</h1><AppLink href="/app/tu-dien">{t("backToExplore")}</AppLink></div>;
  return <StudyingTopics />;
}

function StudyingTopics() {
  const t = useT("learningStudy");
  const [page, setPage] = useState(1);
  const { data, failed, busy, reload } = useLearningPage(`/api/v1/learning/progress?page=${page}&stage=ALL`, decodeStudying);
  return <div className="app-learning-hub learn-studying" data-testid="learn-studying">
    <LearningRefresh refresh={reload} busy={busy} title={t("currentlyLearning")} />
    <LearningTabs selected={1} mobileSecondary />
    <h1>{t("currentlyLearning")}</h1>
    <p className="hub-intro">{t("finishLessonsToRememberWords")}</p>
    <ProgressSummary summary={data?.summary} />
    {(data?.summary.review ?? 0) > 0 && (
      <section className="learn-review-strip" aria-label={t("reviewReminder")} data-testid="studying-review-callout">
        <div className="learn-review-strip-main">
          <span className="learn-review-strip-icon" aria-hidden="true">
            <RotateCcw size={18} />
          </span>
          <div className="learn-review-strip-copy">
            <h2>{t("reviewDueHeading", { count: data?.summary.review ?? 0 })}</h2>
            <p>{t("reviewQuicklyToReinforceSigns")}</p>
          </div>
        </div>
        <Button className="learn-action learn-review-strip-cta" asChild>
          <AppLink href={reviewPlaceholderRoute.next}>{t("reviewDueCta", { count: data?.summary.review ?? 0 })}</AppLink>
        </Button>
      </section>
    )}
    <LearningAssistant />
    <section className="hub-results" aria-label={t("topicsYouAreLearning")} aria-busy={busy}>
      <h2 className="learn-studying-heading">{t("topicsYouAreLearning2")}</h2>
      {busy && data && <div className="lib-progress" role="progressbar" aria-label={t("loadingProgress")} />}
      {busy && !data && <ListSkeleton variant="topics" label={t("loadingTopicsYouAreLearning")} />}
      {failed && <LearningError message={t("unableToLoadContentPlease")} retry={reload} />}
      {!busy && data?.items.length === 0 && <div className="lib-empty" role="status">
        <MaterialIcon name="auto_stories_rounded" className="size-[58px]" />
        <h2>{t("noTopicsHereYet")}</h2>
        <p>{t("pickATopicInExplore")}</p>
        <AppLink href="/app/tu-dien" className="hub-text-button">{t("exploreTopics")}</AppLink>
      </div>}
      {!!data?.items.length && <div className="hub-grid" data-testid="learn-studying-topics" data-columns={topicColumns(data.items.length)}>
        {data.items.map(({ id, name, summary }) => <AppLink key={id} href={`/app/tu-dien/dang-hoc?topic=${id}`} className="hub-card learn-progress-card">
          <div className="learn-card-heading">
            <MaterialIcon name="menu_book_outlined" className="size-6" />
            <h2>{name}</h2>
            <MaterialIcon name="chevron_right" className="size-5" />
          </div>
          <progress className="learn-track" max={summary.total || 1} value={summary.remembered} aria-label={t("wordsRemembered")} />
          <p>{t("rememberedProgress", { remembered: summary.remembered, total: summary.total })}</p>
          <div className="learn-badges">
            <span className="lib-badge">{t("learningCount", { count: summary.learning })}</span>
            <span className="lib-badge learn-review-badge">{t("reviewCount", { count: summary.review })}</span>
          </div>
          <span className="hub-text-button learn-continue"><Play aria-hidden="true" />{t("continueLearning")}</span>
        </AppLink>)}
      </div>}
      {data && <LearningPager page={data.page} pages={data.pages} busy={busy} change={setPage}>
        <p className="hub-pagination-total">{t("topicsPagerTotal", { count: data.total })}</p>
      </LearningPager>}
    </section>
  </div>;
}
