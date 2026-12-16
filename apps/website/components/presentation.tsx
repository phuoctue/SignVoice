"use client";

import { ArrowLeft, ArrowRight, BookOpen, Copy, Eye, Maximize, Moon, MoreHorizontal, QrCode, Sun, TriangleAlert, X } from "lucide-react";
import { useLocale } from "next-intl";
import {useSearchParams} from 'next/navigation';
import {decodeCaptionChoices, encodeCaptionChoices} from '../lib/presentation-captions';
import {PresentationCaptionMask} from './presentation-caption';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../lib/i18n/client";
import { localePath } from "../lib/i18n/types";
import { authUrl } from "../lib/auth-rules";
import { presentationCursor, presentationStudentHref, needsPresentationReview, createPresentationCache, readPresentation, watchPresentation, slideTarget, type PresentationLoader, type PresentationResult, type PresentationSource, type PresentationWord } from "../lib/presentation-data";
import { EnglishMeaningSection, isMachineTranslatedMeaning, VslDisclaimer } from "./ui/dictionary-meaning";
import "./presentation.css";
import type {createAppSession} from '../lib/app-session';
import type {LivePosition} from '../lib/presentation-live';
import {useTeacherPresentation, useStudentPresentation} from './use-presentation-live';
import {quizAnswers} from '../lib/teaching-quiz';
import {PresentationClassShare} from './presentation-class-share';
import {TeacherStudentSharingHelp} from './teacher-student-sharing-help';

export function QuizChoices({answers, correct, hidden}: {answers: PresentationWord[]; correct: PresentationWord; hidden: boolean}) {
  const t = useT('appDictionary');
  const [selected, setSelected] = useState('');
  return <fieldset className="present-quiz-choices"><legend>{t('teacherQuizFour')}</legend>
    {answers.map((answer, index) => <label key={answer.id} data-correct={!hidden && answer.id === correct.id}>
      <input type="radio" name="presentation-answer" value={answer.id} checked={selected === answer.id} disabled={!hidden} onChange={() => setSelected(answer.id)} />
      <span lang="vi">{String.fromCharCode(65 + index)}. {answer.word}</span>
      {!hidden && answer.id === correct.id && <strong>{t('teacherQuizCorrect')}</strong>}
    </label>)}
    <p role="status">{hidden ? t('teacherQuizWait') : t('teacherQuizAnswer', {answer: correct.word})}</p>
  </fieldset>;
}

