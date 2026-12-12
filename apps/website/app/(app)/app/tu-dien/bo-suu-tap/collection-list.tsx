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
import { useT } from "../../../../../lib/i18n/client";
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
  const t = useT("appDictionary");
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
        setError(t("clipboardEmpty"));
      } else if (copied.length > 4096) {
        setError(t("clipboardTooLong"));
      } else {
        setValue(copied);
        if (!sharedCode(copied)) {
          setError(t("invalidShareCode"));
        }
      }
    } catch {
      setError(t("clipboardReadFailed"));
    } finally {
      setPasting(false);
    }
  }

  return <ModalDialog open onClose={close} ariaLabel={t("receiveCollectionTitle")} testId="share-code-dialog" panelClassName="learn-goal-form collection-editor">
    <div className="collection-dialog-head">
      <h2>{t("receiveCollectionTitle")}</h2>
      <Button variant="ghost" size="icon" type="button" className="collection-dialog-close" aria-label={t("closeReceiveDialogAria")} title={t("closeReceiveDialogAria")} onClick={close}>
        <X size={20} aria-hidden="true" />
      </Button>
    </div>
    <p>{t("receiveCollectionIntro")}</p>
    <form onSubmit={(event) => {
      event.preventDefault();
      const code = sharedCode(value);
      if (code) openShared(code);
      else setError(t("invalidShareCode"));
    }}>
      <label className="collection-outlined-field">
        <span className="collection-field-label">{t("shareLinkOrCodeLabel")}</span>
        <textarea value={value} rows={2} maxLength={4096} placeholder={t("pasteHerePlaceholder")} disabled={pasting}
          data-testid="share-code-input"
          onChange={(event) => { setValue(event.currentTarget.value); setError(""); }} />
      </label>
      {error && <p className="hub-error" role="alert" data-testid="share-code-error">{error}</p>}
      <div className="collection-share-code-actions">
        <Button variant="outline" type="button" disabled={pasting} onClick={() => void pasteFromClipboard()}>
          <ClipboardPaste size={18} aria-hidden="true" />{pasting ? t("pasting") : t("pasteFromClipboard")}
        </Button>
        <Button type="submit" disabled={!value.trim() || pasting} data-testid="share-code-submit">
          <Eye size={18} aria-hidden="true" />{t("previewCollection")}
        </Button>
        <Button variant="outline" asChild>
          <AppLink href={collectionDiscoverPath}><Globe size={18} aria-hidden="true" />{t("discoverPublicCollections")}</AppLink>
        </Button>
      </div>
    </form>
  </ModalDialog>;
}

