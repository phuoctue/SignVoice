"use client";

import { useLocale } from "next-intl";
import {BookOpen, Play, X, MoreHorizontal, Search} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EnglishMeaningSection,
  isMachineTranslatedMeaning,
  VslDisclaimer,
} from "../../../../components/ui/dictionary-meaning";
import { SignVideo } from "../../../../components/ui/sign-video";
import {PublicTeachingEntry} from '../../../../components/public-teaching-entry';
import { useT } from "../../../../lib/i18n/client";
import { localePath } from "../../../../lib/i18n/types";
import { createPresentationCache } from "../../../../lib/presentation-data";
import { readSharedCollection, type SharedCollectionData, type SharedProblem, type SharedResult } from "./shared-data";

const problemKeys: Record<SharedProblem, { key: "publicSharedProblemGone" | "publicSharedProblemBusy" | "publicSharedProblemFailed"; retry: boolean }> = {
  gone: { key: "publicSharedProblemGone", retry: false },
  busy: { key: "publicSharedProblemBusy", retry: true },
  failed: { key: "publicSharedProblemFailed", retry: true },
};

/** The page CSP allows self-hosted image URLs only, so the validated inline raster is drawn instead of linked. */
function Avatar({ source, label }: { source: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<string>();
  useEffect(() => {
    let active = true;
    const [header, base64] = source.split(",");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    void createImageBitmap(new Blob([bytes], { type: header.slice(5, -7) })).then((image) => {
      const context = canvas.current?.getContext("2d");
      if (active && context) {
        const scale = Math.min(128 / image.width, 128 / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.clearRect(0, 0, 128, 128);
        context.drawImage(image, (128 - width) / 2, (128 - height) / 2, width, height);
        setPainted(source);
      }
      image.close();
    }).catch(() => {});
    return () => { active = false; };
  }, [source]);
  return <canvas ref={canvas} className="shared-avatar" width={128} height={128} role="img" aria-label={label} hidden={painted !== source} />;
}

function Word({ item }: { item: SharedCollectionData["items"][number] }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const tDict = useT("dictionary");
  const tc = useT('teacher');
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {if (open) dialog.current?.showModal(); else dialog.current?.close();}, [open]);
  const cover = item.posterPath ?? item.imagePaths[0];
  const meaningText = item.meaningEn?.text.trim();
  const meaningLabels = {
    label: tDict("englishMeaningLabel"),
    machineTranslated: tDict("machineTranslated"),
    unavailable: tDict("englishMeaningUnavailable"),
  };
  return <li>
    <article className="shared-word">
      <button type="button" className="shared-word-cover" aria-label={tc('viewVideo', {word: item.word})} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {cover
          // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
          ? <img src={cover} alt="" width={72} height={54} loading="lazy" decoding="async" />
          : <span className="shared-word-blank" aria-hidden="true"><BookOpen size={48} /></span>}
        <span className="shared-play"><Play size={22} aria-hidden="true" /></span>
        <span className="shared-word-name">
          <span lang="vi">{item.word}</span>
          {locale === "en" && meaningText && (
            <small className="shared-word-meaning-en" lang="en">
              {meaningText}
              {isMachineTranslatedMeaning(item.meaningEn) && ` · ${tDict("machineTranslated")}`}
            </small>
          )}
        </span>
      </button>
      <dialog ref={dialog} className="shared-video-dialog" aria-label={tc('viewVideo', {word: item.word})} onClose={() => setOpen(false)}>
      <button type="button" className="button secondary shared-video-close" onClick={() => setOpen(false)} aria-label={tc('closeVideo')}><X size={20} aria-hidden="true" />{tc('closeVideo')}</button>
      {open && <div className="shared-word-body">
        <h2 lang="vi">{item.word}</h2>
        {item.videoPath && <SignVideo src={item.videoPath} poster={item.posterPath} label={t("publicSharedVideoAria", { word: item.word })} />}
        {item.imagePaths.length > 0 && <div className="sign-gallery">{item.imagePaths.map((src, index) =>
          // biome-ignore lint/performance/noImgElement: Managed media is served and cached by Express.
          <img key={src} src={src} alt={t("publicSharedImageAlt", { index: index + 1, word: item.word })} loading="lazy" />)}</div>}
        {locale === "en" && <EnglishMeaningSection meaning={item.meaningEn} locale="en" labels={meaningLabels} />}
        {item.definition && <><h3>{t("publicSharedMeaningHeading")}</h3><p lang="vi">{item.definition}</p></>}
        {locale === "vi" && <EnglishMeaningSection meaning={item.meaningEn} locale="vi" labels={meaningLabels} />}
        {item.usageExample && <><h3>{t("publicSharedExampleHeading")}</h3><p lang="vi">{item.usageExample}</p></>}
        <a href={localePath(`/tu-dien/${item.id}`, locale)}>{t("viewInDictionary")}</a>
      </div>}
      </dialog>
    </article>
  </li>;
}

export function SharedCollection({ code, login }: { code: string; login: string }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const tc = useT('teacher');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(''), [query, setQuery] = useState('');
  const [result, setResult] = useState<SharedResult>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(true);
  const cache = useMemo(() => createPresentationCache<SharedResult>((page, signal) => readSharedCollection(code, page, signal, search)), [code, search]);
  const refresh = useRef<() => void>(() => {});
  const moved = useRef(false);
  const list = useRef<HTMLHeadingElement>(null);
  const data = result?.data;

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let lastRead = 0;
    const read = async (revalidate: boolean) => {
      if (pending || (revalidate && Date.now() - lastRead < 5_000)) return;
      pending = true;
      setBusy(!cache.peek(page));
      const value = await (revalidate ? cache.refresh(page, controller.signal) : cache.read(page, controller.signal));
      pending = false;
      if (controller.signal.aborted) return;
      lastRead = Date.now();
      const transient = value.problem === "busy" || value.problem === "failed";
      setStale(transient);
      setResult(previous => transient && previous?.data ? previous : value);
      setBusy(false);
    };
    refresh.current = () => { void read(true); };
    void read(false);
    let hiddenAt: number | undefined = document.hidden ? Date.now() : undefined;
    const visibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else {
        if (hiddenAt !== undefined && Date.now() - hiddenAt >= 300_000) void read(true);
        hiddenAt = undefined;
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => { controller.abort(); document.removeEventListener("visibilitychange", visibility); };
  }, [cache, page]);

  useEffect(() => {
    if (!data) return;
    // Words removed from the library can leave the requested page past the end.
    if (page > data.pages) setPage(data.pages);
    else if (moved.current) {
      moved.current = false;
      list.current?.focus();
    }
  }, [data, page]);

  function move(next: number) {
    moved.current = true;
    setPage(next);
  }

  const problem = !busy && result?.problem ? problemKeys[result.problem] : undefined;
  return <div aria-busy={busy}>
    <section className="shared-intro">
      {data?.collection.avatar ? <Avatar source={data.collection.avatar} label={t("collectionAvatarAlt", { name: data.collection.name })} /> : <span className="shared-avatar shared-avatar-fallback" aria-hidden="true"><BookOpen size={42} /></span>}
      <div className="shared-intro-copy">
        <h1>{data?.collection.name ?? t("publicSharedHeadingFallback")}</h1>
        {data && <p className="shared-owner">{tc('ownerBy', {name: data.collection.ownerName})}</p>}
        {data?.collection.description && <p className="shared-description">{data.collection.description}</p>}
        <p role="status" className="shared-count">{busy ? t("publicSharedLoading") : data ? t("publicSignCount", { count: data.collection.total }) : ""}</p>
        {data && <div className="shared-permission-badges">{data.collection.allowSaveForLearning && <span>{tc('badgeLearn')}</span>}{data.collection.allowTeaching && <span>{tc('badgeTeach')}</span>}{!data.collection.allowSaveForLearning && !data.collection.allowTeaching && <span>{tc('badgeView')}</span>}</div>}
        {data && <div className="shared-actions">
          <PublicTeachingEntry code={code} />
          {data.total > 0 && <a className="button secondary" href={localePath(`/bo-suu-tap/chia-se/${code}?follow=1&sign=1`, locale)}>{t("presentFollow")}</a>}
          {data.total > 0 && <a className="button primary" href={login} data-testid="shared-public-login">{t("signInToSaveCopy")}</a>}
          <details className="shared-secondary-menu"><summary aria-label={t('reportCollection')}><MoreHorizontal size={24} aria-hidden="true" /></summary><a className="shared-report" href={login}>{t("signInToReportCollection")}</a></details>
        </div>}
        <p className="shared-note">{tc('savedCopyHelp')}</p>
        {data && <button type="button" className="button secondary" disabled={busy} onClick={() => refresh.current()}>{t("presentRefresh")}</button>}
      </div>
    </section>
    {data && <search><form className="shared-search" onSubmit={event => {event.preventDefault(); setPage(1); setSearch(query.trim());}}><label htmlFor="shared-collection-search">{t('searchInCollectionLabel')}</label><div><input id="shared-collection-search" type="search" maxLength={80} value={query} onChange={event => setQuery(event.currentTarget.value)} /><button type="submit" className="button secondary" aria-label={t('searchSubmitAria')}><Search size={20} aria-hidden="true" /></button></div></form></search>}

    {locale === "en" && data && data.items.length > 0 && (
      <div className="shared-vsl-wrap">
        <VslDisclaimer locale="en" />
      </div>
    )}

    {problem && <div className="notice shared-problem">
      <p role="alert">{t(problem.key)}</p>
      {problem.retry
        ? <button type="button" className="button secondary" onClick={() => refresh.current()}>{t("retry")}</button>
        : <a href={localePath("/tu-dien", locale)}>{t("openSignDictionary")}</a>}
    </div>}
    {stale && data && <p role="status" className="notice">{t("presentSharedStale")}</p>}

    {data && (data.items.length === 0
      ? <div className="notice shared-problem" data-testid="shared-public-empty"><p>{t("publicSharedEmptyText")}</p></div>
      : <>
        <h2 ref={list} tabIndex={-1} className="shared-list-title">{t("signsInCollectionHeading")}</h2>
        <ul className="shared-words" data-testid="shared-public-words">{data.items.map((item) => <Word key={item.id} item={item} />)}</ul>
        {data.pages > 1 && <nav className="pagination" aria-label={t("publicSharedPaginationAria")}>
          <p>{t("publicSharedPageLabel", { page: data.page, pages: data.pages })}</p>
          <button type="button" className="button secondary" disabled={busy || page <= 1} onClick={() => move(page - 1)}>{t("previousPage")}</button>
          <button type="button" className="button secondary" disabled={busy || page >= data.pages} onClick={() => move(page + 1)}>{t("nextPage")}</button>
        </nav>}
      </>)}
  </div>;
}
