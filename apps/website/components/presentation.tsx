"use client";

import { BookOpen, Check, ChevronLeft, ChevronRight, Copy, Download, Eye, EyeOff, Maximize, Minimize, Moon, MoreHorizontal, QrCode, RefreshCw, Sun, TriangleAlert, X } from "lucide-react";
import { useLocale } from "next-intl";
import {useSearchParams} from 'next/navigation';
import {decodeCaptionChoices, encodeCaptionChoices, hiddenCaptionDecision} from '../lib/presentation-captions';
import {useLibraryCaptions} from '../lib/library-captions-client';
import {PresentationCaptionMask} from './presentation-caption';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../lib/i18n/client";
import { localePath } from "../lib/i18n/types";
import { authUrl } from "../lib/auth-rules";
import { presentationCursor, presentationShareCodeGroups, presentationStudentHref, needsPresentationReview, createPresentationCache, readPresentation, watchPresentation, slideTarget, type PresentationLoader, type PresentationResult, type PresentationSource, type PresentationWord } from "../lib/presentation-data";
import { EnglishMeaningSection, isMachineTranslatedMeaning, VslDisclaimer } from "./ui/dictionary-meaning";
import "./presentation.css";
import type {createAppSession} from '../lib/app-session';
import type {LivePosition} from '../lib/presentation-live';
import {useTeacherPresentation, useStudentPresentation} from './use-presentation-live';
import {quizAnswers} from '../lib/teaching-quiz';
import {PresentationClassShare} from './presentation-class-share';
import {TeacherStudentSharingHelp} from './teacher-student-sharing-help';
import {ClassroomQr} from './classroom-controls';

export function QuizChoices({answers, correct, hidden}: {answers: PresentationWord[]; correct: PresentationWord; hidden: boolean}) {
  const t = useT('appDictionary');
  const [selected, setSelected] = useState('');
  return <fieldset className="present-quiz-choices" data-revealed={!hidden}>
    <legend className="present-quiz-legend">{t('teacherQuizFour')}</legend>
    <div className="present-quiz-grid">
      {answers.map((answer, index) => {
        const letter = String.fromCharCode(65 + index);
        const isCorrect = !hidden && answer.id === correct.id;
        const isSelected = selected === answer.id;
        const isWrong = !hidden && isSelected && answer.id !== correct.id;
        return <label key={answer.id} className="present-quiz-card" data-selected={isSelected} data-correct={isCorrect} data-wrong={isWrong}>
          <input className="present-quiz-input" type="radio" name="presentation-answer" value={answer.id} checked={isSelected} disabled={!hidden} onChange={() => setSelected(answer.id)} />
          <b className="present-quiz-badge" aria-hidden="true">{letter}</b>
          <span className="present-quiz-text" lang="vi"><em className="sr-only">{letter}. </em>{answer.word}</span>
          {isCorrect && <strong className="present-quiz-correct"><Check size={15} aria-hidden="true" />{t('teacherQuizCorrect')}</strong>}
        </label>;
      })}
    </div>
    <p className="present-quiz-hint" role="status">{hidden ? t('teacherQuizWait') : t('teacherQuizAnswer', {answer: correct.word})}</p>
  </fieldset>;
}