export function CollectionList({ entryId }: { entryId?: string }) {
  const t = useT("appDictionary");
  const tc = useT('teacher');
  const router = useRouter();
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(false);
  useEffect(() => {
    if (entryId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('create') !== '1') return;
    setEditor(true);
    url.searchParams.delete('create');
    window.history.replaceState(window.history.state, '', url);
  }, [entryId]);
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
        notify.error(t("collectionAddEntryFailed"));
      }
      return;
    } finally {
      if (!controller.signal.aborted) {
        operation.current = null;
        setSaving(undefined);
      }
    }
    if (!controller.signal.aborted) {
      notify.success(t("collectionAddEntrySuccess"));
      if (window.history.state?.signVoiceCollectionOrigin === entryId) router.back();
      else router.replace(detail);
    }
  }

  return <div className="app-learning-hub collection-list" data-testid={entryId ? "collection-save" : "collection-list"}>
    <LearningRefresh title={entryId ? t("addToCollectionTitle") : t("collectionsTitle")} refresh={reload} busy={busy || Boolean(saving)} />
    {!entryId && <LearningTabs selected={2} />}
    <header className="collection-heading">
      <h2>{entryId ? t("saveToCollectionHeading") : t("collectionsHeading")}</h2>
      <p>{entryId ? t("saveToCollectionSubtitle") : t("collectionsSubtitle")}</p>
    </header>
    <search>
      <form className="hub-search" onSubmit={(event) => { event.preventDefault(); find(search, true); }}>
        <MaterialIcon name="search" className="size-6" />
        <input type="search" value={search} placeholder={t("searchCollectionsLabel")} aria-label={t("searchCollectionsLabel")}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setSearch(value);
            window.clearTimeout(debounce.current);
            debounce.current = window.setTimeout(() => find(value), 350);
          }} />
        <button type="submit" aria-label={t("searchSubmitAria")} className="app-header-action">
          <MaterialIcon name="arrow_forward" className="size-6" />
        </button>
      </form>
    </search>
    <div className="collection-actions">
      <Button disabled={busy || failed || Boolean(saving)} onClick={() => setEditor(true)}>
        <Plus aria-hidden="true" />{t("createCollection")}
      </Button>
      {!entryId && <>
        <Button variant="outline" asChild><AppLink href={collectionDiscoverPath}><Globe aria-hidden="true" />{t("discoverPublicCollections")}</AppLink></Button>
        <Button variant="ghost" className="hub-text-button collection-code" onClick={() => setHasCode(true)}><Link2 aria-hidden="true" />{t("haveCodeOrLink")}</Button>
      </>}
    </div>
    <p className="sr-only" role="status">{busy ? t("loadingCollectionsStatus") : ""}</p>
    <section aria-label={t("collectionsRegionAria")} aria-busy={busy || Boolean(saving)}>
      {busy && <ListSkeleton variant="collections" label={t("loadingList")} />}
      {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
      {saveError && <div className="hub-error">
        <p role="alert">{t("collectionAddEntryFailed")}</p>
        <Button variant="ghost" className="hub-text-button" disabled={busy || failed || Boolean(saving)}
          onClick={() => void addEntry(saveError)}>{t("retrySave")}</Button>
      </div>}
      {!busy && data && <>
        {data.items.length === 0 ? <div className="lib-empty" role="status">
          <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
          {query ? <>
            <h3>{t("collectionsSearchEmptyTitle")}</h3>
            <p>{t("collectionsSearchEmptyHint")}</p>
          </> : entryId ? <>
            <h3>{t("collectionsSaveEmptyTitle")}</h3>
            <p>{t("collectionsSaveEmptyHint")}</p>
          </> : <>
            <h3>{t("collectionsEmptyTitle")}</h3>
            <p>{t("collectionsEmptyHint")}</p>
          </>}
        </div> : <div className="hub-grid collection-grid" data-columns={topicColumns(data.items.length)}>
          {data.items.map((row) => {
            const sharingLabel = row.sharing === "Công khai trong khám phá"
              ? t("sharingDiscoverable")
              : row.sharing === "Chia sẻ bằng liên kết"
                ? t("sharingByLink")
                : row.sharing;
            const content = <>
              <CollectionPhoto key={row.thumbnail} avatar={row.avatar} thumbnail={row.thumbnail} />
              <span className="collection-info">
                <strong>{row.name}</strong>
                {row.originName && <span>{tc('savedFrom', {name: row.originName})}</span>}
                {(entryId || row.total > 0) && <span>{t("collectionStats", { total: row.total, review: row.review })}</span>}
                {row.personal > 0 && <span>{t("collectionIncludesPersonal", { count: row.personal })}</span>}
                {sharingLabel && <span>{sharingLabel}</span>}
              </span>
              {saving === row.id ? <small>{t("savingShort")}</small> : <ChevronRight size={20} aria-hidden="true" />}
            </>;
            return <article className="collection-card" key={row.id}>
              {entryId
                ? <button type="button" disabled={Boolean(saving)} onClick={() => void addEntry(row.id)}>{content}</button>
                : <AppLink href={collectionHref(row.id)}>{content}</AppLink>}
              {!entryId && row.total === 0 && <AppLink className="hub-text-button collection-first" href={`${collectionHref(row.id)}/them`}>
                <Plus size={18} aria-hidden="true" />{t("addFirstSign")}
              </AppLink>}
            </article>;
          })}
        </div>}
        <LearningPager page={data.page} pages={data.pages} busy={Boolean(saving)} change={setPage}>
          <p className="hub-pagination-total">{t("pagerTotal", { total: data.total, page: data.page, pages: data.pages })}</p>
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
