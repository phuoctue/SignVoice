"use client";

import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { record } from "../../../../../lib/auth-session";
import { useOnlineRetry } from "../../../../../lib/use-online-retry";
import { LearningError } from "../learn-controls";
import { SignPreview } from "../library-controls";
import { decodeFavoriteEntries, favoritesPageSize, type LibraryEntry, maxFavoritesPages } from "../library";

export default function FavoritesPage() {
  const { request } = useAppAccount();
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [error, setError] = useState("");
  const mutation = useRef<AbortController>(null);
  const search = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: The refresh button starts a new read.
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setFailed(false);
      const result = new Map<string, LibraryEntry>();
      try {
        let page = 0;
        for (; page < maxFavoritesPages; page++) {
          const batch = await request(`/api/v1/favorites?limit=${favoritesPageSize}&skip=${page * favoritesPageSize}`, decodeFavoriteEntries, { signal: controller.signal });
          for (const entry of batch) result.set(entry.id, entry);
          if (batch.length < favoritesPageSize) break;
        }
        const hasMore = page === maxFavoritesPages && (await request(
          `/api/v1/favorites?limit=1&skip=${maxFavoritesPages * favoritesPageSize}`,
          decodeFavoriteEntries, { signal: controller.signal },
        )).length > 0;
        if (!controller.signal.aborted) {
          setEntries([...result.values()]);
          setTruncated(hasMore);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [request, revision]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey ||
        (event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[contenteditable]"))) return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => { window.removeEventListener("keydown", focusSearch); mutation.current?.abort(); };
  }, []);

  async function remove(entry: LibraryEntry) {
    if (mutation.current || loading) return;
    const controller = new AbortController();
    mutation.current = controller;
    setRemoving(entry.id);
    setError("");
    try {
      await request(`/api/v1/favorites/${entry.id}`, record, { method: "DELETE", signal: controller.signal });
      if (!controller.signal.aborted) {
        setEntries((current) => current.filter((item) => item.id !== entry.id));
        search.current?.focus();
      }
    } catch {
      if (!controller.signal.aborted) setError(`Chưa bỏ yêu thích ${entry.word}. Hãy thử lại.`);
    } finally {
      if (!controller.signal.aborted) { mutation.current = null; setRemoving(undefined); }
    }
  }

  const value = query.trim().toLocaleLowerCase("vi");
  const visible = entries.filter((entry) => [entry.word, entry.definition].some((text) => text.toLocaleLowerCase("vi").includes(value)));
  const refresh = () => setRevision((current) => current + 1);
  useOnlineRetry(failed, refresh);
  return <div className="app-library" data-testid="favorite-library">
    <AppHeaderContent title="Ký hiệu yêu thích" />
    <div className="lib-header">
      <div><h2>Ký hiệu yêu thích</h2><p className="lib-subtitle">Các mẫu ký hiệu bạn đã lưu.</p></div>
      <Button variant="ghost" className="lib-text-btn" onClick={refresh} disabled={loading || Boolean(removing)}>
        <MaterialIcon name="refresh" className="size-5" />Làm mới
      </Button>
    </div>
    <search className="hub-search favorites-search">
      <MaterialIcon name="search" className="size-6" />
      <input ref={search} type="search" aria-label="Tìm kiếm ký hiệu" placeholder="Tìm kiếm ký hiệu" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      <kbd aria-label="Phím tắt gạch chéo">/</kbd>
    </search>
    {loading && <div className="lib-progress" role="progressbar" aria-label="Đang tải ký hiệu yêu thích" />}
    {failed && <LearningError message="Chưa tải được ký hiệu yêu thích. Hãy thử lại." retry={refresh} />}
    {error && <p className="hub-error" role="alert">{error}</p>}
    <p className="favorites-count" aria-live="polite">
      {truncated && `Đang hiển thị ${entries.length} mục đầu. `}
      {(value || !truncated) && `${visible.length ? `1–${visible.length} / ` : ""}${visible.length} ký hiệu${value ? " phù hợp" : ""}`}
    </p>
    {!loading && !failed && !visible.length && <div className="lib-empty" role="status">
      <MaterialIcon name={value ? "search" : "favorite_border"} className="size-[58px]" />
      <h2>{value ? "Không tìm thấy ký hiệu" : "Chưa có ký hiệu yêu thích"}</h2>
      <p>{value ? "Thử tên hoặc nghĩa của ký hiệu." : "Chạm vào biểu tượng trái tim trong từ điển để lưu ký hiệu bạn thích."}</p>
    </div>}
    <div className="lib-grid" aria-busy={loading}>
      {visible.map((entry) => <article key={entry.id} className="lib-card">
        <SignPreview entry={entry} />
        <div className="lib-card-body">
          <AppLink href={`/app/tu-dien/${entry.id}`} className="lib-card-link">
            <div className="lib-card-word">{entry.word}</div><div className="lib-card-topic">{entry.categoryName}</div>
          </AppLink>
          <button type="button" className="lib-fav-btn" aria-label={`Bỏ yêu thích ${entry.word}`} aria-pressed="true"
            disabled={loading || Boolean(removing)} onClick={() => void remove(entry)}>
            <MaterialIcon name="favorite" className="size-6" />
          </button>
        </div>
      </article>)}
    </div>
  </div>;
}
