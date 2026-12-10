"use client";

import { Archive, BookOpen, ChevronDown, MoreVertical, Pencil, X } from "lucide-react";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../../../components/ui-app/dropdown-menu";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionHref, collectionPersonalHref, reviewPlaceholderRoute, signCollectionsRoute } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { stageLabels } from "../learn-data";
import { LearningError, LearningPager, LearningRefresh } from "../learn-controls";
import { WordPreviewContent } from "../learn-preview";
import { topicSearch } from "../learning-hub";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";
import {
  type CollectionItem,
  decodeCollection,
  decodePersonalWordDetail,
  decodePrivatePhoto,
  type PersonalWordRecord,
} from "./collection-data";
import { CollectionEditor, CollectionPhoto } from "./collection-editor";
import { PersonalWordEditor } from "./collection-personal-editor";
import { CollectionShare } from "./collection-share";
import "./collection-detail.css";

export function CollectionMenu({ label, children, disabled }: { label: string; children: ReactNode; disabled?: boolean }) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" size="icon" className="collection-menu" aria-label={label} disabled={disabled}>
        <MoreVertical size={20} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">{children}</DropdownMenuContent>
  </DropdownMenu>;
}

export function CollectionSearch({ label, search, change }: { label: string; search: string; change: (value: string) => void }) {
  const [value, setValue] = useState(search);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    window.clearTimeout(timer.current);
    setValue(search);
  }, [search]);
  return <search><form className="hub-search" onSubmit={(event) => {
    event.preventDefault();
    window.clearTimeout(timer.current);
    change(topicSearch(value));
  }}>
    <MaterialIcon name="search" className="size-6" />
    <input type="search" aria-label={label} placeholder={label} value={value} maxLength={80}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setValue(next);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => change(topicSearch(next)), 350);
      }} />
    <button type="submit" className="app-header-action" aria-label="Tìm kiếm"><MaterialIcon name="arrow_forward" className="size-6" /></button>
  </form></search>;
}

type Panel = { type: "add" | "delete" | "edit" | "share" | "review" } | { type: "remove" | "note"; item: CollectionItem };

