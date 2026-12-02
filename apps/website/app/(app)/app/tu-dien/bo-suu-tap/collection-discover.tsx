"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionSharedHref } from "../../../../../lib/app-routes";
import { LearningError, LearningPager } from "../learn-controls";
import { topicColumns } from "../learning-hub";
import { useLearningPage } from "../use-learning-page";
import { decodePublicCollections } from "./collection-data";
import { CollectionSearch } from "./collection-detail";
import { CollectionPhoto } from "./collection-editor";
import "./collection-detail.css";

export function CollectionDiscover() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), search });
  const { data, busy, failed, reload } = useLearningPage(
    `/api/v1/shared-collections?${params}`,
    decodePublicCollections,
  );

  useEffect(() => {
    if (data && page > data.pages) setPage(data.pages);
  }, [data, page]);

  function find(value: string) {
    if (value === search && page === 1) reload();
    setPage(1);
    setSearch(value);
  }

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
          Tìm bộ được mọi người chủ động chia sẻ, mới đăng trước. Xem trước và lưu một bản riêng để học theo cách của bạn.
        </p>
      </header>

      <CollectionSearch label="Tìm bộ công khai" search={search} change={find} />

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
        {!busy && data && data.items.length > 0 && (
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
                      <span>{row.total} ký hiệu</span>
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
            <LearningPager page={data.page} pages={data.pages} busy={busy} change={setPage}>
              <p className="hub-pagination-total">
                {data.total} mục · Trang {data.page}/{data.pages}
              </p>
            </LearningPager>
          </>
        )}
      </section>
    </div>
  );
}
