"use client";

import { Archive, BookOpen, ChevronDown, MoreVertical, Pencil, Share2, Trash2, LockKeyhole, Link2, Globe, X } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { ConfirmDialog } from "../../../../../components/confirm-dialog";
import { CollectionTeachingRequests } from "../../../../../components/collection-teaching";
import {CollectionPermissionSettings} from '../../../../../components/collection-permissions';
import { isMachineTranslatedMeaning, VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { Button } from "../../../../../components/ui-app/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../../../components/ui-app/dropdown-menu";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionHref, collectionPersonalHref, reviewPlaceholderRoute, signCollectionsRoute } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import {useRealtime} from '../../../../../lib/realtime';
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
  const t = useT("appDictionary");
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
    <button type="submit" className="app-header-action" aria-label={t("searchSubmitAria")}><MaterialIcon name="arrow_forward" className="size-6" /></button>
  </form></search>;
}

type Panel = { type: "add" | "delete" | "edit" | "share" | "review" } | { type: "remove" | "note"; item: CollectionItem };

function DeferredPhoto({ collectionId, item }: { collectionId: string; item: CollectionItem }) {
  const t = useT("appDictionary");
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/sign-collections/${collectionId}/personal-words/${item.id}`, decodePrivatePhoto);
  if (busy) return <div className="lib-progress" role="progressbar" aria-label={t("loadingPrivatePhotoAria")} />;
  if (failed) return <LearningError message={t("privatePhotoLoadFailed")} retry={reload} />;
  return data?.image && <CollectionPhoto avatar={data.image} label={t("privatePhotoAlt", { word: item.word })} />;
}

export function CollectionDetail({ id }: { id: string }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const tDict = useT("dictionary");
  const tc = useT("teacher");
  const router = useRouter();
  const { request } = useAppAccount();
  const api = `/api/v1/sign-collections/${id}` as const;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, dataRevision, busy, failed, reload } = useLearningPage(`${api}?${new URLSearchParams({ page: String(page), search })}`, decodeCollection);
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});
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
      }, t("personalWordLoadFailed"));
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
  const stageText = {
    LEARNING: t("stageLearning"),
    REMEMBERED: t("stageRemembered"),
    REVIEW: t("stageReview"),
  } as const;
  const title = panel?.type === "review" ? t("resubmitDialogTitle") : panel?.type === "delete" ? t("deleteCollectionDialogTitle") : panel?.type === "remove"
    ? (panel.item.personal ? t("deletePersonalWordDialogTitle") : t("removeEntryDialogTitle")) : panel?.type === "note" ? t("noteDialogTitle") : t("addWordsDialogTitle");

  return <div className="app-learning-hub collection-detail" aria-busy={busy}>
    <AppHeaderContent title={collection?.name ?? t("collectionsTitle")} />
    <LearningRefresh refresh={reload} busy={busy || pending} />
    {!panel && error && <p className="hub-error" role="alert">{error}</p>}
    <article className="learn-word-card collection-overview">
      <div className="collection-detail-row">
        <CollectionPhoto avatar={collection?.avatar} thumbnail={collection?.thumbnail} />
        <div>
          <h2>{collection?.name ?? t("collectionsTitle")}</h2>
          {collection?.origin && <p className="collection-attribution">{tc('savedFrom', {name: collection.origin.ownerName})}</p>}
          {collection?.description && <p>{collection.description}</p>}
          {collection && <p>{t("collectionStats", { total: collection.total, review: collection.review })}</p>}
          {collection && <span className="collection-visibility">{collection.discovery && collection.moderation === 'CLEAR' ? <Globe size={16} aria-hidden="true" /> : collection.shareCode && collection.moderation !== 'BLOCKED' ? <Link2 size={16} aria-hidden="true" /> : <LockKeyhole size={16} aria-hidden="true" />}{tc(collection.discovery && collection.moderation === 'CLEAR' ? 'visibilityPublic' : collection.shareCode && collection.moderation !== 'BLOCKED' ? 'visibilityLink' : 'visibilityPrivate')}</span>}
        </div>
      </div>
      <div className="collection-detail-actions">
        <Button disabled={pending || !collection} onClick={() => open({ type: "add" })}>
          <MaterialIcon name="playlist_add" className="size-5" />{t("addWords")}
        </Button>
        {collection && collection.libraryCount > 0 && <Button variant="outline" asChild>
          <AppLink href={reviewPlaceholderRoute.next}><MaterialIcon name="school_outlined" className="size-5" />{t("reviewCollection")}</AppLink>
        </Button>}
      </div>
      {collection && collection.personal > 0 && <p>{t("collectionPersonalCountNote", { count: collection.personal })}</p>}
      {(collection?.moderation === "BLOCKED" || collection?.moderation === "HIDDEN") && <div className="collection-moderation">
        <p>{collection.moderation === "BLOCKED" ? t("collectionBlockedNotice") : t("collectionHiddenNotice")} {collection.moderationReason} {t("collectionModerationKeepData")}</p>
        <Button variant="outline" disabled={pending || collection.reviewRequested} onClick={() => open({ type: "review" })}>
          {collection.reviewRequested ? t("reviewSubmittedWaiting") : t("resubmitForReview")}
        </Button>
      </div>}
    </article>
    {collection && <section className="collection-sharing-management" aria-labelledby="collection-manage-title" data-testid="collection-sharing-management">
      <div className="collection-manage-heading"><Share2 size={24} aria-hidden="true" /><div><h2 id="collection-manage-title">{tc('manageTitle')}</h2><p>{tc('manageHelp')}</p></div></div>
      <div className="collection-manage-grid">
        <article className="collection-manage-card"><h3><Link2 size={20} aria-hidden="true" />{tc('shareTitle')}</h3><p>{tc(collection.origin ? 'savedCopyHelp' : 'shareHelp')}</p>{!collection.origin && <Button disabled={pending} onClick={() => open({type: 'share'})}><Share2 size={18} aria-hidden="true" />{tc('shareAction')}</Button>}</article>
        <article className="collection-manage-card"><h3><Pencil size={20} aria-hidden="true" />{tc('editTitle')}</h3><p>{tc('editHelp')}</p><Button variant="outline" disabled={pending} onClick={() => open({type: 'edit'})}>{tc('editAction')}</Button></article>
        <article className="collection-manage-card"><h3><Trash2 size={20} aria-hidden="true" />{tc('deleteTitle')}</h3><p>{tc('deleteHelp')}</p><Button variant="outline" className="collection-danger" disabled={pending} onClick={() => open({type: 'delete'})}>{tc('deleteTitle')}</Button></article>
      </div>
      {!collection.origin && <CollectionPermissionSettings id={id} value={collection} dataRevision={dataRevision} onSaved={reload} />}
    </section>}
    {collection && !collection.origin && <CollectionTeachingRequests id={id} />}
    {locale === "en" && (collection?.libraryCount ?? 0) > 0 && <VslDisclaimer locale="en" variant="app" />}
    {(Boolean(collection?.total) || search !== "") && <CollectionSearch label={t("searchInCollectionLabel")} search={search} change={find} />}
    {busy && <div className="lib-progress" role="progressbar" aria-label={t("loadingCollectionsStatus")} />}
    {failed && <LearningError message={t("collectionsLoadFailed")} retry={reload} />}
    {data && !data.items.length && !busy && !failed && <div className="lib-empty" role="status">
      <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
      <h3>{search ? t("browseEmptyTitle") : t("collectionEmptyTitle")}</h3>
      <p>{search ? t("searchNoMatchHint") : t("collectionEmptyHint")}</p>
    </div>}
    {data && <div className="learn-word-grid">
      {data.items.map((item) => {
        const meaningText = !item.personal ? item.meaningEn?.text.trim() : undefined;
        return <article className="learn-word-card collection-entry" key={item.id}>
          <div className="collection-detail-row">
            <CollectionPhoto avatar={item.personalImage} thumbnail={item.posterPath ?? item.imagePaths[0]} />
            <div>
              <h3>{item.personal ? item.word : <AppLink href={`/app/tu-dien/${item.id}`} lang="vi">{item.word}</AppLink>}</h3>
              {locale === "en" && meaningText && (
                <p className="lib-card-meaning-en" lang="en" data-testid="collection-item-meaning-en">
                  {meaningText}
                  {isMachineTranslatedMeaning(item.meaningEn) && (
                    <span className="lib-card-meaning-note">· {tDict("machineTranslated")}</span>
                  )}
                </p>
              )}
              <p>{item.personal ? t("personalWordPrivacy") : stageText[item.stage]}</p>
            </div>
            <CollectionMenu label={t("entryOptionsAria", { word: item.word })} disabled={pending}>
              {item.personal
                ? <DropdownMenuItem onSelect={() => editPersonalWord(item)}>{t("editPersonalWord")}</DropdownMenuItem>
                : <DropdownMenuItem onSelect={() => open({ type: "note", item })}>{t("personalNote")}</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => open({ type: "remove", item })}>{item.personal ? t("deletePersonalWord") : t("removeFromCollection")}</DropdownMenuItem>
            </CollectionMenu>
          </div>
          {item.personalNote && <p className="learn-definition">{item.personalNote}</p>}
          <div className="collection-entry-actions">
            <Button variant="outline" disabled={pending} onClick={() => item.personal ? editPersonalWord(item) : open({ type: "note", item })}>
              <MaterialIcon name="edit_note" className="size-5" />
              {item.personal ? t("editPersonalWord") : item.personalNote ? t("editNote") : t("addNote")}
            </Button>
            <Button className="collection-preview-button" variant="ghost" aria-expanded={preview === item.id}
              aria-controls={`collection-sample-${item.id}`} onClick={() => setPreview((previous) => previous === item.id ? undefined : item.id)}>
              {t("showSignSample")}<ChevronDown aria-hidden="true" />
            </Button>
          </div>
          <div className="collection-example" id={`collection-sample-${item.id}`} hidden={preview !== item.id}>
            {preview === item.id && <>
              {item.imageDeferred ? <DeferredPhoto collectionId={id} item={item} />
                : item.personalImage && <CollectionPhoto avatar={item.personalImage} label={t("privatePhotoAlt", { word: item.word })} />}
              <WordPreviewContent word={item} showFallback={!item.imageDeferred && !item.personalImage} />
            </>}
          </div>
        </article>;
      })}
    </div>}
    {data && <LearningPager page={data.page} pages={data.pages} busy={busy || pending} change={setPage} />}
    {panel?.type === "edit" && collection && <CollectionEditor collection={collection} close={() => setPanel(undefined)}
      saved={() => { setPanel(undefined); reload(); notify.success(t("collectionSavedToast")); }} />}
    {panel?.type === "share" && collection && <CollectionShare collection={collection} close={() => { setPanel(undefined); reload(); }} />}
    {personalEditor && <PersonalWordEditor
      collectionId={id}
      word={personalEditor === "create" ? undefined : personalEditor}
      close={() => setPersonalEditor(undefined)}
      saved={() => { setPersonalEditor(undefined); reload(); }}
    />}
    {panel?.type === 'delete' && collection && <ConfirmDialog title={tc('deleteTitle')} subject={collection.name} description={tc('deleteConfirm')} tone="destructive" confirmLabel={t('deleteAction')} cancelLabel={t('keepAction')} closeLabel={t('close')} busyLabel={t('savingShort')} busy={pending} error={error} close={() => setPanel(undefined)} testId="collection-delete-confirm" confirm={event => {
      event.preventDefault(); void run(async signal => {await request(api, record, {method: 'DELETE', signal}); if (!signal.aborted) {notify.success(t('collectionDeletedToast')); router.replace(signCollectionsRoute.next);}}, t('changesSaveFailed'));
    }} />}
    {panel && panel.type !== "edit" && panel.type !== "share" && panel.type !== 'delete' && <ModalDialog open ariaLabel={title} canClose={!pending} dismissOnBackdrop={false}
      onClose={() => setPanel(undefined)} panelClassName="learn-goal-form collection-editor">
      {panel.type === "add" ? <div className="collection-dialog-head">
        <h2>{title}</h2>
        <Button variant="ghost" size="icon" type="button" className="collection-dialog-close" aria-label={t("close")} title={t("close")}
          onClick={() => setPanel(undefined)}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div> : <h2>{title}</h2>}
      {panel.type === "add" && <div className="collection-panel-actions">
        <Button asChild><AppLink href={`${collectionHref(id)}/them`}><BookOpen size={18} aria-hidden="true" />{t("chooseFromLibrary")}</AppLink></Button>
        <Button variant="outline" type="button" data-testid="collection-add-create-personal" onClick={() => { setPanel(undefined); setPersonalEditor("create"); }}><Pencil size={18} aria-hidden="true" />{t("createPersonalWord")}</Button>
        <Button variant="outline" asChild><AppLink href={collectionPersonalHref(id)} data-testid="collection-add-existing-personal"><Archive size={18} aria-hidden="true" />{t("addExistingPersonalWords")}</AppLink></Button>
        <p>{t("personalWordsAddNote")}</p>
      </div>}
      {panel.type === "remove" && <p>{panel.item.personal ? t("deletePersonalWordConfirm") : t("removeEntryConfirm")}</p>}
      {panel.type === "review" && <p>{t("resubmitReviewConfirm")}</p>}
      {panel.type === "note" && <p>{t("notePrivacyHint")}</p>}
      {error && <p className="hub-error" role="alert">{error}</p>}
      {panel.type !== "add" && <form onSubmit={(event) => {
        event.preventDefault();
        void run(async (signal) => {
          if (panel.type === "remove") {
            await request(`${api}/${panel.item.personal ? "personal-words" : "entries"}/${panel.item.id}`, record, { method: "DELETE", signal });
          } else if (panel.type === "note") {
            await request(`/api/v1/sign-notes/${panel.item.id}`, record, { method: "PUT", body: { text: note.trim() }, signal });
          } else if (panel.type === "review") {
            await request(`${api}/moderation-review`, record, { method: "POST", body: {}, signal });
            if (!signal.aborted) notify.success(t("collectionResubmittedToast"));
          }
          if (!signal.aborted) { setPanel(undefined); reload(); }
        }, t("changesSaveFailed"));
      }}>
        {panel.type === "note" && <label className="collection-outlined-field">
          <span className="collection-field-label">{t("noteFieldLabel")}</span>
          <textarea rows={4} value={note} maxLength={2000} readOnly={pending} onChange={(event) => setNote(event.currentTarget.value)} />
          <span className="collection-field-count" aria-hidden="true">{note.length}/2000</span>
        </label>}
        <div className="learn-dialog-actions">
          <Button variant="ghost" className="collection-cancel" type="button" disabled={pending} onClick={() => setPanel(undefined)}>
            {destructive ? t("keepAction") : panel.type === "review" ? t("keepEditing") : t("cancel")}
          </Button>
          <Button variant={destructive ? "destructive" : "default"} type="submit" disabled={pending}>
            {pending ? t("savingShort") : destructive ? t("deleteAction") : panel.type === "review" ? t("submitReviewAction") : t("saveNote")}
          </Button>
        </div>
      </form>}
    </ModalDialog>}
  </div>;
}
