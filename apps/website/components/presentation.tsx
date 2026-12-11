"use client";

import { ArrowLeft, ArrowRight, BookOpen, Copy, Eye, GraduationCap, Maximize, Moon, Sun, TriangleAlert, X } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n/client";
import { localePath } from "../lib/i18n/types";
import { watchPresentation, slideTarget, type PresentationLoader, type PresentationResult, type PresentationSource, type PresentationWord } from "../lib/presentation-data";
import { EnglishMeaningSection, isMachineTranslatedMeaning, VslDisclaimer } from "./ui/dictionary-meaning";
import "./presentation.css";

function PresentationMedia({ item, hidden }: { item: PresentationWord; hidden: boolean }) {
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
      <video key={attempt} ref={video} src={item.videoPath} poster={hidden ? undefined : item.posterPath}
        controls loop muted playsInline autoPlay={reduceMotion === false} preload="metadata"
        aria-label={t("presentVideo")} aria-describedby="present-caption" onError={() => setFailed(true)} />
    </> : <div className="present-media-fallback">
      {!hidden && (item.posterPath || item.imagePaths[0]) &&
        // biome-ignore lint/performance/noImgElement: Validated same-origin managed media.
        <img src={item.posterPath || item.imagePaths[0]} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
      <p role={failed ? "alert" : undefined}>{t(failed ? "presentMediaFailed" : "presentNoVideo")}</p>
      {failed && <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>{t("retry")}</button>}
    </div>}
    <figcaption id="present-caption" lang={hidden ? undefined : "vi"}>{caption}</figcaption>
    {reduceMotion && item.videoPath && <p className="present-motion-note">{t("presentMotionNote")}</p>}
  </figure>;
}