export function PresentationMedia({ item, override, hidden, follow = false, classroom = false }: { item: PresentationWord; override?: PresentationWord['captionRegion']; hidden: boolean; follow?: boolean; classroom?: boolean }) {
  const t = useT("appDictionary");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Unknown until hydration: neither autoplay nor a reduced-motion notice should be guessed.
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReduceMotion(query.matches);
      if (query.matches) video.current?.pause();
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const caption = hidden ? t("presentHidden") : item.instructionText || item.definition || item.word;
  return <figure className="present-media">
    {item.videoPath && !failed ? <>
      {/* Silent VSL footage has no timed caption track in the DTO; the visible figcaption provides the supplied text equivalent. */}
      <div className="present-video-frame"><video key={attempt} ref={video} src={item.videoPath} poster={hidden ? undefined : item.posterPath}
        controls controlsList={hidden ? "nofullscreen nodownload noremoteplayback" : undefined} disablePictureInPicture={hidden} loop muted playsInline autoPlay={reduceMotion === false} preload="metadata"
        aria-label={t("presentVideo")} aria-describedby="present-caption" onError={() => setFailed(true)} />
        {hidden && <PresentationCaptionMask video={video} item={item} override={override} hiddenAnswer />}
      </div>
    </> : <div className="present-media-fallback">
      {!hidden && (item.posterPath || item.imagePaths[0]) &&
        // biome-ignore lint/performance/noImgElement: Validated same-origin managed media.
        <img src={item.posterPath || item.imagePaths[0]} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
      <p role={failed ? "alert" : undefined}>{t(failed ? "presentMediaFailed" : "presentNoVideo")}</p>
      {failed && <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>{t("retry")}</button>}
    </div>}
    <figcaption id="present-caption" lang={hidden ? undefined : "vi"}>{follow ? <details><summary>{t("presentFollowDetails")}</summary>{caption}</details> : caption}</figcaption>
    {reduceMotion && item.videoPath && <p className="present-motion-note">{t(classroom ? "teacherMotionNotice" : "presentMotionNote")}</p>}
  </figure>;
}

export function Presentation({ source, backHref, href, loadPage, ownerSharing, follow = false, sign, teacher = false, quiz = false, shareStudents = true, liveRequest, liveSession }: {
  source: PresentationSource; backHref: string; href: string; loadPage?: PresentationLoader;
  follow?: boolean; sign?: string; teacher?: boolean; quiz?: boolean; shareStudents?: boolean;
  ownerSharing?: { shareCode?: string; open: () => void };
  liveRequest?: ReturnType<typeof createAppSession>['request']; liveSession?: string;
}) {
  const t = useT("appDictionary");
  const tDict = useT("dictionary");
  const query = useSearchParams();
  const captionChoices = encodeCaptionChoices(decodeCaptionChoices(query.get('masks')));
  const fourChoices = quiz && query.get('choices') === '4';
  const quizSeed = query.get('order') ?? 'lesson';
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [cursor, setCursor] = useState({ page: 1, index: 0 });
  const positioned = useRef(!sign);
  const [result, setResult] = useState<PresentationResult>();
  const [busy, setBusy] = useState(true);
  const [stale, setStale] = useState(false);
  const watcherRef = useRef<ReturnType<typeof watchPresentation> | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [slow, setSlow] = useState(false);
  const [hidden, setHidden] = useState(quiz && (teacher || follow));
  const [english, setEnglish] = useState(false);
  const [message, setMessage] = useState("");
  const [dark, setDark] = useState(false);
  const classroom = teacher && !follow;
  const [settings, setSettings] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  const shareCopy = useRef<HTMLButtonElement>(null);
  const shareEnable = useRef<HTMLButtonElement>(null);
  const [sharing, setSharing] = useState(false);
  const moving = useRef(false);
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [shareLink, setShareLink] = useState(backHref);
  const { page, index } = cursor;
  const { kind, id } = source;
  const pages = useMemo(() => createPresentationCache(loadPage ?? ((page, signal) => readPresentation({ kind, id }, page, signal))), [kind, id, loadPage]);
  const navigation = useRef<AbortController | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Abort prefetch/navigation when the source or loader changes.
  useEffect(() => {
    const controller = new AbortController();
    navigation.current = controller;
    return () => controller.abort();
  }, [pages]);
  const data = result?.data;
  const currentIndex = data ? index < 0 ? data.items.length - 1 : Math.min(index, data.items.length - 1) : 0;
  const shareCode = kind === "owner" ? ownerSharing?.shareCode : kind === "shared" ? id : undefined;
  const position = (page - 1) * (kind === "shared" ? 10 : 20) + Math.max(0, currentIndex) + 1;
  const studentBase = kind === "topic" ? localePath(href, locale) : kind === "owner" && shareCode ? localePath(`/bo-suu-tap/chia-se/${shareCode}`, locale) : backHref;
  const [automatic, setAutomatic] = useState(true);
  const liveEnabled = classroom && shareStudents && Boolean(shareCode) && Boolean(liveRequest);
  const teacherLive = useTeacherPresentation(liveRequest, id, liveEnabled, Boolean(data?.items[currentIndex]), data?.items[currentIndex]?.studentPosition ?? position, hidden, quiz);
  useEffect(() => {
    if (!teacherLive.failed || !teacherLive.confirmed) return;
    const confirmed = teacherLive.confirmed;
    for (const value of pages.loaded()) {
      if (!value.data) continue;
      const data = value.data;
      const index = data.items.findIndex((word, index) => (word.studentPosition ?? (data.page - 1) * (kind === 'shared' ? 10 : 20) + index + 1) === confirmed.position);
      if (index < 0) continue;
      setResult(value); setCursor({page: data.page, index}); setHidden(confirmed.hidden);
      break;
    }
  }, [teacherLive.failed, teacherLive.confirmed, pages, kind]);
  const applyLive = useCallback((state: LivePosition) => {
    positioned.current = true;
    setCursor(presentationCursor(String(state.position), 10, 200));
    setHidden(state.hidden);
  }, []);
  const liveStatus = useStudentPresentation(kind === 'shared' ? id : '', liveSession, follow && automatic, applyLive);
  const autoLive = follow && automatic && liveStatus === 'live';
  const studentHref = teacherLive.session ? `${studentBase}?follow=1&session=${teacherLive.session}${quiz ? '&mode=quiz' : ''}${fourChoices ? '&choices=4' : ''}` : classroom && quiz ? '' : presentationStudentHref(studentBase, data?.items[currentIndex]?.studentPosition ?? position, quiz) + (captionChoices ? `&masks=${encodeURIComponent(captionChoices)}` : '') + (fourChoices ? '&choices=4' : '') + (query.get('order') ? `&order=${encodeURIComponent(quizSeed)}` : '');

  useEffect(() => {
    if (settings) settingsDialog.current?.showModal();
    else settingsDialog.current?.close();
  }, [settings]);
  useEffect(() => {
    if (sharing) shareDialog.current?.showModal();
    else shareDialog.current?.close();
  }, [sharing]);

  useEffect(() => {
    heading.current?.focus();
    setDark(document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches));
  }, []);

  useEffect(() => { setShareLink(studentHref ? new URL(studentHref, window.location.origin).href : ''); }, [studentHref]);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    setSlow(false);
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 3_000);
    return () => clearTimeout(timer);
  }, [busy]);

  useEffect(() => {
    setBusy(!pages.peek(page));
    setStale(false);
    const watcher = watchPresentation({ kind, id }, page, (value, stale) => {
      setResult(value);
      setStale(stale);
      setBusy(false);
      setLoaded(pages.loaded().reduce((sum, value) => sum + (value.data?.items.length ?? 0), 0));
      if (value.data && !positioned.current) {
        positioned.current = true;
        setCursor(presentationCursor(sign, kind === "shared" ? 10 : 20, value.data.total));
      } else if (value.data && page > value.data.pages) setCursor({ page: Math.max(1, value.data.pages), index: -1 });
    }, pages.refresh, pages.peek(page), follow);
    watcherRef.current = watcher;
    let hiddenAt: number | undefined = document.hidden ? Date.now() : undefined;
    const visibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else {
        if ((!follow && kind !== "shared") || (hiddenAt !== undefined && Date.now() - hiddenAt >= 300_000)) void watcher.refresh();
        hiddenAt = undefined;
      }
    };
    const focus = () => { if (!follow && kind !== "shared" && !document.hidden) void watcher.refresh(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", focus);
    return () => { watcher.stop(); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("focus", focus); };
  }, [kind, id, page, pages, follow, sign]);

  const item = data?.items[currentIndex];
  const previous = !busy && Boolean(data && (page > 1 || currentIndex > 0));
  const next = !busy && Boolean(data && (page < data.pages || currentIndex + 1 < data.items.length));
  useEffect(() => {
    if (!follow || !item || !data || data.page !== page) return;
    const url = new URL(window.location.href);
    url.searchParams.set("sign", String((page - 1) * (kind === "shared" ? 10 : 20) + currentIndex + 1));
    window.history.replaceState(null, "", url);
  }, [follow, item, data, page, currentIndex, kind]);
  useEffect(() => {
    if (data && page < data.pages && currentIndex >= data.items.length - 3 && navigation.current) {
      const controller = navigation.current;
      void pages.read(page + 1, controller.signal).then(value => {
        if (!controller.signal.aborted && value.problem === "gone") setResult(value);
        if (!controller.signal.aborted) setLoaded(pages.loaded().reduce((sum, value) => sum + (value.data?.items.length ?? 0), 0));
      }).catch(() => { /* Navigation offers a retry if prefetch fails. */ });
    }
  }, [data, page, currentIndex, pages]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A completed page prefetch can supply the next poster/video.
  useEffect(() => {
    const next = data?.items[currentIndex + 1] ?? pages.peek(page + 1)?.data?.items[0];
    if (!next || offline) return;
    const image = new Image();
    const poster = next.posterPath ?? next.imagePaths[0];
    if (poster) image.src = poster;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!next.videoPath || connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = next.videoPath;
    video.load();
    return () => { video.removeAttribute("src"); video.load(); };
  }, [data, currentIndex, page, pages, offline, loaded]);

  async function prepare() {
    const controller = navigation.current;
    if (!data || !controller || preparing) return;
    setPreparing(true);
    try {
      for (let number = 1; number <= data.pages; number++) {
        const value = await pages.read(number, controller.signal);
        if (controller.signal.aborted) return;
        if (!value.data) {
          if (value.problem === "gone") setResult(value);
          else { setStale(true); setMessage(t("presentNextFailed")); }
          return;
        }
        for (const word of value.data.items) {
          const poster = word.posterPath ?? word.imagePaths[0];
          if (poster) { const image = new Image(); image.src = poster; }
        }
        setLoaded(pages.loaded().reduce((sum, entry) => sum + (entry.data?.items.length ?? 0), 0));
      }
    } finally { if (!controller.signal.aborted) setPreparing(false); }
  }

  async function refresh() {
    await watcherRef.current?.refresh();
  }

  const move = useCallback(async (direction: number) => {
    const controller = navigation.current;
    if (autoLive || teacherLive.failed || busy || moving.current || !data || !controller) return;
    const target = slideTarget(page, currentIndex, data.items.length, data.pages, direction);
    if (target.page === page && target.index === currentIndex) return;
    if (target.page !== page) {
      moving.current = true;
      setBusy(!pages.peek(target.page));
      try {
        const value = await pages.read(target.page, controller.signal);
        if (controller.signal.aborted) return;
        if (!value.data) {
          if (value.problem === "gone") setResult(value);
          else { setStale(true); setMessage(t("presentNextFailed")); }
          return;
        }
        setResult(value);
      } catch { if (!navigation.current?.signal.aborted) setMessage(t("presentNextFailed")); return; }
      finally { moving.current = false; setBusy(false); }
    }
    setCursor(target);
    if (quiz && (teacher || follow)) setHidden(true);
    setMessage("");
  }, [busy, data, page, currentIndex, pages, t, quiz, teacher, follow, autoLive, teacherLive.failed]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, video, dialog, [contenteditable=true]")) return;
      if (["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].includes(event.key)) {
        event.preventDefault(); void move(event.key === "ArrowRight" || event.key === "PageDown" ? 1 : -1);
      } else if (classroom && event.key.toLowerCase() === "c") {
        event.preventDefault(); settingsButton.current?.focus(); setSettings(value => !value);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [move, classroom]);

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch { setMessage(t("presentFullscreenFailed")); }
  }
  async function copy() {
    if (!studentHref) return;
    try { await navigator.clipboard.writeText(new URL(studentHref, window.location.origin).href); setMessage(t("linkCopied")); }
    catch { setMessage(t("copyFailed")); }
  }
  async function openOwnerSharing() {
    try {
      // The existing share dialog is portaled outside the full-screen element.
      if (document.fullscreenElement) await document.exitFullscreen();
      shareDialog.current?.close();
      setSharing(false);
      ownerSharing?.open();
    } catch { setMessage(t("presentFullscreenFailed")); }
  }
  function theme() {
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    setDark(!dark);
  }
  const problem = result?.problem;
  const answerLabel = t(hidden ? follow ? "teacherStudentReveal" : "presentShow" : "presentHide");
  const answerButton = <button type="button" disabled={autoLive || teacherLive.failed} aria-label={answerLabel} title={answerLabel} data-answers-hidden={hidden} onClick={() => setHidden(value => !value)}><Eye size={18} aria-hidden="true" /><span className="present-control-label">{answerLabel}</span></button>;
  const sharePanel = <section className="present-share" aria-label={t("presentStudentLink")}>
    <div><h2>{t("presentStudentLink")}</h2>{!classroom && <p>{t(kind === "owner" && !shareCode ? "presentOwnerShareHint" : shareCode ? "presentSharedLinkHint" : "presentTopicLinkHint")}</p>}</div>
    {classroom && sharing && <TeacherStudentSharingHelp onUnderstood={() => (shareCopy.current ?? shareEnable.current)?.focus()} />}
    {kind === "owner" && !shareCode ? <button ref={shareEnable} type="button" onClick={() => void openOwnerSharing()}>{t("enableSharing")}</button> : !studentHref ? <p role="status">{t(teacherLive.failed ? 'presentLiveFailed' : 'teacherQuizLoading')}</p> : <>
      {shareCode && <div className="present-share-code"><span>{t("presentCollectionCode")}</span><code>{shareCode}</code></div>}
      <a href={studentHref}>{shareLink}</a>
      <button ref={shareCopy} type="button" onClick={() => void copy()}><Copy size={18} aria-hidden="true" />{t("copyLink")}</button>
      {classroom && sharing && liveRequest && <PresentationClassShare request={liveRequest} session={teacherLive.session} studentHref={studentHref} />}
    </>}
  </section>;
  return <main ref={root} className="presentation" data-testid="presentation" data-follow={follow} data-classroom={classroom} data-settings-open={settings} data-large-text={largeText} data-high-contrast={highContrast}>
    <header className="present-toolbar">
      <h1 ref={heading} tabIndex={-1}>{t(follow ? "presentFollow" : "presentTitle")}</h1>
      {!classroom && <a className="present-exit" href={backHref}><X size={20} aria-hidden="true" />{t("presentExit")}</a>}
      {follow && <button type="button" onClick={theme} aria-label={t("presentTheme")}>{dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}</button>}
      {!classroom && !follow && <button type="button" aria-label={t("presentSettings")} onClick={() => setSettings(true)}><MoreHorizontal size={20} aria-hidden="true" /></button>}
    </header>
    <dialog ref={settingsDialog} id="present-settings" className="present-dialog present-settings" aria-label={t("presentSettings")} onClose={() => setSettings(false)}>
      <div className="present-dialog-heading"><h2>{t("presentSettings")}</h2><button type="button" aria-label={t("close")} onClick={() => setSettings(false)}><X size={20} aria-hidden="true" /></button></div>
      <div className="present-tools">
        <a href={localePath(href, locale === "en" ? "vi" : "en")} lang={locale === "en" ? "vi" : "en"}>{t("presentLocale")}</a>
        <button type="button" onClick={theme} aria-label={t("presentTheme")}>{dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}</button>
        <button type="button" onClick={() => void fullscreen()}><Maximize size={18} aria-hidden="true" />{t("presentFullscreen")}</button>
      </div>
    <div className="present-options">
      <label><input type="checkbox" checked={english} onChange={event => setEnglish(event.target.checked)} />{t("presentEnglish")}</label>
    </div>
    <div className="present-network">
      <p role="status">{data ? t("presentLoaded", { count: String(loaded), total: String(data.total) }) : ""}</p>
      <button type="button" disabled={!data || preparing || offline} onClick={() => void prepare()}>{t(preparing ? "presentPreparing" : "presentPrepareAll")}</button>
      <button type="button" disabled={offline} onClick={() => void refresh()}>{t("presentRefresh")}</button>
      <p>{t("presentPreloadLimit")}</p>
    </div>
    {classroom && <>
      <fieldset className="present-classroom-options">
        <legend>{t("presentClassroomSettings")}</legend>
        <label><input type="checkbox" checked={largeText} onChange={event => setLargeText(event.target.checked)} />{t("presentLargeText")}</label>
        <label><input type="checkbox" checked={highContrast} onChange={event => setHighContrast(event.target.checked)} />{t("presentHighContrast")}</label>
      </fieldset>
    </>}
    {classroom && <footer className="present-footer">
      {kind === "owner" && <p>{t("presentOwnerPrivacy")}</p>}
      <p>{t("presentKeys")}</p>
      <a className="present-guide-link" href={localePath("/app/giao-vien/huong-dan", locale)}><BookOpen size={18} aria-hidden="true" />{t("teacherGuideTitle")}</a>
    </footer>}
    </dialog>
    {classroom && <dialog ref={shareDialog} className="present-dialog" aria-label={t("presentStudentLink")} onClose={() => setSharing(false)}>
      <div className="present-dialog-heading"><h2>{t("presentStudentLink")}</h2><button type="button" aria-label={t("close")} onClick={() => setSharing(false)}><X size={20} aria-hidden="true" /></button></div>
      {sharePanel}
    </dialog>}
    {(locale === "en" || english) && <VslDisclaimer locale={locale === "en" ? "en" : "vi"} />}
    {(offline || slow || stale) && <p role="status" className="present-status">{t(offline ? "presentOffline" : slow ? "presentSlow" : kind === "shared" ? "presentSharedStale" : "presentStale")}</p>}
    {busy && item && <p role="status" className="present-status">{t("presentLoadingNext")}</p>}
    {message && <p role="status" className="present-status">{message}</p>}
    {teacherLive.failed && <div className="present-status"><p role="status">{t('presentLiveFailed')}</p><button type="button" onClick={teacherLive.retry}>{t('retry')}</button></div>}
    {data?.attribution && <p className="present-status" data-testid="presentation-attribution">{data.attribution}</p>}
    <section className="present-stage" aria-busy={busy}>
      {busy && !item ? <p role="status">{t(kind === "topic" ? "presentTopicLoading" : "publicSharedLoading")}</p> : problem ? <div className="present-state" role="alert">
        <h2>{t(problem === "gone" ? "publicSharedProblemGone" : problem === "busy" ? "publicSharedProblemBusy" : "publicSharedProblemFailed")}</h2>
        {problem !== "gone" && <button type="button" onClick={() => void refresh()}>{t("retry")}</button>}
        <a href={backHref}>{t("presentExit")}</a>
      </div> : item ? <>
        <div className="present-word">
          <p className="present-source" lang="vi">{data?.title}</p>
          {(needsPresentationReview(item.reviewStatus) || item.contentSource === "AI_DRAFT" || isMachineTranslatedMeaning(item.meaningEn)) &&
            <details key={item.id} className="present-warnings" open={classroom || follow ? undefined : true}>
              <summary><TriangleAlert size={18} aria-hidden="true" />{t("presentContentNotice")}</summary>
              {needsPresentationReview(item.reviewStatus) && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentNeedsExpertReview")}</p>}
              {item.contentSource === "AI_DRAFT" && !needsPresentationReview(item.reviewStatus) && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentAiSource")}</p>}
              {isMachineTranslatedMeaning(item.meaningEn) && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentMachineEnglish")}</p>}
            </details>}
          <h2 lang={hidden ? undefined : "vi"} data-testid="present-term">{hidden ? t("presentHidden") : item.word}</h2>
          {!hidden && english && <EnglishMeaningSection meaning={item.meaningEn} locale="en" labels={{ label: tDict("englishMeaningLabel"), machineTranslated: tDict("machineTranslated"), unavailable: tDict("englishMeaningUnavailable") }} />}
          {!follow && !hidden && item.definition && <p lang="vi">{item.definition}</p>}
        </div>
        <PresentationMedia key={`${page}:${item.id}`} item={item} override={decodeCaptionChoices(captionChoices)[item.id]} hidden={hidden} follow={follow} classroom={classroom} />
        {fourChoices && (() => {
          const pool = data?.quizPool ?? data?.items;
          const answers = teacherLive.question ? teacherLive.question.answers.map(answer => ({...item, ...answer})) : !liveEnabled && pool ? quizAnswers(pool, item, quizSeed) : [];
          const correct = teacherLive.question ? {...item, id: answers.find(answer => answer.word === item.word)?.id ?? ''} : item;
          return answers.length === 4 ? <QuizChoices key={item.id} answers={answers} correct={correct} hidden={hidden} /> : <p role="status">{t(liveEnabled && !teacherLive.synchronized ? 'teacherQuizLoading' : pool ? 'teacherQuizUnavailable' : 'teacherQuizLoading')}</p>;
        })()}
      </> : <div className="present-state"><h2>{t("publicSharedEmptyText")}</h2><a href={backHref}>{t("presentExit")}</a></div>}
    </section>
    <nav className="present-navigation" aria-label={t("presentNavigation")}>
      <button type="button" aria-label={t("presentPrevious")} title={t("presentPrevious")} disabled={!previous || autoLive || teacherLive.failed} onClick={() => void move(-1)} aria-keyshortcuts="ArrowLeft PageUp"><ArrowLeft aria-hidden="true" /><span className="present-control-label">{t("presentPrevious")}</span></button>
      <p role="status" aria-live="polite" aria-label={item && data ? t("presentPosition", { index: position, total: data.total }) : undefined}>{item && data ? classroom ? `${position}/${data.total}` : t("presentPosition", { index: position, total: data.total }) : ""}</p>
      <button type="button" aria-label={t("presentNext")} title={t("presentNext")} disabled={!next || autoLive || teacherLive.failed} onClick={() => void move(1)} aria-keyshortcuts="ArrowRight PageDown"><span className="present-control-label">{t("presentNext")}</span><ArrowRight aria-hidden="true" /></button>
      {quiz && (classroom || follow) && answerButton}
      {classroom && <>
        {shareStudents && data && !problem && <button type="button" aria-label={t("teacherStudentCode")} title={t("teacherStudentCode")} onClick={() => setSharing(true)}><QrCode size={18} aria-hidden="true" /><span className="present-control-label">{t("teacherStudentCode")}</span></button>}
        <button ref={settingsButton} type="button" aria-label={t("presentSettings")} aria-expanded={settings} aria-controls="present-settings" aria-keyshortcuts="C" onClick={() => setSettings(true)}><MoreHorizontal size={20} aria-hidden="true" /></button>
        <a className="present-exit" href={backHref} onClick={event => { event.preventDefault(); void Promise.resolve(teacherLive.end()).finally(() => window.location.assign(backHref)); }} aria-label={t("teacherEnd")} title={t("teacherEnd")}><X size={18} aria-hidden="true" /><span className="present-control-label">{t("teacherEnd")}</span></a>
      </>}
    </nav>
    {follow && <footer className="present-follow-footer">
      {liveSession && kind === 'shared' && <label><input type="checkbox" checked={automatic} onChange={event => setAutomatic(event.target.checked)} />{t('presentAutoFollow')}</label>}
      <p role="status">{t(liveSession && automatic ? liveStatus === 'live' ? 'presentLiveFollowing' : liveStatus === 'ended' ? 'presentLiveEnded' : 'presentLiveManual' : 'presentFollowHint')}</p>
      {!next && item && !busy && <div>
        {kind === "shared" && <a href={authUrl("login", backHref)}>{t("presentFollowSave")}</a>}
        <a href={backHref}>{t("presentFollowList")}</a>
      </div>}
    </footer>}
    {!classroom && !follow && <footer className="present-footer">
      {kind === "owner" && <p>{t("presentOwnerPrivacy")}</p>}
      <p>{t("presentKeys")}</p>
    </footer>}
  </main>;
}
