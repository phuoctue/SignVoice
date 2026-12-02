"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionSharedHref } from "../../../../../lib/app-routes";
import { ApiError } from "../../../../../lib/app-session";
import { discoveryQuery } from "../../../../../lib/collection-discovery";
import { LearningError } from "../learn-controls";
import { topicColumns } from "../learning-hub";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { decodePublicCollections } from "./collection-data";
import { CollectionSearch } from "./collection-detail";
import { CollectionPhoto } from "./collection-editor";
import "./collection-detail.css";

export function CollectionDiscover() {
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
      <AppHeaderContent
        title="Bộ sưu tập công khai"
        actions={
          <button
            type="button"
            className="app-header-action hub-refresh-mobile"
            aria-label="Làm mới bộ công khai"
            title="Làm mới bộ công khai"
            disabled={busy}
            onClick={reload}
          >
            <MaterialIcon name="refresh" className="size-6" />
          </button>
        }
      />

      <header className="collection-discover-head">
        <div className="collection-discover-title-row">
          <h2>Bộ sưu tập công khai</h2>
          <button
            type="button"
            className="hub-text-button collection-discover-refresh"
            disabled={busy}
            onClick={reload}
            data-testid="collection-discover-refresh"
          >
            <MaterialIcon name="refresh" className="size-5" />
            <span>Làm mới bộ công khai</span>
          </button>
        </div>
        <p>
          Tìm bộ được mọi người chủ động chia sẻ. Phổ biến dựa trên lượt lưu trong 30 ngày qua. Xem trước và lưu một bản riêng để học theo cách của bạn.
        </p>
      </header>

      <CollectionSearch key={restoration} label="Tìm bộ công khai" search={search} change={find} />

      <label className="collection-discover-sort">Sắp xếp
        <select aria-label="Sắp xếp" value={sort} onChange={(event) => navigate({sort: event.target.value})}>
          <option value="newest">Mới nhất</option><option value="popular">Phổ biến</option>
        </select>
      </label>
      <fieldset className="collection-discover-topics" aria-label="Chủ đề">
        <button type="button" className="hub-text-button min-h-11" aria-pressed={!topic} onClick={() => navigate({topic: ""})}>Tất cả chủ đề</button>
        {topics.map((row) => <button key={row.id} type="button" className="hub-text-button min-h-11" aria-pressed={topic === row.id} onClick={() => navigate({topic: row.id})}>{row.name}</button>)}
      </fieldset>
      <section aria-label="Danh sách bộ sưu tập công khai" aria-busy={busy}>
        {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải bộ sưu tập công khai" />}
        {failed && <LearningError message="Chưa tải được bộ sưu tập công khai. Hãy thử lại." retry={reload} />}
        {!busy && !failed && data && data.items.length === 0 && (
          <div className="lib-empty" role="status" data-testid="collection-discover-empty">
            <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
            <h3>{search ? "Chưa tìm thấy bộ phù hợp" : "Chưa có bộ công khai"}</h3>
            <p>
              {search
                ? "Thử tên ngắn hơn hoặc từ khóa khác."
                : "Các bộ được cộng đồng chia sẻ sẽ xuất hiện tại đây. Bạn có thể khám phá từ điển công khai trong lúc chờ bộ mới."}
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
                      <span>{row.total} ký hiệu · {row.saves} lượt lưu</span>
                      {row.description && <span className="collection-discover-desc">{row.description}</span>}
                      <span className="collection-discover-cta">
                        {row.total > 0 ? "Xem trước bộ" : "Đang chờ cập nhật ký hiệu"}
                      </span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" />
                  </AppLink>
                </article>
              ))}
            </div>
            <p className="hub-pagination-total" role="status" aria-live="polite">Đã tải {data.items.length} bộ</p>
            {data.nextCursor && <button type="button" className="hub-text-button min-h-11" disabled={busy || failed} onClick={() => navigate({cursor: data.nextCursor || ""})}>Tải thêm</button>}

          </>
        )}
      </section>
    </div>
  );
}