export function Presentation({ source, backHref, href, loadPage, ownerSharing }: {
  source: PresentationSource; backHref: string; href: string; loadPage?: PresentationLoader;
  ownerSharing?: { shareCode?: string; open: () => void };
}) {
  const t = useT("appDictionary");
  const tDict = useT("dictionary");
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [cursor, setCursor] = useState({ page: 1, index: 0 });
  const [result, setResult] = useState<PresentationResult>();
  const [busy, setBusy] = useState(true);
  const [stale, setStale] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [english, setEnglish] = useState(false);
  const [message, setMessage] = useState("");
  const [dark, setDark] = useState(false);
  const [classroom, setClassroom] = useState(source.kind === "owner");
  const [largeText, setLargeText] = useState(source.kind === "owner");
  const [highContrast, setHighContrast] = useState(source.kind === "owner");
  const [shareLink, setShareLink] = useState(backHref);
  const { page, index } = cursor;
  const { kind, id } = source;
  const shareCode = kind === "owner" ? ownerSharing?.shareCode : kind === "shared" ? id : undefined;
  const studentHref = kind === "owner" && shareCode ? localePath(`/bo-suu-tap/chia-se/${shareCode}`, locale) : backHref;

  useEffect(() => {
    heading.current?.focus();
    setDark(document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches));
  }, []);

  useEffect(() => { setShareLink(new URL(studentHref, window.location.origin).href); }, [studentHref]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry explicitly restarts the same page request.
  useEffect(() => {
    setBusy(true);
    setStale(false);
    const watcher = watchPresentation({ kind, id }, page, (value, stale) => {
      setResult(value);
      setStale(stale);
      setBusy(false);
      if (value.data && page > value.data.pages) setCursor({ page: value.data.pages, index: 0 });
    }, loadPage);
    // Retain only the current in-memory page on transient failures; 404 clears it.
    const refresh = () => { if (!document.hidden) void watcher.refresh(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => { watcher.stop(); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [kind, id, page, attempt, loadPage]);

  const data = result?.data;
  const currentIndex = data ? index < 0 ? data.items.length - 1 : Math.min(index, data.items.length - 1) : 0;
  const item = !busy ? data?.items[currentIndex] : undefined;
  const previous = !busy && Boolean(data && (page > 1 || currentIndex > 0));
  const next = !busy && Boolean(data && (page < data.pages || currentIndex + 1 < data.items.length));
  const move = useCallback((direction: number) => {
    if (busy || !data) return;
    const target = slideTarget(page, currentIndex, data.items.length, data.pages, direction);
    if (target.page !== page) { setBusy(true); setResult(undefined); }
    setCursor(target);
    setMessage("");
  }, [busy, data, page, currentIndex]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, video, [contenteditable=true]")) return;
      if (["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].includes(event.key)) {
        event.preventDefault(); move(event.key === "ArrowRight" || event.key === "PageDown" ? 1 : -1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [move]);

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch { setMessage(t("presentFullscreenFailed")); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(studentHref, window.location.origin).href); setMessage(t("linkCopied")); }
    catch { setMessage(t("copyFailed")); }
  }
  async function openOwnerSharing() {
    try {
      // The existing share dialog is portaled outside the full-screen element.
      if (document.fullscreenElement) await document.exitFullscreen();
      ownerSharing?.open();
    } catch { setMessage(t("presentFullscreenFailed")); }
  }
  function theme() {
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    setDark(!dark);
  }
  const problem = result?.problem;
  const sharePanel = <section className="present-share" aria-label={t("presentStudentLink")}>
    <div><h2>{t("presentStudentLink")}</h2><p>{t(kind === "owner" && !shareCode ? "presentOwnerShareHint" : shareCode ? "presentSharedLinkHint" : "presentTopicLinkHint")}</p></div>
    {kind === "owner" && !shareCode ? <button type="button" onClick={() => void openOwnerSharing()}>{t("enableSharing")}</button> : <>
      {shareCode && <div className="present-share-code"><span>{t("presentCollectionCode")}</span><code>{shareCode}</code></div>}
      <a href={studentHref}>{shareLink}</a>
      <button type="button" onClick={() => void copy()}><Copy size={18} aria-hidden="true" />{t("copyLink")}</button>
    </>}
  </section>;
  return <main ref={root} className="presentation" data-testid="presentation" data-classroom={classroom} data-large-text={largeText} data-high-contrast={highContrast}>
    <header className="present-toolbar">
      <a className="present-exit" href={backHref}><X size={20} aria-hidden="true" />{t("presentExit")}</a>
      <h1 ref={heading} tabIndex={-1}>{t("presentTitle")}</h1>
      <div className="present-tools">
        <a href={localePath(href, locale === "en" ? "vi" : "en")} lang={locale === "en" ? "vi" : "en"}>{t("presentLocale")}</a>
        <button type="button" onClick={theme} aria-label={t("presentTheme")}>{dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}</button>
        <button type="button" onClick={() => void fullscreen()}><Maximize size={18} aria-hidden="true" />{t("presentFullscreen")}</button>
      </div>
    </header>
    <div className="present-options">
      <button type="button" data-answers-hidden={hidden} onClick={() => setHidden(value => !value)}><Eye size={18} aria-hidden="true" />{t(hidden ? "presentShow" : "presentHide")}</button>
      <label><input type="checkbox" checked={english} onChange={event => setEnglish(event.target.checked)} />{t("presentEnglish")}</label>
      <button type="button" aria-pressed={classroom} onClick={() => {
        setClassroom(!classroom); setLargeText(!classroom); setHighContrast(!classroom);
      }}><GraduationCap size={20} aria-hidden="true" />{t("presentClassroom")}</button>
      <span>{t("presentReadOnly")}</span>
      {stale && <span role="status">{t("presentStale")}</span>}
    </div>
    {classroom && <>
      <fieldset className="present-classroom-options">
        <legend>{t("presentClassroomSettings")}</legend>
        <label><input type="checkbox" checked={largeText} onChange={event => setLargeText(event.target.checked)} />{t("presentLargeText")}</label>
        <label><input type="checkbox" checked={highContrast} onChange={event => setHighContrast(event.target.checked)} />{t("presentHighContrast")}</label>
        <p>{t("presentClassroomHint")}</p>
      </fieldset>
      {data && !problem && sharePanel}
    </>}
    {(locale === "en" || english) && <VslDisclaimer locale={locale === "en" ? "en" : "vi"} />}
    <section className="present-stage" aria-busy={busy}>
      {busy ? <p role="status">{t("publicSharedLoading")}</p> : problem ? <div className="present-state" role="alert">
        <h2>{t(problem === "gone" ? "publicSharedProblemGone" : problem === "busy" ? "publicSharedProblemBusy" : "publicSharedProblemFailed")}</h2>
        {problem !== "gone" && <button type="button" onClick={() => setAttempt(value => value + 1)}>{t("retry")}</button>}
        <a href={backHref}>{t("presentExit")}</a>
      </div> : item ? <>
        <div className="present-word">
          <p className="present-source" lang="vi">{data?.title}</p>
          {(item.reviewStatus === "NEEDS_EXPERT_REVIEW" || item.contentSource === "AI_DRAFT" || isMachineTranslatedMeaning(item.meaningEn)) &&
            <aside className="present-warnings" aria-label={t("presentContentNotice")}>
              {item.reviewStatus === "NEEDS_EXPERT_REVIEW" && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentNeedsExpertReview")}</p>}
              {item.contentSource === "AI_DRAFT" && item.reviewStatus !== "NEEDS_EXPERT_REVIEW" && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentAiSource")}</p>}
              {isMachineTranslatedMeaning(item.meaningEn) && <p><TriangleAlert size={18} aria-hidden="true" />{t("presentMachineEnglish")}</p>}
            </aside>}
          <h2 lang={hidden ? undefined : "vi"} data-testid="present-term">{hidden ? t("presentHidden") : item.word}</h2>
          {!hidden && english && <EnglishMeaningSection meaning={item.meaningEn} locale="en" labels={{ label: tDict("englishMeaningLabel"), machineTranslated: tDict("machineTranslated"), unavailable: tDict("englishMeaningUnavailable") }} />}
          {!hidden && item.definition && <p lang="vi">{item.definition}</p>}
          {hidden && <p>{t("presentHiddenNote")}</p>}
        </div>
        <PresentationMedia key={`${page}:${item.id}`} item={item} hidden={hidden} />
      </> : <div className="present-state"><h2>{t("publicSharedEmptyText")}</h2><a href={backHref}>{t("presentExit")}</a></div>}
    </section>
    <nav className="present-navigation" aria-label={t("presentNavigation")}>
      <button type="button" disabled={!previous} onClick={() => move(-1)} aria-keyshortcuts="ArrowLeft PageUp"><ArrowLeft aria-hidden="true" />{t("presentPrevious")}</button>
      <p role="status" aria-live="polite">{item && data ? t("presentPosition", { page, pages: data.pages, index: currentIndex + 1, count: data.items.length, total: data.total }) : ""}</p>
      <button type="button" disabled={!next} onClick={() => move(1)} aria-keyshortcuts="ArrowRight PageDown">{t("presentNext")}<ArrowRight aria-hidden="true" /></button>
    </nav>
    <footer className="present-footer">
      {kind === "owner" && <p>{t("presentOwnerPrivacy")}</p>}
      <p>{t("presentKeys")}</p>
      <a className="present-guide-link" href={localePath("/huong-dan-giao-vien", locale)}><BookOpen size={18} aria-hidden="true" />{t("teacherGuideTitle")}</a>
      {!classroom && <details><summary>{t("presentShare")}</summary>{sharePanel}</details>}
      <p role="status">{message}</p>
    </footer>
  </main>;
}