function DeferredPhoto({ collectionId, item }: { collectionId: string; item: CollectionItem }) {
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/sign-collections/${collectionId}/personal-words/${item.id}`, decodePrivatePhoto);
  if (busy) return <div className="lib-progress" role="progressbar" aria-label="Đang tải ảnh riêng" />;
  if (failed) return <LearningError message="Chưa tải được ảnh riêng. Hãy thử lại." retry={reload} />;
  return data?.image && <CollectionPhoto avatar={data.image} label={`Ảnh từ riêng ${item.word}`} />;
}

export function CollectionDetail({ id }: { id: string }) {
  const router = useRouter();
  const { request } = useAppAccount();
  const api = `/api/v1/sign-collections/${id}` as const;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, busy, failed, reload } = useLearningPage(`${api}?${new URLSearchParams({ page: String(page), search })}`, decodeCollection);
  const [lastCollection, setLastCollection] = useState<NonNullable<typeof data>["collection"]>();
  const [panel, setPanel] = useState<Panel>();
  const [personalEditor, setPersonalEditor] = useState<PersonalWordRecord | "create">();
  const [preview, setPreview] = useState<string>();
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);
  useEffect(() => { if (data) setLastCollection(data.collection); }, [data]);

  async function run(operation: (signal: AbortSignal) => Promise<void>, fallback: string) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError("");
    try {
      await operation(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(fallback);
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setPending(false);
      }
    }
  }

  function open(next: Panel) {
    setError("");
    if (next.type === "note") setNote(next.item.personalNote);
    setPanel(next);
  }
  function editPersonalWord(item: CollectionItem) {
    if (!item.personal) return;
    if (item.imageDeferred) {
      void run(async (signal) => {
        const full = await request(`${api}/personal-words/${item.id}`, decodePersonalWordDetail, { signal });
        if (!signal.aborted) setPersonalEditor(full);
      }, "Chưa tải được dữ liệu từ riêng. Hãy thử lại.");
      return;
    }
    setPersonalEditor({
      id: item.id,
      word: item.word,
      definition: item.definition,
      usageExample: item.usageExample,
      notes: item.notes ?? "",
      imageUrl: item.personalImage ?? "",
      videoUrl: item.personalVideoUrl,
    });
  }
  function find(value: string) {
    if (value === search && page === 1) reload();
    setPage(1);
    setSearch(value);
  }

  const collection = data?.collection ?? lastCollection;
  const destructive = panel?.type === "delete" || panel?.type === "remove";
  const title = panel?.type === "review" ? "Gửi lại nội dung để kiểm tra?" : panel?.type === "delete" ? "Xóa bộ sưu tập?" : panel?.type === "remove"
    ? (panel.item.personal ? "Xóa từ riêng?" : "Bỏ ký hiệu khỏi bộ?") : panel?.type === "note" ? "Ghi chú của bạn" : "Thêm từ vào bộ";

  return <div className="app-learning-hub collection-detail" aria-busy={busy}>
    <AppHeaderContent title={collection?.name ?? "Bộ sưu tập"} actions={collection && <CollectionMenu label="Quản lý bộ" disabled={pending}>
      <DropdownMenuItem onSelect={() => open({ type: "edit" })}>Chỉnh sửa bộ</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => open({ type: "share" })}>Chia sẻ bộ</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => open({ type: "delete" })}>Xóa bộ</DropdownMenuItem>
    </CollectionMenu>} />
    <LearningRefresh refresh={reload} busy={busy || pending} />
    {!panel && error && <p className="hub-error" role="alert">{error}</p>}
    <article className="learn-word-card collection-overview">
      <div className="collection-detail-row">
        <CollectionPhoto avatar={collection?.avatar} thumbnail={collection?.thumbnail} />
        <div>
          <h2>{collection?.name ?? "Bộ sưu tập"}</h2>
          {collection?.description && <p>{collection.description}</p>}
          {collection && <p>{collection.total} ký hiệu · {collection.review} cần ôn</p>}
        </div>
      </div>
      <div className="collection-detail-actions">
        <Button disabled={pending || !collection} onClick={() => open({ type: "add" })}>
          <MaterialIcon name="playlist_add" className="size-5" />Thêm từ
        </Button>
        {collection && collection.libraryCount > 0 && <Button variant="outline" asChild>
          <AppLink href={reviewPlaceholderRoute.next}><MaterialIcon name="school_outlined" className="size-5" />Ôn bộ này</AppLink>
        </Button>}
      </div>
      {collection && collection.personal > 0 && <p>{collection.personal} từ riêng · chỉ bạn nhìn thấy</p>}
      {(collection?.moderation === "BLOCKED" || collection?.moderation === "HIDDEN") && <div className="collection-moderation">
        <p>{collection.moderation === "BLOCKED" ? "Bộ đang bị chặn chia sẻ." : "Bộ đang ẩn khỏi khám phá."} {collection.moderationReason} Bạn vẫn giữ toàn bộ dữ liệu và có thể chỉnh sửa bộ.</p>
        <Button variant="outline" disabled={pending || collection.reviewRequested} onClick={() => open({ type: "review" })}>
          {collection.reviewRequested ? "Đã gửi · Chờ kiểm tra" : "Gửi lại để kiểm tra"}
        </Button>
      </div>}
    </article>
    {(Boolean(collection?.total) || search !== "") && <CollectionSearch label="Tìm ký hiệu trong bộ" search={search} change={find} />}
    {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải bộ sưu tập" />}
    {failed && <LearningError message="Chưa tải được bộ sưu tập. Hãy thử lại." retry={reload} />}
    {data && !data.items.length && !busy && !failed && <div className="lib-empty" role="status">
      <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
      <h3>{search ? "Không tìm thấy ký hiệu" : "Bộ sưu tập đang trống"}</h3>
      <p>{search ? "Thử tên hoặc cách gọi khác." : "Bấm Thêm từ để chọn ký hiệu thư viện hoặc tạo từ riêng có ảnh, video và ví dụ của bạn."}</p>
    </div>}
    {data && <div className="learn-word-grid">
      {data.items.map((item) => <article className="learn-word-card collection-entry" key={item.id}>
        <div className="collection-detail-row">
          <CollectionPhoto avatar={item.personalImage} thumbnail={item.posterPath ?? item.imagePaths[0]} />
          <div>
            <h3>{item.personal ? item.word : <AppLink href={`/app/tu-dien/${item.id}`}>{item.word}</AppLink>}</h3>
            <p>{item.personal ? "Từ riêng · chỉ bạn thấy" : stageLabels[item.stage]}</p>
          </div>
          <CollectionMenu label={`Tùy chọn ký hiệu ${item.word}`} disabled={pending}>
            {item.personal
              ? <DropdownMenuItem onSelect={() => editPersonalWord(item)}>Chỉnh sửa từ riêng</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => open({ type: "note", item })}>Ghi chú riêng</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => open({ type: "remove", item })}>{item.personal ? "Xóa từ riêng" : "Bỏ khỏi bộ"}</DropdownMenuItem>
          </CollectionMenu>
        </div>
        {item.personalNote && <p className="learn-definition">{item.personalNote}</p>}
        <div className="collection-entry-actions">
          <Button variant="outline" disabled={pending} onClick={() => item.personal ? editPersonalWord(item) : open({ type: "note", item })}>
            <MaterialIcon name="edit_note" className="size-5" />
            {item.personal ? "Chỉnh sửa từ riêng" : item.personalNote ? "Sửa ghi chú" : "Thêm ghi chú"}
          </Button>
          <Button className="collection-preview-button" variant="ghost" aria-expanded={preview === item.id}
            aria-controls={`collection-sample-${item.id}`} onClick={() => setPreview((previous) => previous === item.id ? undefined : item.id)}>
            Xem mẫu ký hiệu<ChevronDown aria-hidden="true" />
          </Button>
        </div>
        <div className="collection-example" id={`collection-sample-${item.id}`} hidden={preview !== item.id}>
          {preview === item.id && <>
            {item.imageDeferred ? <DeferredPhoto collectionId={id} item={item} />
              : item.personalImage && <CollectionPhoto avatar={item.personalImage} label={`Ảnh từ riêng ${item.word}`} />}
            <WordPreviewContent word={item} showFallback={!item.imageDeferred && !item.personalImage} />
          </>}
        </div>
      </article>)}
    </div>}
    {data && <LearningPager page={data.page} pages={data.pages} busy={busy || pending} change={setPage} />}
    {panel?.type === "edit" && collection && <CollectionEditor collection={collection} close={() => setPanel(undefined)}
      saved={() => { setPanel(undefined); reload(); notify.success("Đã lưu bộ sưu tập."); }} />}
    {panel?.type === "share" && collection && <CollectionShare collection={collection} close={() => { setPanel(undefined); reload(); }} />}
    {personalEditor && <PersonalWordEditor
      collectionId={id}
      word={personalEditor === "create" ? undefined : personalEditor}
      close={() => setPersonalEditor(undefined)}
      saved={() => { setPersonalEditor(undefined); reload(); }}
    />}
    {panel && panel.type !== "edit" && panel.type !== "share" && <ModalDialog open ariaLabel={title} canClose={!pending} dismissOnBackdrop={false}
      onClose={() => setPanel(undefined)} panelClassName="learn-goal-form collection-editor">
      {panel.type === "add" ? <div className="collection-dialog-head">
        <h2>{title}</h2>
        <Button variant="ghost" size="icon" type="button" className="collection-dialog-close" aria-label="Đóng" title="Đóng"
          onClick={() => setPanel(undefined)}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div> : <h2>{title}</h2>}
      {panel.type === "add" && <div className="collection-panel-actions">
        <Button asChild><AppLink href={`${collectionHref(id)}/them`}><BookOpen size={18} aria-hidden="true" />Chọn từ thư viện</AppLink></Button>
        <Button variant="outline" type="button" data-testid="collection-add-create-personal" onClick={() => { setPanel(undefined); setPersonalEditor("create"); }}><Pencil size={18} aria-hidden="true" />Tạo từ riêng</Button>
        <Button variant="outline" asChild><AppLink href={collectionPersonalHref(id)} data-testid="collection-add-existing-personal"><Archive size={18} aria-hidden="true" />Thêm từ riêng đã có</AppLink></Button>
        <p>Từ riêng chỉ bạn nhìn thấy. Các từ đã tạo trước đây vẫn nằm trong “Thêm từ riêng đã có”.</p>
      </div>}
      {panel.type === "delete" && <p>Các từ trong từ điển, ghi chú và tiến độ vẫn được giữ. Từ riêng sẽ được giữ trong danh sách chưa xếp bộ để bạn thêm lại vào bộ khác.</p>}
      {panel.type === "remove" && <p>{panel.item.personal ? "Từ riêng và ảnh của từ sẽ bị xóa khỏi tài khoản. Thao tác này không thể hoàn tác." : "Bạn vẫn tìm được ký hiệu này trong từ điển."}</p>}
      {panel.type === "review" && <p>Gửi tên, ảnh đại diện, mô tả và các từ thư viện hiện tại cho quản trị. Từ riêng, ghi chú và tiến độ không được gửi. Bộ vẫn giữ trạng thái hiện tại trong lúc chờ.</p>}
      {panel.type === "note" && <p>Chỉ bạn nhìn thấy ghi chú này, kể cả khi chia sẻ bộ.</p>}
      {error && <p className="hub-error" role="alert">{error}</p>}
      {panel.type !== "add" && <form onSubmit={(event) => {
        event.preventDefault();
        void run(async (signal) => {
          if (panel.type === "delete") {
            await request(api, record, { method: "DELETE", signal });
            if (!signal.aborted) {
              notify.success("Đã xóa bộ sưu tập.");
              router.replace(signCollectionsRoute.next);
            }
          } else if (panel.type === "remove") {
            await request(`${api}/${panel.item.personal ? "personal-words" : "entries"}/${panel.item.id}`, record, { method: "DELETE", signal });
          } else if (panel.type === "note") {
            await request(`/api/v1/sign-notes/${panel.item.id}`, record, { method: "PUT", body: { text: note.trim() }, signal });
          } else if (panel.type === "review") {
            await request(`${api}/moderation-review`, record, { method: "POST", body: {}, signal });
            if (!signal.aborted) notify.success("Đã gửi lại bộ để kiểm tra.");
          }
          if (!signal.aborted) { setPanel(undefined); reload(); }
        }, "Chưa lưu được thay đổi. Hãy thử lại.");
      }}>
        {panel.type === "note" && <label className="collection-outlined-field">
          <span className="collection-field-label">Cách nhớ, ngữ cảnh hoặc từ hay nhầm</span>
          <textarea rows={4} value={note} maxLength={2000} readOnly={pending} onChange={(event) => setNote(event.currentTarget.value)} />
          <span className="collection-field-count" aria-hidden="true">{note.length}/2000</span>
        </label>}
        <div className="learn-dialog-actions">
          <Button variant="ghost" className="collection-cancel" type="button" disabled={pending} onClick={() => setPanel(undefined)}>
            {destructive ? "Giữ lại" : panel.type === "review" ? "Chỉnh sửa tiếp" : "Hủy"}
          </Button>
          <Button variant={destructive ? "destructive" : "default"} type="submit" disabled={pending}>
            {pending ? "Đang lưu…" : destructive ? "Xóa" : panel.type === "review" ? "Gửi kiểm tra" : "Lưu ghi chú"}
          </Button>
        </div>
      </form>}
    </ModalDialog>}
  </div>;
}
