"use client";

import { ArrowLeft, Play, Flag, MoreHorizontal } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { CollectionTeachingRequest, CollectionLearningRequest } from "../../../../../components/collection-teaching";
import {useRealtime} from '../../../../../lib/realtime';
import { isMachineTranslatedMeaning, VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionDiscoverPath, collectionHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { LearningError, LearningPager } from "../learn-controls";
import { WordPreviewContent } from "../learn-preview";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";
import {
  decodeImportedCollection,
  decodeSharedCollection,
  validateReportForm,
} from "./collection-data";
import { CollectionPhoto } from "./collection-editor";
import {CollectionSearch} from './collection-detail';
import "./collection-detail.css";

const reportCategoryKeys = [
  ["INAPPROPRIATE", "reportCategoryInappropriate"],
  ["MISLEADING", "reportCategoryMisleading"],
  ["SPAM", "reportCategorySpam"],
  ["COPYRIGHT", "reportCategoryCopyright"],
  ["OTHER", "reportCategoryOther"],
] as const;

function ReportCollectionDialog({
  code,
  close,
}: {
  code: string;
  close: () => void;
}) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const { request } = useAppAccount();
  const [category, setCategory] = useState("");
  const [details, setDetails] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ category?: string; details?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const action = useRef<AbortController>(null);
  const selectId = useId();
  const detailsId = useId();

  useEffect(() => () => action.current?.abort(), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || action.current) return;
    const validated = validateReportForm(category, details, locale);
    if (Object.keys(validated.errors).length > 0 || !validated.body) {
      setFieldErrors(validated.errors);
      return;
    }
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      await request(`/api/v1/shared-collections/${code}/reports`, record, {
        method: "POST",
        body: validated.body,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        notify.success(t("reportSubmittedToast"));
        close();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const errCode = record(failure)?.code;
        setError(
          errCode === "COLLECTION_REPORT_OWN"
            ? t("reportOwnError")
            : errCode === "AUTH_GUEST_RESTRICTED"
              ? t("reportGuestError")
              : t("reportSubmitFailed"),
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <ModalDialog
      open
      onClose={close}
      canClose={!busy}
      dismissOnBackdrop={false}
      ariaLabel={t("reportCollection")}
      testId="shared-report-dialog"
      panelClassName="learn-goal-form collection-editor collection-report-dialog"
    >
      <h2>{t("reportCollection")}</h2>
      <p>
        {t("reportDialogIntro")}
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <label htmlFor={selectId}>
          {t("reportCategoryLabel")}
          <select
            id={selectId}
            className="collection-select"
            value={category}
            disabled={busy}
            data-testid="shared-report-category"
            onChange={(event) => {
              setCategory(event.currentTarget.value);
              setFieldErrors((prev) => ({ ...prev, category: undefined }));
            }}
          >
            <option value="">{t("reportCategoryPlaceholder")}</option>
            {reportCategoryKeys.map(([key, labelKey]) => (
              <option key={key} value={key}>
                {t(labelKey)}
              </option>
            ))}
          </select>
        </label>
        {fieldErrors.category && (
          <p className="collection-field-error" role="alert" data-testid="shared-report-category-error">
            {fieldErrors.category}
          </p>
        )}

        <label htmlFor={detailsId} className="collection-outlined-field">
          <span className="collection-field-label">{t("reportDetailsLabel")}</span>
          <textarea
            id={detailsId}
            rows={4}
            maxLength={1000}
            value={details}
            readOnly={busy}
            data-testid="shared-report-details"
            onChange={(event) => {
              setDetails(event.currentTarget.value);
              setFieldErrors((prev) => ({ ...prev, details: undefined }));
            }}
          />
          <span className="collection-field-count" aria-hidden="true">
            {details.length}/1000
          </span>
        </label>
        {fieldErrors.details && (
          <p className="collection-field-error" role="alert" data-testid="shared-report-details-error">
            {fieldErrors.details}
          </p>
        )}
        {error && (
          <p className="hub-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="collection-dialog-submit" disabled={busy} data-testid="shared-report-submit">
          <Flag size={18} aria-hidden="true" />
          {busy ? t("sending") : t("submitReport")}
        </Button>
        <div className="learn-dialog-actions">
          <Button variant="ghost" className="collection-cancel" type="button" disabled={busy} onClick={close}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function SharedCollectionPreview({ code }: { code: string }) {
  const locale = useLocale();
  const t = useT("appDictionary");
  const tDict = useT("dictionary");
  const tc = useT('teacher');
  const router = useRouter();
  const { request } = useAppAccount();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const action = useRef<AbortController>(null);

  const params = new URLSearchParams({ page: String(page), search });
  const { data, busy, failed, reload } = useLearningPage(
    `/api/v1/shared-collections/${code}?${params}`,
    decodeSharedCollection,
  );
  useRealtime(event => {if (event === 'collection-teaching' || event === 'refetch') reload();});

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (data && page > data.pages) setPage(data.pages);
  }, [data, page]);

  async function saveCopy() {
    if (importing || action.current || !data || data.collection.total === 0) return;
    const controller = new AbortController();
    action.current = controller;
    setImporting(true);
    setImportError("");
    try {
      const imported = await request(
        "/api/v1/sign-collections/import",
        decodeImportedCollection,
        {
          method: "POST",
          body: { code },
          signal: controller.signal,
        },
      );
      if (!controller.signal.aborted) {
        notify.success(
          imported.alreadySaved
            ? t("collectionAlreadySavedToast")
            : t("collectionImportedToast"),
        );
        router.replace(collectionHref(imported.id));
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const errCode = record(failure)?.code;
        setImportError(
          errCode === 'COLLECTION_LEARN_PERMISSION_REQUIRED' ? tc('learnPermissionRequired') : errCode === "COLLECTION_SHARE_NOT_FOUND"
            ? t("shareNotFoundError")
            : errCode === "COLLECTION_LIMIT"
              ? t("collectionLimitError")
              : errCode === "COLLECTION_EMPTY"
                ? t("collectionEmptyImportError")
                : t("collectionImportFailed"),
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setImporting(false);
      }
    }
  }

  const selectedWord = data?.items.find(item => item.id === expanded);
  return (
    <div className="app-learning-hub collection-detail collection-shared" data-testid="collection-shared" aria-busy={busy || importing}>
      <AppHeaderContent title={t("sharedCollectionTitle")} />

      <div className="collection-shared-bar">
        <AppLink href={collectionDiscoverPath} className="hub-text-button collection-shared-back">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{t("publicCollectionsTitle")}</span>
        </AppLink>
        {data && <details className="collection-report-menu" data-testid="shared-report-open-desktop">
          <summary aria-label={tc('secondaryMenu')}><MoreHorizontal size={22} aria-hidden="true" /></summary>
          <Button variant="outline" disabled={importing} data-testid="shared-report-open" onClick={event => {event.currentTarget.closest('details')?.removeAttribute('open'); setReportOpen(true);}}><Flag size={18} aria-hidden="true" />{t('reportCollection')}</Button>
        </details>}
      </div>

      {busy && <div className="lib-progress" role="progressbar" aria-label={t("loadingSharedCollectionAria")} />}
      {failed && (
        <LearningError
          message={t("sharedLoadFailed")}
          retry={reload}
        />
      )}

      {data && (
        <>
          <header className="collection-shared-header">
            <div className="collection-shared-avatar"><CollectionPhoto avatar={data.collection.avatar} thumbnail={data.items[0]?.posterPath} label={t("collectionAvatarAlt", { name: data.collection.name })} /></div>
            <h2>{data.collection.name}</h2>
            <p className="collection-shared-owner">{tc('ownerBy', {name: data.collection.ownerName})}</p>
            {data.collection.description && <p className="collection-shared-desc">{data.collection.description}</p>}
            <p className="collection-shared-count">{t("publicSignCount", { count: data.collection.total })}</p>
            <div className="collection-permission-badges">{data.collection.allowSaveForLearning && <span>{tc('badgeLearn')}</span>}{data.collection.allowTeaching && <span>{tc('badgeTeach')}</span>}{!data.collection.allowSaveForLearning && !data.collection.allowTeaching && <span>{tc('badgeView')}</span>}</div>
            <div className="collection-shared-cta"><CollectionLearningRequest code={code} save={() => void saveCopy()} busy={importing || data.collection.total === 0} /><CollectionTeachingRequest code={code} /></div>
            <p className="collection-shared-note">
              {tc('savedCopyHelp')}
            </p>
            {importError && (
              <p className="hub-error" role="alert" data-testid="shared-import-error">
                {importError}
              </p>
            )}
          </header>
          <CollectionSearch label={t('searchInCollectionLabel')} search={search} change={next => {setSearch(next); setPage(1);}} />

          {locale === "en" && data.items.length > 0 && <VslDisclaimer locale="en" variant="app" />}

          {!busy && data.items.length === 0 ? (
            <div className="lib-empty" role="status" data-testid="shared-collection-empty">
              <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
              <h3>{t("sharedEmptyTitle")}</h3>
              <p>{t("sharedEmptyHint")}</p>
            </div>
          ) : (
            <div className="learn-word-grid" data-testid="shared-collection-items">
              {data.items.map((item) => {
                const meaningText = item.meaningEn?.text.trim();
                return (
                  <article className="learn-word-card collection-shared-word" key={item.id}>
                    <button
                      type="button"
                      className="collection-shared-toggle"
                      aria-haspopup="dialog"
                      aria-label={tc('viewVideo', {word: item.word})}
                      onClick={() => setExpanded(item.id)}
                    >
                      <CollectionPhoto thumbnail={item.posterPath ?? item.imagePaths[0]} />
                      <span className="collection-shared-word-title">
                        <span lang="vi">{item.word}</span>
                        {locale === "en" && meaningText && (
                          <span className="lib-card-meaning-en" lang="en">
                            {meaningText}
                            {isMachineTranslatedMeaning(item.meaningEn) && (
                              <span className="lib-card-meaning-note">· {tDict("machineTranslated")}</span>
                            )}
                          </span>
                        )}
                      </span>
                      <span className="collection-video-play"><Play size={20} aria-hidden="true" /></span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          <LearningPager page={data.page} pages={data.pages} busy={busy || importing} change={setPage}>
            <p className="hub-pagination-total">
              {t("pagerTotal", { total: data.total, page: data.page, pages: data.pages })}
            </p>
          </LearningPager>
        </>
      )}

      {reportOpen && <ReportCollectionDialog code={code} close={() => setReportOpen(false)} />}
      {selectedWord && <ModalDialog open ariaLabel={tc('viewVideo', {word: selectedWord.word})} onClose={() => setExpanded(undefined)} panelClassName="collection-video-dialog">
        <Button variant="outline" onClick={() => setExpanded(undefined)}>{tc('closeVideo')}</Button>
        <WordPreviewContent word={selectedWord} />
      </ModalDialog>}
    </div>
  );
}
