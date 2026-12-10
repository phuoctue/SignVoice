"use client";

import { ChevronRight, ClipboardPaste, Eye, Globe, Link2, Plus, X } from "lucide-react";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionDiscoverPath, collectionHref, collectionSharedHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { LearningError, LearningPager, LearningRefresh, LearningTabs } from "../learn-controls";
import { topicColumns, topicSearch } from "../learning-hub";
import { ModalDialog } from "../library-controls";
import { ListSkeleton } from "../list-skeleton";
import { useLearningPage } from "../use-learning-page";
import { decodeCollections, sharedCode } from "./collection-data";
import { CollectionEditor, CollectionPhoto } from "./collection-editor";
import { markCollectionPicker } from "./collection-return";
import "./collection-detail.css";

const collectionsApi = "/api/v1/sign-collections";

function ShareCodeDialog({ close, openShared }: { close: () => void; openShared: (code: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pasting, setPasting] = useState(false);

  async function pasteFromClipboard() {
    if (pasting) return;
    setPasting(true);
    setError("");
    try {
      const copied = (await navigator.clipboard.readText()).trim();
      if (!copied) {
        setError("Chưa có mã hoặc liên kết trong bộ nhớ sao chép.");
      } else if (copied.length > 4096) {
        setError("Nội dung quá dài. Hãy sao chép riêng liên kết của bộ.");
      } else {
        setValue(copied);
        if (!sharedCode(copied)) {
          setError("Dùng liên kết bộ sưu tập hoặc mã chia sẻ gồm 32 ký tự.");
        }
      }
    } catch {
      setError("Không đọc được bộ nhớ sao chép. Nhấn giữ trong ô để dán.");
    } finally {
      setPasting(false);
    }
  }

  return <ModalDialog open onClose={close} ariaLabel="Nhận bộ sưu tập" testId="share-code-dialog" panelClassName="learn-goal-form collection-editor">
    <div className="collection-dialog-head">
      <h2>Nhận bộ sưu tập</h2>
      <Button variant="ghost" size="icon" type="button" className="collection-dialog-close" aria-label="Đóng hộp nhận bộ" title="Đóng hộp nhận bộ" onClick={close}>
        <X size={20} aria-hidden="true" />
      </Button>
    </div>
    <p>Dán liên kết hoặc mã bạn nhận để xem trước bộ của người khác.</p>
    <form onSubmit={(event) => {
      event.preventDefault();
      const code = sharedCode(value);
      if (code) openShared(code);
      else setError("Dùng liên kết bộ sưu tập hoặc mã chia sẻ gồm 32 ký tự.");
    }}>
      <label className="collection-outlined-field">
        <span className="collection-field-label">Liên kết hoặc mã chia sẻ</span>
        <textarea value={value} rows={2} maxLength={4096} placeholder="Dán vào đây" disabled={pasting}
          data-testid="share-code-input"
          onChange={(event) => { setValue(event.currentTarget.value); setError(""); }} />
      </label>
      {error && <p className="hub-error" role="alert" data-testid="share-code-error">{error}</p>}
      <div className="collection-share-code-actions">
        <Button variant="outline" type="button" disabled={pasting} onClick={() => void pasteFromClipboard()}>
          <ClipboardPaste size={18} aria-hidden="true" />{pasting ? "Đang dán…" : "Dán từ bộ nhớ"}
        </Button>
        <Button type="submit" disabled={!value.trim() || pasting} data-testid="share-code-submit">
          <Eye size={18} aria-hidden="true" />Xem trước bộ sưu tập
        </Button>
        <Button variant="outline" asChild>
          <AppLink href={collectionDiscoverPath}><Globe size={18} aria-hidden="true" />Khám phá bộ công khai</AppLink>
        </Button>
      </div>
    </form>
  </ModalDialog>;
}

export function CollectionList({ entryId }: { entryId?: string }) {
  const router = useRouter();
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(false);
  const [hasCode, setHasCode] = useState(false);
  const [saving, setSaving] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const operation = useRef<AbortController>(null);
  const debounce = useRef<number>(undefined);
  const params = new URLSearchParams({ page: String(page), search: query });
  const { data, busy, failed, reload } = useLearningPage(`${collectionsApi}?${params}`, decodeCollections);
  const detail = `/app/tu-dien/${entryId}`;

  useEffect(() => () => {
    operation.current?.abort();
    window.clearTimeout(debounce.current);
  }, []);
  useEffect(() => { if (entryId) markCollectionPicker(entryId); }, [entryId]);
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);

  function find(value: string, submit = false) {
    window.clearTimeout(debounce.current);
    const next = topicSearch(value);
    if (submit && page === 1 && query === next) reload();
    setQuery(next);
    setPage(1);
  }

  async function addEntry(id: string) {
    if (!entryId || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setSaving(id);
    setSaveError(undefined);
    try {
      await request(`${collectionsApi}/${id}/entries`, record, {
        method: "POST", body: { entryIds: [entryId] }, signal: controller.signal,
      });
    } catch {
      if (!controller.signal.aborted) {
        setSaveError(id);
        notify.error("Chưa thêm được ký hiệu. Hãy thử lại.");
      }
      return;
    } finally {
      if (!controller.signal.aborted) {
        operation.current = null;
        setSaving(undefined);
      }
    }
    if (!controller.signal.aborted) {
      notify.success("Đã thêm ký hiệu vào bộ sưu tập.");
      if (window.history.state?.signVoiceCollectionOrigin === entryId) router.back();
      else router.replace(detail);
    }
  }

  return <div className="app-learning-hub collection-list" data-testid={entryId ? "collection-save" : "collection-list"}>
    <LearningRefresh title={entryId ? "Thêm vào bộ" : "Bộ sưu tập"} refresh={reload} busy={busy || Boolean(saving)} />
    {!entryId && <LearningTabs selected={2} />}
    <header className="collection-heading">
      <h2>{entryId ? "Chọn bộ để lưu ký hiệu" : "Bộ sưu tập ký hiệu"}</h2>
      <p>{entryId ? "Chọn một bộ có sẵn hoặc tạo bộ mới." : "Gom ký hiệu theo tình huống và ôn theo cách của bạn."}</p>
    </header>
    <search>
      <form className="hub-search" onSubmit={(event) => { event.preventDefault(); find(search, true); }}>
        <MaterialIcon name="search" className="size-6" />
        <input type="search" value={search} placeholder="Tìm bộ sưu tập" aria-label="Tìm bộ sưu tập"
          onChange={(event) => {
            const value = event.currentTarget.value;
            setSearch(value);
            window.clearTimeout(debounce.current);
            debounce.current = window.setTimeout(() => find(value), 350);
          }} />
        <button type="submit" aria-label="Tìm kiếm" className="app-header-action">
          <MaterialIcon name="arrow_forward" className="size-6" />
        </button>
      </form>
    </search>
    <div className="collection-actions">
      <Button disabled={busy || failed || Boolean(saving)} onClick={() => setEditor(true)}>
        <Plus aria-hidden="true" />Tạo bộ sưu tập
      </Button>
      {!entryId && <>
        <Button variant="outline" asChild><AppLink href={collectionDiscoverPath}><Globe aria-hidden="true" />Khám phá bộ công khai</AppLink></Button>
        <Button variant="ghost" className="hub-text-button collection-code" onClick={() => setHasCode(true)}><Link2 aria-hidden="true" />Tôi có mã hoặc liên kết</Button>
      </>}
    </div>
    <p className="sr-only" role="status">{busy ? "Đang tải bộ sưu tập" : ""}</p>
    <section aria-label="Danh sách bộ sưu tập" aria-busy={busy || Boolean(saving)}>
      {busy && <ListSkeleton variant="collections" />}
      {failed && <LearningError message="Chưa tải được bộ sưu tập. Hãy thử lại." retry={reload} />}
      {saveError && <div className="hub-error">
        <p role="alert">Chưa thêm được ký hiệu. Hãy thử lại.</p>
        <Button variant="ghost" className="hub-text-button" disabled={busy || failed || Boolean(saving)}
          onClick={() => void addEntry(saveError)}>Thử lưu lại</Button>
      </div>}
      {!busy && data && <>
        {data.items.length === 0 ? <div className="lib-empty" role="status">
          <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
          {query ? <>
            <h3>Chưa tìm thấy bộ phù hợp</h3>
            <p>Thử tên ngắn hơn hoặc từ khóa khác.</p>
          </> : entryId ? <>
            <h3>Bạn chưa có bộ sưu tập</h3>
            <p>Tạo một bộ để lưu ký hiệu này.</p>
          </> : <>
            <h3>Bắt đầu với một bộ nhỏ</h3>
            <p>Ví dụ: “Đi khám bệnh” hoặc “Giao tiếp hằng ngày”. Bạn có thể chọn từ có sẵn trong từ điển.</p>
          </>}
        </div> : <div className="hub-grid collection-grid" data-columns={topicColumns(data.items.length)}>
          {data.items.map((row) => {
            const content = <>
              <CollectionPhoto key={row.thumbnail} avatar={row.avatar} thumbnail={row.thumbnail} />
              <span className="collection-info">
                <strong>{row.name}</strong>
                {(entryId || row.total > 0) && <span>{row.total} ký hiệu · {row.review} cần ôn</span>}
                {row.personal > 0 && <span>Gồm {row.personal} từ riêng của bạn</span>}
                {row.sharing && <span>{row.sharing}</span>}
              </span>
              {saving === row.id ? <small>Đang lưu…</small> : <ChevronRight size={20} aria-hidden="true" />}
            </>;
            return <article className="collection-card" key={row.id}>
              {entryId
                ? <button type="button" disabled={Boolean(saving)} onClick={() => void addEntry(row.id)}>{content}</button>
                : <AppLink href={collectionHref(row.id)}>{content}</AppLink>}
              {!entryId && row.total === 0 && <AppLink className="hub-text-button collection-first" href={`${collectionHref(row.id)}/them`}>
                <Plus size={18} aria-hidden="true" />Thêm ký hiệu đầu tiên
              </AppLink>}
            </article>;
          })}
        </div>}
        <LearningPager page={data.page} pages={data.pages} busy={Boolean(saving)} change={setPage}>
          <p className="hub-pagination-total">{data.total} mục · Trang {data.page}/{data.pages}</p>
        </LearningPager>
      </>}
    </section>
    {editor && <CollectionEditor close={() => setEditor(false)} saved={(id) => {
      setEditor(false);
      if (entryId) {
        reload();
        void addEntry(id);
      } else {
        router.push(collectionHref(id));
      }
    }} />}
    {hasCode && <ShareCodeDialog close={() => setHasCode(false)} openShared={(code) => {
      setHasCode(false);
      router.push(collectionSharedHref(code));
    }} />}
  </div>;
}
