"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { CollectionTeachingRequest } from "../../../../../components/collection-teaching";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionSharedHref } from "../../../../../lib/app-routes";
import { ApiError } from "../../../../../lib/app-session";
import { discoveryQuery } from "../../../../../lib/collection-discovery";
import { useT } from "../../../../../lib/i18n/client";
import { LearningError } from "../learn-controls";
import { topicColumns } from "../learning-hub";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { decodePublicCollections } from "./collection-data";
import { CollectionSearch } from "./collection-detail";
import { CollectionPhoto } from "./collection-editor";
import "./collection-detail.css";

export function CollectionDiscover() {
  const t = useT("appDictionary");
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [topic, setTopic] = useState("");
  const [cursor, setCursor] = useState("");
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(0);
  const [restoration, setRestoration] = useState(0);
  const [data, setData] = useState<ReturnType<typeof decodePublicCollections>>();
  const [topics, setTopics] = useState<NonNullable<ReturnType<typeof decodePublicCollections>>["topics"]>([]);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function restore() {
      const query = discoveryQuery(new URLSearchParams(window.location.search));
      setSearch(query.search); setSort(query.sort); setTopic(query.topic); setCursor(query.cursor);
      setRestoration((value) => value + 1);
      setData(undefined); setReady(true); setRevision((value) => value + 1);
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (!ready) return;
    void revision; // A refresh repeats the current query.
    const params = new URLSearchParams({ search, sort, limit: "10" });
    if (topic) params.set("topic", topic);
    if (cursor) params.set("cursor", cursor);
    const url = new URL(window.location.href);
    for (const key of ["search", "sort", "topic", "cursor"]) {
      const value = params.get(key);
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    }
    url.searchParams.delete("page");
    window.history.replaceState(window.history.state, "", url);
    const controller = new AbortController();
    setBusy(true); setFailed(false);
    void request(`/api/v1/shared-collections?${params}`, decodePublicCollections, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        setTopics(value.topics);
        setData((previous) => cursor && previous ? { ...value, items: [...previous.items, ...value.items.filter((row) => !previous.items.some((item) => item.id === row.id))] } : value);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (cursor && error instanceof ApiError && error.code === "INVALID_DISCOVERY_CURSOR") {
          setCursor(""); setData(undefined);
        } else setFailed(true);
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [search, sort, topic, cursor, ready, revision, request]);
  function reset() { setCursor(""); setData(undefined); setRevision((value) => value + 1); }
  function reload() { reset(); }
  function navigate(changes: Partial<{search: string; sort: string; topic: string; cursor: string}>) {
    // A pending search must merge with filters selected since its timer started.
    const next = discoveryQuery(new URLSearchParams(window.location.search), {cursor: "", ...changes});
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(next)) {
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    }
    url.searchParams.delete("page");
    if (url.href !== window.location.href) window.history.pushState(window.history.state, "", url);
    if (!next.cursor) reset();
    setSearch(next.search); setSort(next.sort); setTopic(next.topic); setCursor(next.cursor);
  }
  function find(value: string) { if (value !== discoveryQuery(new URLSearchParams(window.location.search)).search) navigate({search: value}); }

  return (
    <div className="app-learning-hub collection-discover" data-testid="collection-discover" aria-busy={busy}>
      <AppHeaderContent title={t("publicCollectionsTitle")} />

      <header className="collection-discover-head">
        <div className="collection-discover-title-row">
          <h2>{t("publicCollectionsTitle")}</h2>
          <button
            type="button"
            className="collection-discover-refresh"
            disabled={busy}
            onClick={reload}
            aria-label={t("refreshPublicCollections")}
            title={t("refreshPublicCollections")}
            data-testid="collection-discover-refresh"
          >
            <MaterialIcon name="refresh" className="size-5" />
          </button>
        </div>
      </header>

      <CollectionSearch key={restoration} label={t("searchPublicCollectionsLabel")} search={search} change={find} />

      <fieldset className="collection-discover-sort" aria-label={t("sortLabel")} data-testid="collection-discover-sort">
        {(["newest", "popular"] as const).map((option) => (
          <button
            key={option}
            type="button"
            className="collection-sort-btn"
            aria-pressed={sort === option}
            onClick={() => { if (option !== sort) navigate({ sort: option }); }}
          >
            {t(option === "newest" ? "sortNewest" : "sortPopular")}
          </button>
        ))}
      </fieldset>
      <fieldset className="collection-discover-topics" aria-label={t("topicLabel")}>
        <button type="button" className="hub-text-button min-h-12" aria-pressed={!topic} onClick={() => navigate({topic: ""})}>{t("allTopics")}</button>
        {topics.map((row) => <button key={row.id} type="button" className="hub-text-button min-h-12" lang="vi" aria-pressed={topic === row.id} onClick={() => navigate({topic: row.id})}>{row.name}</button>)}
      </fieldset>
      <section aria-label={t("publicCollectionsRegionAria")} aria-busy={busy}>
        {busy && <div className="lib-progress" role="progressbar" aria-label={t("loadingPublicCollectionsAria")} />}
        {failed && <LearningError message={t("publicCollectionsLoadFailed")} retry={reload} />}
        {!busy && !failed && data && data.items.length === 0 && (
          <div className="lib-empty" role="status" data-testid="collection-discover-empty">
            <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
            <h3>{search ? t("collectionsSearchEmptyTitle") : t("publicCollectionsEmptyTitle")}</h3>
            <p>
              {search
                ? t("collectionsSearchEmptyHint")
                : t("publicCollectionsEmptyHint")}
            </p>
          </div>
        )}
        {data && data.items.length > 0 && (
          <>
            <div
              className="hub-grid collection-grid"
              data-columns={topicColumns(data.items.length)}
              data-testid="collection-discover-grid"
            >
              {data.items.map((row) => (
                <article className="collection-card" key={row.id} data-testid={`discover-card-${row.id}`}>
                  <AppLink href={collectionSharedHref(row.shareCode)}>
                    <CollectionPhoto key={row.thumbnail} avatar={row.avatar} thumbnail={row.thumbnail} />
                    <span className="collection-info">
                      <strong>{row.name}</strong>
                      <span>{t("publicCollectionStats", { total: row.total, saves: row.saves })}</span>
                      {row.description && <span className="collection-discover-desc">{row.description}</span>}
                      {row.total === 0 && (
                        <span className="collection-discover-cta">{t("waitingForSigns")}</span>
                      )}
                    </span>
                    <ChevronRight size={20} aria-hidden="true" />
                  </AppLink>
                  <CollectionTeachingRequest code={row.shareCode} />
                </article>
              ))}
            </div>
            <p className="hub-pagination-total" role="status" aria-live="polite">{t("loadedCollectionsCount", { count: data.items.length })}</p>
            {data.nextCursor && <button type="button" className="hub-text-button min-h-11" disabled={busy || failed} onClick={() => navigate({cursor: data.nextCursor || ""})}>{t("loadMore")}</button>}

          </>
        )}
      </section>
    </div>
  );
}
