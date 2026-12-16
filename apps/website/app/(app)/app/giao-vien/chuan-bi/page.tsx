"use client";

import { ArrowLeft, Play } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { PresentationCaptionPreview } from "../../../../../components/presentation-caption";
import { TeacherStudentSharingHelp } from "../../../../../components/teacher-student-sharing-help";
import { TeacherCollectionPicker, TeacherNavigation } from "../../../../../components/teacher-workspace";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useT } from "../../../../../lib/i18n/client";
import { readOwnerPresentation, type TeachingLessonMeta } from "../../../../../lib/owner-presentation-data";
import { automaticBox, captionOverlapsSigningForPath, decodeCaptionChoices, encodeCaptionChoices, measurement, needsUnverifiedCaptionWarning, type CaptionChoice } from "../../../../../lib/presentation-captions";
import { useLibraryCaptions } from "../../../../../lib/library-captions-client";
import type { PresentationData } from "../../../../../lib/presentation-data";
import { useRealtime } from "../../../../../lib/realtime";
import { teacherLessonView } from "../../../../../lib/teacher-workspace";
import { quizAnswers } from "../../../../../lib/teaching-quiz";
import { LearningError } from "../../tu-dien/learn-controls";

export function TeacherPrepare() {
  const query = useSearchParams();
  const id = query.get("collection");
  if (teacherLessonView(id, false) !== "lesson" || !id) return <TeacherCollectionPicker presenting={false} />;
  return <PrepareLesson key={id} id={id} />;
}

