"use client";

import { ArrowRight, BookOpen, Monitor, Play, Share2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useAppAccount } from "./app-session-guard";
import { AppLink } from "./app-link";
import { Presentation } from "./presentation";
import { useT } from "../lib/i18n/client";
import { localePath } from "../lib/i18n/types";
import { usePathname, useRouter } from "../lib/i18n/app-navigation";
import { canTeach, selectLessonWords } from "../lib/teacher-workspace";
import { readOwnerPresentation } from "../lib/owner-presentation-data";
import type { PresentationData, PresentationLoader } from "../lib/presentation-data";
import { decodeCollection, decodeCollections } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data";
import { CollectionShare } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-share";
import { useLearningPage } from "../app/(app)/app/tu-dien/use-learning-page";
import { LearningError, LearningPager } from "../app/(app)/app/tu-dien/learn-controls";
import "./teacher-workspace.css";

export function TeacherGate({ children }: { children: ReactNode }) {
  const { permissions } = useAppAccount();
  const t = useT("appDictionary");
  if (!canTeach(permissions)) return <section className="teacher-access" data-testid="teacher-access-denied">
    <BookOpen size={32} aria-hidden="true" /><h1>{t("teacherAccessTitle")}</h1>
    <p>{t("teacherAccessBody")}</p><AppLink className="teacher-primary" href="/app/ho-so/giao-vien">{t("teacherApply")}</AppLink>
  </section>;
  return children;
}

export function TeacherNavigation() {
  const t = useT("appDictionary");
  const pathname = usePathname();
  const routes = [["/app/giao-vien", "teacherOverview"], ["/app/giao-vien/chuan-bi", "teacherPrepare"], ["/app/giao-vien/trinh-chieu", "presentTitle"], ["/app/giao-vien/huong-dan", "teacherGuideTitle"]] as const;
  return <nav className="teacher-tabs" aria-label={t("teacherWorkspaceTitle")}>
    {routes.map(([href, key]) => <AppLink key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{t(key)}</AppLink>)}
  </nav>;
}