export function PresentationMedia({ item, override, hidden, follow = false, classroom = false, overlayControls }: { item: PresentationWord; override?: PresentationWord['captionRegion']; hidden: boolean; follow?: boolean; classroom?: boolean; overlayControls?: ReactNode }) {
  const t = useT("appDictionary");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Unknown until hydration: neither autoplay nor a reduced-motion notice should be guessed.
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const captions = useLibraryCaptions(hidden && Boolean(item.videoPath));
  const decision = hidden && item.videoPath ? hiddenCaptionDecision(item.videoPath, captions.index) : undefined;
  const checking = Boolean(hidden && item.videoPath && !failed && decision?.status === 'unknown' && captions.loading);
  const withheld = Boolean(hidden && item.videoPath && !failed && decision?.withheld);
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
      <div className="present-video-frame">{withheld ? <div className="present-media-fallback present-media-withheld" data-testid="present-video-withheld" data-caption-status={checking ? "loading" : decision?.status}>
          {!checking && <span className="present-withheld-badge" data-testid="caption-unverified-warning"><TriangleAlert size={16} aria-hidden="true" />{t("captionUnverifiedBadge")}</span>}
          <p role="status">{t(checking ? "presentCaptionChecking" : "presentVideoWithheld")}</p>
        </div> : <>
          <video key={attempt} ref={video} src={item.videoPath} poster={hidden ? undefined : item.posterPath}
            controls controlsList={hidden ? "nofullscreen nodownload noremoteplayback" : undefined} disablePictureInPicture={hidden} loop muted playsInline autoPlay={reduceMotion === false} preload="metadata"
            aria-label={t("presentVideo")} aria-describedby="present-caption" onError={() => setFailed(true)} />
          {hidden && <PresentationCaptionMask video={video} item={item} override={override} hiddenAnswer captionIndex={captions.index} />}
        </>}
        {overlayControls}
      </div>
    </> : <div className="present-media-fallback">
      {!hidden && (item.posterPath || item.imagePaths[0]) &&
        // biome-ignore lint/performance/noImgElement: Validated same-origin managed media.
        <img src={item.posterPath || item.imagePaths[0]} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
      <p role={failed ? "alert" : undefined}>{t(failed ? "presentMediaFailed" : "presentNoVideo")}</p>
      {failed && <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>{t("retry")}</button>}
    </div>}
    <figcaption id="present-caption" lang={hidden ? undefined : "vi"}>{follow ? <details><summary>{t("presentFollowDetails")}</summary>{caption}</details> : caption}</figcaption>
    {reduceMotion && item.videoPath && !withheld && <p className="present-motion-note">{t(classroom ? "teacherMotionNotice" : "presentMotionNote")}</p>}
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const classroom = teacher && !follow;
  const [settings, setSettings] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  const shareCopy = useRef<HTMLButtonElement>(null);
  const shareEnable = useRef<HTMLButtonElement>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    else {
      shareDialog.current?.close();
      setCopied(false);
    }
  }, [sharing]);
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); }, []);
  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  useEffect(() => {
    heading.current?.focus();
    const explicitMode = document.documentElement.dataset.mode ?? document.documentElement.dataset.theme;
    setDark(explicitMode === "dark" || (explicitMode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches));
  }, []);

  useEffect(() => {
    setShareLink(studentHref ? new URL(studentHref, window.location.origin).href : '');
    setCopied(false);
  }, [studentHref]);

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
    try {
      await navigator.clipboard.writeText(new URL(studentHref, window.location.origin).href);
      setMessage(t("linkCopied"));
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch { setMessage(t("copyFailed")); }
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
  function setThemeMode(nextDark: boolean) {
    document.documentElement.dataset.mode = nextDark ? "dark" : "light";
    setDark(nextDark);
  }
  function theme() {
    setThemeMode(!dark);
  }
  const problem = result?.problem;
  const answerLabel = t(hidden ? follow ? "teacherStudentReveal" : "presentShow" : "presentHide");
  const answerButton = <button type="button" className="present-answer-btn" disabled={autoLive || teacherLive.failed} aria-label={answerLabel} title={answerLabel} data-answers-hidden={hidden} onClick={() => setHidden(value => !value)}>
    {hidden ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
    <span className="present-control-label">{answerLabel}</span>
  </button>;
  const videoOverlay = classroom ? <div className="present-video-pill" role="toolbar" aria-label={t("presentClassroomSettings")}>
    <button type="button" onClick={theme} aria-label={t("presentTheme")} title={t("presentTheme")}>{dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}</button>
    <button type="button" onClick={() => void fullscreen()} aria-label={t(isFullscreen ? "presentExitFullscreen" : "presentFullscreen")} title={t(isFullscreen ? "presentExitFullscreen" : "presentFullscreen")}>{isFullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}</button>
  </div> : undefined;
  const sharePanel = <section className="present-share" aria-label={t("presentStudentLink")}>
    {!classroom && <div><h2>{t("presentStudentLink")}</h2><p>{t(kind === "owner" && !shareCode ? "presentOwnerShareHint" : shareCode ? "presentSharedLinkHint" : "presentTopicLinkHint")}</p></div>}
    {classroom && sharing && <TeacherStudentSharingHelp onUnderstood={() => (shareCopy.current ?? shareEnable.current)?.focus()} />}
    {kind === "owner" && !shareCode ? <button ref={shareEnable} type="button" className="present-primary-btn" onClick={() => void openOwnerSharing()}>{t("enableSharing")}</button> : !studentHref ? <p role="status">{t(teacherLive.failed ? 'presentLiveFailed' : 'teacherQuizLoading')}</p> : <>
      <div className="present-share-card">
        {shareLink && <div className="present-share-qr"><ClassroomQr href={shareLink} label={t("presentStudentQr")} /></div>}
        <div className="present-share-meta">
          {shareCode && <div className="present-share-code">
            <span>{t("presentCollectionCode")}</span>
            <code title={shareCode}>{presentationShareCodeGroups(shareCode).map((group, index, groups) => <Fragment key={group.offset}><span className="present-share-group">{group.text}</span>{index < groups.length - 1 && <wbr />}</Fragment>)}</code>
          </div>}
          <button ref={shareCopy} type="button" className="present-primary-btn present-copy-btn" data-copied={copied} onClick={() => void copy()}>
            {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
            {t(copied ? "linkCopied" : "copyLink")}
          </button>
        </div>
      </div>
      <a className="present-share-link" href={studentHref} title={shareLink}>{shareLink}</a>
      {classroom && sharing && liveRequest && <PresentationClassShare request={liveRequest} session={teacherLive.session} studentHref={studentHref} />}
    </>}
  </section>;
  return <main ref={root} className="presentation" data-testid="presentation" data-follow={follow} data-classroom={classroom} data-settings-open={settings} data-large-text={largeText} data-high-contrast={highContrast}>
    <header className="present-toolbar">
      <h1 ref={heading} tabIndex={-1}>{t(follow ? "presentFollow" : "presentTitle")}</h1>
      {!classroom && <a className="present-exit" href={backHref}><X size={18} aria-hidden="true" />{t("presentExit")}</a>}
      {follow && <button type="button" className="present-icon-btn" onClick={theme} aria-label={t("presentTheme")} title={t("presentTheme")}>{dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}</button>}
      {!classroom && !follow && <button type="button" className="present-icon-btn" aria-label={t("presentSettings")} title={t("presentSettings")} onClick={() => setSettings(true)}><MoreHorizontal size={20} aria-hidden="true" /></button>}
    </header>
    <dialog ref={settingsDialog} id="present-settings" className="present-dialog present-settings" aria-label={t("presentSettings")} onClose={() => { setSettings(false); settingsButton.current?.focus(); }}>
      <div className="present-dialog-heading">
        <h2>{t("presentSettings")}</h2>
        <button type="button" className="present-dialog-close" aria-label={t("close")} onClick={() => setSettings(false)}><X size={20} aria-hidden="true" /></button>
      </div>
      <section className="present-settings-section" aria-label={t("presentSectionDisplay")}>
        <div className="present-setting-row">
          <span className="present-setting-label">{t("presentLanguageLabel")}</span>
          <div className="present-segmented">
            {locale === "vi" ? <span className="present-seg-active" aria-current="true">{t("presentLocaleVi")}</span> : <a className="present-seg-item" href={localePath(href, "vi")} lang="vi">{t("presentLocaleVi")}</a>}
            {locale === "en" ? <span className="present-seg-active" aria-current="true">{t("presentLocaleEn")}</span> : <a className="present-seg-item" href={localePath(href, "en")} lang="en">{t("presentLocaleEn")}</a>}
          </div>
        </div>
        <div className="present-setting-row">
          <span className="present-setting-label">{t("presentThemeLabel")}</span>
          <div className="present-segmented">
            <button type="button" className="present-seg-item" aria-pressed={!dark} onClick={() => setThemeMode(false)}><Sun size={16} aria-hidden="true" />{t("presentThemeLight")}</button>
            <button type="button" className="present-seg-item" aria-pressed={dark} onClick={() => setThemeMode(true)}><Moon size={16} aria-hidden="true" />{t("presentThemeDark")}</button>
          </div>
        </div>
        <button type="button" className="present-secondary-btn present-fullscreen-btn" onClick={() => void fullscreen()}>
          {isFullscreen ? <Minimize size={18} aria-hidden="true" /> : <Maximize size={18} aria-hidden="true" />}
          {t(isFullscreen ? "presentExitFullscreen" : "presentFullscreen")}
        </button>
      </section>
      <section className="present-settings-section" aria-label={t("presentSectionContent")}>
        <label className="present-switch-row">
          <span>{t("presentEnglish")}</span>
          <input type="checkbox" role="switch" aria-checked={english} checked={english} onChange={event => setEnglish(event.target.checked)} />
        </label>
        <div className="present-network">
          <div className="present-network-head">
            <p role="status">{data ? t("presentLoaded", { count: String(loaded), total: String(data.total) }) : ""}</p>
          </div>
          <div className="present-network-actions">
            <button type="button" className="present-secondary-btn" disabled={!data || preparing || offline} onClick={() => void prepare()}><Download size={16} aria-hidden="true" />{t(preparing ? "presentPreparing" : "presentPrepareAll")}</button>
            <button type="button" className="present-secondary-btn" disabled={offline} onClick={() => void refresh()}><RefreshCw size={16} aria-hidden="true" />{t("presentRefresh")}</button>
          </div>
          <p className="present-muted-note">{t("presentPreloadLimit")}</p>
        </div>
      </section>
      {classroom && <fieldset className="present-settings-section present-classroom-options">
        <legend>{t("presentClassroomSettings")}</legend>
        <label className="present-switch-row">
          <span>{t("presentLargeText")}</span>
          <input type="checkbox" role="switch" aria-checked={largeText} checked={largeText} onChange={event => setLargeText(event.target.checked)} />
        </label>
        <label className="present-switch-row">
          <span>{t("presentHighContrast")}</span>
          <input type="checkbox" role="switch" aria-checked={highContrast} checked={highContrast} onChange={event => setHighContrast(event.target.checked)} />
        </label>
      </fieldset>}
      {classroom && <footer className="present-dialog-footer">
        {kind === "owner" && <p className="present-muted-note">{t("presentOwnerPrivacy")}</p>}
        <p className="present-shortcuts">
          <span className="present-shortcut"><kbd>←</kbd><kbd>→</kbd><span>{t("presentKeyNav")}</span></span>
          <span className="present-shortcut"><kbd>C</kbd><span>{t("presentKeySettings")}</span></span>
          <span className="present-shortcut"><kbd>Esc</kbd><span>{t("presentKeyFullscreen")}</span></span>
        </p>
        <a className="present-guide-link" href={localePath("/app/giao-vien/huong-dan", locale)}><BookOpen size={17} aria-hidden="true" />{t("teacherGuideTitle")}</a>
      </footer>}
    </dialog>
    {classroom && <dialog ref={shareDialog} className="present-dialog present-share-dialog" aria-label={t("presentStudentLink")} onClose={() => { setSharing(false); shareButton.current?.focus(); }}>
      <div className="present-dialog-heading">
        <h2>{t("presentStudentLink")}</h2>
        <button type="button" className="present-dialog-close" aria-label={t("close")} onClick={() => setSharing(false)}><X size={20} aria-hidden="true" /></button>
      </div>
      {sharePanel}
    </dialog>}
    {(locale === "en" || english) && <VslDisclaimer locale={locale === "en" ? "en" : "vi"} />}
    {(offline || slow || stale) && <p role="status" className="present-status">{t(offline ? "presentOffline" : slow ? "presentSlow" : kind === "shared" ? "presentSharedStale" : "presentStale")}</p>}
    {busy && item && <p role="status" className="present-status">{t("presentLoadingNext")}</p>}
    {message && <p role="status" className="present-status">{message}</p>}
    {teacherLive.failed && <div className="present-status"><p role="status">{t('presentLiveFailed')}</p><button type="button" onClick={teacherLive.retry}>{t('retry')}</button></div>}
    {data?.attribution && <p className="present-status" data-testid="presentation-attribution">{data.attribution}</p>}
    <section className="present-stage" aria-busy={busy} data-has-quiz={fourChoices}>
      {busy && !item ? <p role="status">{t(kind === "topic" ? "presentTopicLoading" : "publicSharedLoading")}</p> : problem ? <div className="present-state" role="alert">
        <h2>{t(problem === "gone" ? "publicSharedProblemGone" : problem === "busy" ? "publicSharedProblemBusy" : "publicSharedProblemFailed")}</h2>
        {problem !== "gone" && <button type="button" onClick={() => void refresh()}>{t("retry")}</button>}
        <a href={backHref}>{t("presentExit")}</a>
      </div> : item ? <>
        <div className="present-word" data-hidden={hidden}>
          <div className="present-word-head">
            {data?.title && <p className="present-source" lang="vi">{data.title}</p>}
            <h2 lang={hidden ? undefined : "vi"} data-testid="present-term">{hidden ? t("presentHidden") : item.word}</h2>
          </div>
          {(needsPresentationReview(item.reviewStatus) || item.contentSource === "AI_DRAFT" || isMachineTranslatedMeaning(item.meaningEn)) &&
            <details key={item.id} className="present-warnings" open={classroom || follow ? undefined : true}>
              <summary><TriangleAlert size={16} aria-hidden="true" />{t("presentContentNotice")}</summary>
              {needsPresentationReview(item.reviewStatus) && <p><TriangleAlert size={16} aria-hidden="true" />{t("presentNeedsExpertReview")}</p>}
              {item.contentSource === "AI_DRAFT" && !needsPresentationReview(item.reviewStatus) && <p><TriangleAlert size={16} aria-hidden="true" />{t("presentAiSource")}</p>}
              {isMachineTranslatedMeaning(item.meaningEn) && <p><TriangleAlert size={16} aria-hidden="true" />{t("presentMachineEnglish")}</p>}
            </details>}
          {!hidden && english && <EnglishMeaningSection meaning={item.meaningEn} locale="en" labels={{ label: tDict("englishMeaningLabel"), machineTranslated: tDict("machineTranslated"), unavailable: tDict("englishMeaningUnavailable") }} />}
          {!follow && !hidden && item.definition && <p className="present-definition" lang="vi">{item.definition}</p>}
        </div>
        <PresentationMedia key={`${page}:${item.id}`} item={item} override={decodeCaptionChoices(captionChoices)[item.id]} hidden={hidden} follow={follow} classroom={classroom} overlayControls={videoOverlay} />
        {fourChoices && (() => {
          const pool = data?.quizPool ?? data?.items;
          const answers = teacherLive.question ? teacherLive.question.answers.map(answer => ({...item, ...answer})) : !liveEnabled && pool ? quizAnswers(pool, item, quizSeed) : [];
          const correct = teacherLive.question ? {...item, id: answers.find(answer => answer.word === item.word)?.id ?? ''} : item;
          return answers.length === 4 ? <QuizChoices key={item.id} answers={answers} correct={correct} hidden={hidden} /> : <p className="present-quiz-status" role="status">{t(liveEnabled && !teacherLive.synchronized ? 'teacherQuizLoading' : pool ? 'teacherQuizUnavailable' : 'teacherQuizLoading')}</p>;
        })()}
      </> : <div className="present-state"><h2>{t("publicSharedEmptyText")}</h2><a href={backHref}>{t("presentExit")}</a></div>}
    </section>
    <nav className="present-navigation" aria-label={t("presentNavigation")}>
      <div className="present-nav-group present-nav-step">
        <button type="button" aria-label={t("presentPrevious")} title={t("presentPrevious")} disabled={!previous || autoLive || teacherLive.failed} onClick={() => void move(-1)} aria-keyshortcuts="ArrowLeft PageUp"><ChevronLeft size={18} aria-hidden="true" /><span className="present-control-label">{t("presentPrevShort")}</span></button>
        <p className="present-counter" role="status" aria-live="polite" aria-label={item && data ? t("presentPosition", { index: position, total: data.total }) : undefined}>{item && data ? classroom ? `${position}/${data.total}` : t("presentPosition", { index: position, total: data.total }) : ""}</p>
        <button type="button" aria-label={t("presentNext")} title={t("presentNext")} disabled={!next || autoLive || teacherLive.failed} onClick={() => void move(1)} aria-keyshortcuts="ArrowRight PageDown"><span className="present-control-label">{t("presentNextShort")}</span><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      {quiz && (classroom || follow) && <div className="present-nav-group present-nav-reveal">{answerButton}</div>}
      {classroom && <div className="present-nav-group present-nav-actions">
        {shareStudents && data && !problem && <button ref={shareButton} type="button" aria-label={t("teacherStudentCode")} title={t("teacherStudentCode")} onClick={() => setSharing(true)}><QrCode size={18} aria-hidden="true" /><span className="present-control-label">{t("teacherStudentCode")}</span></button>}
        <button ref={settingsButton} type="button" className="present-icon-btn" aria-label={t("presentSettings")} title={t("presentSettings")} aria-expanded={settings} aria-controls="present-settings" aria-keyshortcuts="C" onClick={() => setSettings(true)}><MoreHorizontal size={20} aria-hidden="true" /></button>
        <a className="present-exit" href={backHref} onClick={event => { event.preventDefault(); void Promise.resolve(teacherLive.end()).finally(() => window.location.assign(backHref)); }} aria-label={t("teacherEnd")} title={t("teacherEnd")}><X size={18} aria-hidden="true" /><span className="present-control-label">{t("teacherEnd")}</span></a>
      </div>}
    </nav>
    {follow && <footer className="present-follow-footer">
      {liveSession && kind === 'shared' && <label className="present-switch-row present-follow-auto"><span>{t('presentAutoFollow')}</span><input type="checkbox" role="switch" aria-checked={automatic} checked={automatic} onChange={event => setAutomatic(event.target.checked)} /></label>}
      <p role="status">{t(liveSession && automatic ? liveStatus === 'live' ? 'presentLiveFollowing' : liveStatus === 'ended' ? 'presentLiveEnded' : 'presentLiveManual' : 'presentFollowHint')}</p>
      {!next && item && !busy && <div className="present-follow-links">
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