function PrepareLesson({ id }: { id: string }) {
  const t = useT("appDictionary");
  const tc = useT("teacher");
  const query = useSearchParams();
  const router = useRouter();
  const { request, id: accountId } = useAppAccount();
  const [lesson, setLesson] = useState<PresentationData>();
  const [collection, setCollection] = useState<TeachingLessonMeta>();
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>();
  const [captionChoices, setCaptionChoices] = useState<Record<string, CaptionChoice>>(() => decodeCaptionChoices(query.get("masks")));
  const captions = useLibraryCaptions(true);
  const [quiz, setQuiz] = useState(false);
  const [fourChoices, setFourChoices] = useState(false);
  const [randomOrder, setRandomOrder] = useState(false);
  const [shareStudents, setShareStudents] = useState(false);
  const shareToggle = useRef<HTMLInputElement>(null);
  const refreshPrepare = useRef<((force?: boolean) => void) | undefined>(undefined);
  useRealtime((event) => {
    if (event !== "collection-teaching" && event !== "refetch") return;
    refreshPrepare.current?.(event === "collection-teaching");
  });
  useEffect(() => {
    void accountId;
    const controller = new AbortController();
    let inFlight = false;
    let pendingForce = false;
    let lastStarted = -Infinity;
    setLesson(undefined);
    setCollection(undefined);
    setSelected(undefined);
    async function load(force = false) {
      if (controller.signal.aborted) return;
      if (typeof document !== "undefined" && document.hidden && lastStarted !== -Infinity) {
        if (force) pendingForce = true;
        return;
      }
      if (inFlight) {
        if (force) pendingForce = true;
        return;
      }
      if (!force && !pendingForce && Date.now() - lastStarted < 5_000) return;
      pendingForce = false;
      inFlight = true;
      lastStarted = Date.now();
      setFailed(false);
      try {
        const result = await readOwnerPresentation(id, request, controller.signal, true);
        if (controller.signal.aborted) return;
        setLesson(result.data);
        setCollection(result.teaching);
        setFailed(!result.data);
        setSelected((previous) => {
          const available = result.data?.items.map((item) => item.id);
          return available ? previous?.filter((value) => available.includes(value)) ?? available : undefined;
        });
      } finally {
        inFlight = false;
        if (pendingForce && !controller.signal.aborted && (typeof document === "undefined" || !document.hidden)) {
          void load(true);
        }
      }
    }
    refreshPrepare.current = (force = true) => { void load(force); };
    const onVisible = () => { if (!document.hidden && pendingForce) void load(true); };
    document.addEventListener("visibilitychange", onVisible);
    void load(true);
    return () => {
      controller.abort();
      refreshPrepare.current = undefined;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, request, accountId]);
  return <div className="teacher-workspace"><TeacherNavigation />
    <header className="teacher-hero teacher-lesson-header">
      <div className="teacher-intro">
        <AppLink className="teacher-back-link" href="/app/giao-vien/chuan-bi"><ArrowLeft size={16} aria-hidden="true" />{t("teacherStepChoose")}</AppLink>
        <h1>{lesson?.title || t("teacherWorkspaceTitle")}</h1>
        <p className="teacher-hero-subtitle">{t("teacherPrepareIntro")}</p>
      </div>
      {collection?.readOnly && <p className="collection-attribution">{tc("grantReadOnly", { name: collection.attribution })}</p>}
    </header>
    {failed ? <LearningError message={t("collectionsLoadFailed")} retry={() => refreshPrepare.current?.(true)} /> : !lesson ? <p role="status">{t("loadingCollectionsStatus")}</p> : <div className="teacher-prepare-grid"><section aria-label={t("teacherSelectSigns")} className="teacher-signs">
      <div className="teacher-signs-head"><h2>{t("teacherSelectSigns")}</h2><span className="teacher-count-chip">{t("teacherSelected", { count: String(selected?.length ?? 0), total: String(lesson.total) })}</span></div>
      {lesson.items.map((item) => <article key={item.id} className="teacher-sign">
        {item.videoPath && <PresentationCaptionPreview item={item} override={captionChoices[item.id]} />}
        <div className="teacher-caption-options">
          {captionOverlapsSigningForPath(item.videoPath, captions.index) && <span className="teacher-count-chip" data-testid="caption-overlap-warning">{t("captionOverlapWarning")}</span>}
          {!captions.loading && needsUnverifiedCaptionWarning(item.videoPath, captions.index) && <span className="teacher-count-chip" data-testid="caption-unverified-warning">{t("captionUnverifiedBadge")}</span>}
          <label><input type="checkbox" checked={selected?.includes(item.id) ?? false} onChange={(event) => setSelected((previous) => event.target.checked ? [...(previous ?? []), item.id] : previous?.filter((value) => value !== item.id))} /><span>{item.word}</span></label>
          {item.videoPath && <>
            <label className="teacher-caption-label">{t("captionRegion")}<select aria-describedby={`caption-hint-${item.id}`} value={!automaticBox(item.videoPath, item.captionRegion ?? "unknown") || (captionChoices[item.id] && captionChoices[item.id] !== item.captionRegion) ? "none" : captionChoices[item.id] ?? "auto"} onChange={(event) => setCaptionChoices((previous) => {
              const next = { ...previous };
              if (event.target.value === "auto") delete next[item.id];
              else next[item.id] = event.target.value as CaptionChoice;
              return next;
            })}>{automaticBox(item.videoPath, item.captionRegion ?? "unknown") && <><option value="auto">{t("captionAutomatic")}</option><option value={item.captionRegion}>{t(item.captionRegion === "top" ? "captionTop" : "captionBottom")}</option></>}<option value="none">{t("captionNone")}</option></select></label>
            <p id={`caption-hint-${item.id}`} className="teacher-caption-hint">{t(measurement(item.videoPath) === "unsafe" ? "captionUnsafe" :
              item.captionRegion !== "none" && !automaticBox(item.videoPath, item.captionRegion ?? "unknown") ? "captionUnknown" :
              item.captionRegion === "top" ? "captionSourceTop" : item.captionRegion === "bottom" ? "captionSourceBottom" : item.captionRegion === "none" ? "captionSourceNone" : "captionUnknown")}</p>
          </>}
        </div>
      </article>)}
    </section><aside className="teacher-lesson-options"><fieldset><legend>{t("teacherMode")}</legend>
      <label><input type="radio" name="lesson-mode" checked={!quiz} onChange={() => setQuiz(false)} /><span><strong>{t("teacherIntroduce")}</strong><small>{t("teacherIntroduceHint")}</small></span></label>
      <label><input type="radio" name="lesson-mode" checked={quiz} onChange={() => setQuiz(true)} /><span><strong>{t("teacherQuiz")}</strong><small>{t("teacherQuizHint")}</small></span></label>
    </fieldset>
      {quiz && <fieldset className="teacher-quiz-options"><legend>{t("teacherQuizOptions")}</legend>
        <label><input type="radio" name="quiz-answer-mode" checked={!fourChoices} onChange={() => setFourChoices(false)} /><span>{t("teacherQuizRecall")}</span></label>
        <label><input type="radio" name="quiz-answer-mode" checked={fourChoices} disabled={!lesson.items[0] || quizAnswers(lesson.items, lesson.items[0], "").length < 4} onChange={() => setFourChoices(true)} /><span>{t("teacherQuizFour")}</span></label>
        <small>{t("teacherQuizFourHint")}</small>
        <label><input type="checkbox" checked={randomOrder} onChange={(event) => setRandomOrder(event.target.checked)} />{t("teacherQuizRandom")}</label>
      </fieldset>}
      <label className="teacher-share-toggle"><input ref={shareToggle} type="checkbox" checked={shareStudents} onChange={(event) => setShareStudents(event.target.checked)} />{t("teacherShareStudents")}</label>
      <TeacherStudentSharingHelp onUnderstood={() => shareToggle.current?.focus()} />
      <button className="teacher-primary" type="button" disabled={!selected?.length} onClick={() => {
        const params = new URLSearchParams({ collection: id, mode: quiz ? "quiz" : "intro", share: shareStudents ? "1" : "0", signs: selected?.join(",") ?? "" });
        if (quiz && fourChoices) params.set("choices", "4");
        if (quiz && randomOrder) params.set("order", crypto.randomUUID());
        const masks = encodeCaptionChoices(captionChoices);
        if (masks) params.set("masks", masks);
        router.push(`/app/giao-vien/trinh-chieu?${params}`);
      }}><Play size={18} aria-hidden="true" />{t("teacherStartPresentation")}</button>
      {!lesson.items.length && <p>{t("teacherNoSigns")}</p>}
    </aside></div>}
  </div>;
}

export default function Page() { return <TeacherPrepare />; }