export function TeacherOverview() {
  const t = useT("appDictionary");
  const [page, setPage] = useState(1);
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/sign-collections?page=${page}`, decodeCollections);
  return <div className="teacher-workspace">
    <TeacherNavigation />
    <header className="teacher-intro"><p>{t("teacherWorkspaceTitle")}</p><h1>{t("teacherOverviewTitle")}</h1><p>{t("teacherOverviewIntro")}</p></header>
    <ol className="teacher-steps">{([ [BookOpen, "teacherStepChoose"], [Monitor, "teacherStepStart"], [Share2, "teacherStepShare"] ] as const).map(([Icon, key], index) => <li key={key}><span>{index + 1}</span><Icon size={20} aria-hidden="true" /><p>{t(key)}</p></li>)}</ol>
    <section className="teacher-collections" aria-labelledby="teacher-collections-title"><div className="teacher-section-heading"><h2 id="teacher-collections-title">{t("teacherMyCollections")}</h2><AppLink href="/app/tu-dien/bo-suu-tap">{t("teacherManageCollections")}</AppLink></div>
      {busy && <p role="status">{t("loadingCollectionsStatus")}</p>}
      {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
      {data && !data.items.length && <p>{t("teacherNoCollections")}</p>}
      <div className="teacher-collection-grid">{data?.items.map(item => <article key={item.id}><BookOpen size={24} aria-hidden="true" /><h3>{item.name}</h3><p>{t("teacherWordCount", { count: String(item.total) })}</p><AppLink className="teacher-primary" href={`/app/giao-vien/chuan-bi?collection=${item.id}`}>{t("teacherTeachThis")}<ArrowRight size={18} aria-hidden="true" /></AppLink></article>)}</div>
      {data && <LearningPager page={page} pages={data.pages} busy={busy} change={setPage} />}
    </section>
  </div>;
}

export function TeacherLesson({ presenting = false }: { presenting?: boolean }) {
  const query = useSearchParams();
  const id = query.get("collection");
  if (!id || !/^[a-f\d]{24}$/i.test(id)) return <TeacherOverview />;
  return <Lesson key={id} id={id} presenting={presenting} />;
}

function Lesson({ id, presenting }: { id: string; presenting: boolean }) {
  const t = useT("appDictionary");
  const locale = useLocale();
  const query = useSearchParams();
  const router = useRouter();
  const { request } = useAppAccount();
  const [lesson, setLesson] = useState<PresentationData>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string[]>();
  const [quiz, setQuiz] = useState(false);
  const [shareStudents, setShareStudents] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { data: collection, reload } = useLearningPage(`/api/v1/sign-collections/${id}?page=1`, decodeCollection);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry explicitly starts a fresh read after a failed preview.
  useEffect(() => {
    if (presenting) return;
    const controller = new AbortController();
    setFailed(false);
    readOwnerPresentation(id, request, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setLesson(result.data); setFailed(!result.data);
      setSelected(result.data?.items.map(item => item.id));
    });
    return () => controller.abort();
  }, [id, request, retry, presenting]);
  const selection = query.get("signs")?.split(",");
  const selectedKey = selection?.join(",");
  const loadPage: PresentationLoader = useCallback(async (_page, signal) => {
    const result = await readOwnerPresentation(id, request, signal);
    if (!result.data) return result;
    const items = selectLessonWords(result.data.items.map((item, index) => ({ ...item, studentPosition: index + 1 })), selectedKey?.split(","));
    return { data: { ...result.data, items, total: items.length } };
  }, [id, request, selectedKey]);
  if (presenting) return <>
    <Presentation source={{ kind: "owner", id }} teacher quiz={query.get("mode") === "quiz"} shareStudents={query.get("share") === "1"}
      loadPage={loadPage} backHref={localePath(`/app/giao-vien/chuan-bi?collection=${id}`, locale)} href={`/app/giao-vien/trinh-chieu?${query}`}
      ownerSharing={{ shareCode: collection?.collection.shareCode, open: () => setSharing(true) }} />
    {sharing && collection && <CollectionShare collection={collection.collection} close={() => { setSharing(false); reload(); }} />}
  </>;
  return <div className="teacher-workspace"><TeacherNavigation />
    <header className="teacher-intro"><p>{t("teacherPrepare")}</p><h1>{lesson?.title || t("teacherWorkspaceTitle")}</h1><p>{t("teacherPrepareIntro")}</p></header>
    {failed ? <LearningError message={t("collectionsLoadFailed")} retry={() => setRetry(value => value + 1)} /> : !lesson ? <p role="status">{t("loadingCollectionsStatus")}</p> : <div className="teacher-prepare-grid"><section aria-label={t("teacherSelectSigns")} className="teacher-signs">
        <h2>{t("teacherSelectSigns")}</h2><p>{t("teacherSelected", { count: String(selected?.length ?? 0), total: String(lesson.total) })}</p>
        {lesson.items.map(item => <article key={item.id} className="teacher-sign">
          {/* Silent VSL preview; the adjacent sign name is its supplied text equivalent. */}
          {item.videoPath && <video src={item.videoPath} controls muted playsInline preload="none" aria-label={t("presentVideo")} />}
          <label><input type="checkbox" checked={selected?.includes(item.id) ?? false} onChange={event => setSelected(previous => event.target.checked ? [...(previous ?? []), item.id] : previous?.filter(value => value !== item.id))} /><span>{item.word}</span></label>
        </article>)}
      </section><aside className="teacher-lesson-options"><fieldset><legend>{t("teacherMode")}</legend>
        <label><input type="radio" name="lesson-mode" checked={!quiz} onChange={() => setQuiz(false)} /><span><strong>{t("teacherIntroduce")}</strong><small>{t("teacherIntroduceHint")}</small></span></label>
        <label><input type="radio" name="lesson-mode" checked={quiz} onChange={() => setQuiz(true)} /><span><strong>{t("teacherQuiz")}</strong><small>{t("teacherQuizHint")}</small></span></label>
      </fieldset><label className="teacher-share-toggle"><input type="checkbox" checked={shareStudents} onChange={event => setShareStudents(event.target.checked)} />{t("teacherShareStudents")}</label>
        {shareStudents && <p>{t("teacherShareOptIn")}</p>}
        <button className="teacher-primary" type="button" disabled={!selected?.length} onClick={() => {
          const params = new URLSearchParams({ collection: id, mode: quiz ? "quiz" : "intro", share: shareStudents ? "1" : "0", signs: selected?.join(",") ?? "" });
          router.push(`/app/giao-vien/trinh-chieu?${params}`);
        }}><Play size={18} aria-hidden="true" />{t("teacherStartPresentation")}</button>
        {!lesson.items.length && <p>{t("teacherNoSigns")}</p>}
      </aside></div>}
  </div>;
}

export function TeacherGuideContent() {
  const t = useT("appDictionary");
  return <article className="teacher-workspace teacher-private-guide"><TeacherNavigation />
    <header className="teacher-intro"><p>{t("teacherWorkspaceTitle")}</p><h1>{t("teacherGuideTitle")}</h1><p>{t("teacherGuideIntro")}</p></header>
    <section><h2>{t("teacherPrepTitle")}</h2><ul>{(["teacherPrepOpen", "teacherPrepVideo", "teacherPrepAnswers", "teacherPrepLink"] as const).map(key => <li key={key}>{t(key)}</li>)}</ul></section>
    {([ ["teacherGuideShareTitle", "teacherGuideShareBody", "teacherGuideShareNote"], ["teacherGuidePresentTitle", "teacherGuidePresentBody", "teacherGuidePresentNote"], ["teacherGuideGuessTitle", "teacherGuideGuessBody", "teacherGuideGuessNote"], ["teacherGuideCheckTitle", "teacherGuideCheckBody", "teacherGuideAccessBody"], ["teacherGuideLanguageTitle", "teacherGuideRegionalBody", "teacherGuideGrammarBody"] ] as const).map(([title, body, note]) => <section key={title}><h2>{t(title)}</h2><p>{t(body)}</p><p>{t(note)}</p></section>)}
    <p>{t("teacherGuideExpertBody")}</p><p>{t("teacherGuideLimit")}</p>
  </article>;
}
